import assert from 'node:assert/strict'
import { once } from 'node:events'
import type { Server } from 'node:http'
import test, { after, before } from 'node:test'
import express from 'express'
import { ObjectId } from 'mongodb'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import { closeDatabase, connectToDatabase, getDatabase } from '../config/database.ts'
import associationRouter from '../routes/association.routes.ts'
import { createAccessToken } from './access-token.service.ts'
import { deleteAssociationProp } from './prop.service.ts'

const originalEnv = {
  MONGODB_URI: process.env.MONGODB_URI,
  MONGODB_DB_NAME: process.env.MONGODB_DB_NAME,
  AUTH_TOKEN_SECRET: process.env.AUTH_TOKEN_SECRET,
}
const own = new ObjectId()
const other = new ObjectId()
const active = new ObjectId()
const completed = new ObjectId()
const foreign = new ObjectId()
const prop = new ObjectId()
const foreignProp = new ObjectId()
const imageId = new ObjectId().toHexString()
let mongo: MongoMemoryReplSet
let server: Server
let baseUrl: string
let admin: string
let manager: string
let search: string

before(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  process.env.MONGODB_URI = mongo.getUri()
  process.env.MONGODB_DB_NAME = 'project_prop_test'
  process.env.AUTH_TOKEN_SECRET = 'project-prop-test-secret-at-least-32-bytes'
  await connectToDatabase()
  const db = getDatabase()
  await db.collection('projects').insertMany([
    { _id: active, associationId: own, status: 'Aktivt' },
    { _id: completed, associationId: own, status: 'Afsluttet' },
    { _id: foreign, associationId: other, status: 'Aktivt' },
  ])
  await db.collection('prop').insertMany([
    { _id: prop, associationId: own, name: 'Stol', description: 'En stol', availability: true, imageIds: [imageId] },
    { _id: foreignProp, associationId: other, name: 'Andens stol', description: '', availability: true, imageIds: [] },
  ])
  const token = (role: 'associationAdmin' | 'propManager' | 'searchUser') => createAccessToken({
    userId: new ObjectId().toHexString(), firstName: 'Test', lastName: 'User', userName: 'test',
    role, associationId: own.toHexString(),
  })
  ;[admin, manager, search] = await Promise.all([token('associationAdmin'), token('propManager'), token('searchUser')])
  const app = express()
  app.use(express.json())
  app.use(associationRouter)
  server = app.listen(0)
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  baseUrl = `http://127.0.0.1:${address.port}`
})

after(async () => {
  if (server?.listening) await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  await closeDatabase()
  await mongo?.stop()
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
})

function url(projectId: ObjectId | string) {
  return `${baseUrl}/associations/current/projects/${projectId}/props`
}

function get(projectId: ObjectId | string, token?: string) {
  return fetch(url(projectId), { headers: token ? { Authorization: `Bearer ${token}` } : {} })
}

function post(projectId: ObjectId | string, propId: unknown, token?: string) {
  return fetch(url(projectId), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ propId, associationId: other.toHexString() }),
  })
}

function remove(projectId: ObjectId | string, propId: ObjectId | string, token?: string) {
  return fetch(`${url(projectId)}/${propId}`, { method: 'DELETE', headers: token ? { Authorization: `Bearer ${token}` } : {} })
}

test('requires authentication and permission and enforces association boundaries', async () => {
  assert.equal((await get(active)).status, 401)
  assert.equal((await post(active, prop.toHexString())).status, 401)
  assert.equal((await get(active, search)).status, 403)
  assert.equal((await post(active, prop.toHexString(), search)).status, 403)
  for (const token of [admin, manager]) {
    assert.equal((await get(foreign, token)).status, 404)
    assert.equal((await post(foreign, prop.toHexString(), token)).status, 404)
    assert.equal((await post(active, foreignProp.toHexString(), token)).status, 404)
    assert.equal((await post(active, new ObjectId().toHexString(), token)).status, 404)
    assert.equal((await post(active, 'not-an-id', token)).status, 400)
    assert.equal((await get('bad-id', token)).status, 404)
  }
  assert.equal(await getDatabase().collection('projectProps').countDocuments(), 0)
})

test('both roles add to active and completed projects without reserving or changing availability', async () => {
  for (const [project, token] of [[active, admin], [completed, manager]] as const) {
    const empty = await get(project, token)
    assert.equal(empty.status, 200)
    assert.equal(empty.headers.get('cache-control'), 'private, no-store')
    assert.deepEqual(await empty.json(), { props: [] })
    assert.equal((await post(project, prop.toHexString(), token)).status, 201)
    assert.equal((await post(project, prop.toHexString(), token)).status, 409)
    assert.deepEqual(await (await get(project, token)).json(), { props: [{ propId: prop.toHexString(), name: 'Stol', deleted: false, description: 'En stol', imageId }] })
  }
  assert.equal(await getDatabase().collection('reservation').countDocuments(), 0)
  assert.equal((await getDatabase().collection('prop').findOne({ _id: prop }))?.availability, true)
  await getDatabase().collection('prop').updateOne({ _id: prop }, { $set: { name: 'Ny stol', description: 'Ny beskrivelse', imageIds: [] } })
  assert.deepEqual(await (await get(active, manager)).json(), { props: [{ propId: prop.toHexString(), name: 'Ny stol', deleted: false, description: 'Ny beskrivelse' }] })
  await deleteAssociationProp(own.toHexString(), prop.toHexString())
  for (const project of [active, completed]) {
    assert.deepEqual(await (await get(project, manager)).json(), { props: [{ propId: prop.toHexString(), name: 'Ny stol', deleted: true }] })
  }
  assert.equal((await post(active, prop.toHexString(), admin)).status, 404)
})

test('concurrent additions cannot create duplicate links', async () => {
  const id = new ObjectId()
  await getDatabase().collection('prop').insertOne({ _id: id, associationId: own, name: 'Bord', description: '', availability: true, imageIds: [] })
  const results = await Promise.all(Array.from({ length: 5 }, () => post(active, id.toHexString(), admin)))
  assert.deepEqual(results.map((result) => result.status).sort(), [201, 409, 409, 409, 409])
  assert.equal(await getDatabase().collection('projectProps').countDocuments({ projectId: active, propId: id }), 1)
})

test('concurrent addition and deletion never leave a dangling link', async () => {
  for (let i = 0; i < 10; i++) {
    const id = new ObjectId()
    await getDatabase().collection('prop').insertOne({ _id: id, associationId: own, name: `Slet ${i}`, description: '', availability: true, imageIds: [] })
    const [addition] = await Promise.all([
      post(active, id.toHexString(), manager),
      deleteAssociationProp(own.toHexString(), id.toHexString()),
    ])
    assert.ok([201, 404].includes(addition.status), `unexpected status ${addition.status}`)
    const link = await getDatabase().collection('projectProps').findOne({ projectId: active, propId: id })
    if (addition.status === 201) assert.equal(link?.deletedPropName, `Slet ${i}`)
    else assert.equal(link, null)
  }
  assert.equal((await get(active, admin)).status, 200)
})

test('reading during deletion sees a consistent live or deleted prop', async () => {
  for (let i = 0; i < 5; i++) {
    const id = new ObjectId()
    await getDatabase().collection('prop').insertOne({ _id: id, associationId: own, name: `Samtidig ${i}`, description: '', availability: true, imageIds: [] })
    assert.equal((await post(completed, id.toHexString(), manager)).status, 201)
    const [responses] = await Promise.all([
      Promise.all(Array.from({ length: 4 }, () => get(completed, admin))),
      deleteAssociationProp(own.toHexString(), id.toHexString()),
    ])
    for (const response of responses) {
      assert.equal(response.status, 200)
      const body = await response.json() as { props: Array<{ propId: string; name: string; deleted: boolean }> }
      const item = body.props.find((entry) => entry.propId === id.toHexString())
      assert.equal(item?.name, `Samtidig ${i}`)
      assert.equal(typeof item?.deleted, 'boolean')
    }
  }
})

test('missing referenced props fail visibly instead of disappearing', async () => {
  const id = new ObjectId()
  await getDatabase().collection('projectProps').insertOne({ projectId: completed, associationId: own, propId: id, addedAt: new Date() })
  const response = await get(completed, admin)
  assert.equal(response.status, 500)
  assert.match((await response.json() as { error: string }).error, /kunne ikke findes/)
})

test('invalid card data and foreign references fail visibly', async () => {
  const projectId = new ObjectId()
  const id = new ObjectId()
  const db = getDatabase()
  await db.collection('projects').insertOne({ _id: projectId, associationId: own, status: 'Aktivt' })
  await db.collection('prop').insertOne({ _id: id, associationId: own, name: 'Stol', description: 'En stol', imageIds: ['invalid'] })
  await db.collection('projectProps').insertOne({ projectId, associationId: own, propId: id, addedAt: new Date() })
  assert.equal((await get(projectId, admin)).status, 500)
  await db.collection('prop').updateOne({ _id: id }, { $set: { associationId: other, imageIds: [] } })
  assert.equal((await get(projectId, admin)).status, 500)
})

test('removes only the requested project link for both roles, including deleted props', async () => {
  const db = getDatabase()
  const ownProp = new ObjectId()
  const deletedProp = new ObjectId()
  const reservationId = new ObjectId()
  const loanId = new ObjectId()
  await db.collection('prop').insertOne({ _id: ownProp, associationId: own, name: 'Lampe', description: '', availability: true, imageIds: [] })
  await db.collection('reservation').insertOne({ _id: reservationId, associationId: own, propId: ownProp })
  await db.collection('loan').insertOne({ _id: loanId, ownerAssociationId: own, propId: ownProp, status: 'Godkendt' })
  assert.equal((await post(active, ownProp.toHexString(), admin)).status, 201)
  assert.equal((await post(completed, ownProp.toHexString(), admin)).status, 201)
  await db.collection('projectProps').insertOne({ projectId: completed, associationId: own, propId: deletedProp, addedAt: new Date(), deletedPropName: 'Slettet lampe' })
  const savedProp = await db.collection('prop').findOne({ _id: ownProp })
  const savedReservation = await db.collection('reservation').findOne({ _id: reservationId })
  const savedLoan = await db.collection('loan').findOne({ _id: loanId })
  assert.equal((await remove(active, ownProp)).status, 401)
  assert.equal((await remove(active, ownProp, search)).status, 403)
  assert.equal((await remove(foreign, ownProp, admin)).status, 404)
  assert.equal((await remove(active, foreignProp, admin)).status, 404)
  assert.equal((await remove(active, 'ugyldigt', admin)).status, 404)
  const response = await remove(active, ownProp, admin)
  assert.equal(response.status, 204)
  assert.equal(response.headers.get('cache-control'), 'private, no-store')
  assert.equal((await remove(active, ownProp, admin)).status, 404)
  assert.equal(await db.collection('projectProps').countDocuments({ projectId: completed, propId: ownProp }), 1)
  assert.deepEqual(await db.collection('prop').findOne({ _id: ownProp }), savedProp)
  assert.deepEqual(await db.collection('reservation').findOne({ _id: reservationId }), savedReservation)
  assert.deepEqual(await db.collection('loan').findOne({ _id: loanId }), savedLoan)
  assert.equal((await remove(completed, deletedProp, manager)).status, 204)
  assert.equal((await remove(completed, ownProp, manager)).status, 204)
  assert.equal((await post(active, ownProp.toHexString(), admin)).status, 201)
})

test('project reservations use the project period, move atomically on edits, and are removed with the link', async () => {
  const db = getDatabase()
  const projectId = new ObjectId()
  const id = new ObjectId()
  const secondId = new ObjectId()
  const foreignId = new ObjectId()
  const start = new Date('2027-03-01T00:00:00Z')
  const end = new Date('2027-03-10T00:00:00Z')
  await db.collection('projects').insertOne({ _id: projectId, associationId: own, name: 'Test', description: '', status: 'Aktivt', startDate: start, endDate: end })
  await db.collection('prop').insertOne({ _id: id, associationId: own, name: 'Teststol', description: '', availability: true, imageIds: [] })
  await db.collection('prop').insertOne({ _id: secondId, associationId: own, name: 'Testbord', description: '', availability: true, imageIds: [] })
  const reserve = (token?: string) => fetch(`${url(projectId)}/${id}/reservation`, { method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {} })
  assert.equal((await reserve()).status, 401)
  assert.equal((await reserve(search)).status, 403)
  assert.equal((await reserve(admin)).status, 404)
  assert.equal((await post(projectId, id.toHexString(), admin)).status, 201)
  const concurrent = await Promise.all([reserve(admin), reserve(manager)])
  assert.deepEqual(concurrent.map((item) => item.status).sort(), [201, 409])
  const reserved = await db.collection('reservation').findOne({ projectId, propId: id })
  assert.ok(reserved)
  assert.equal((await post(projectId, secondId.toHexString(), admin)).status, 201)
  const secondResponse = await fetch(`${url(projectId)}/${secondId}/reservation`, { method: 'POST', headers: { Authorization: `Bearer ${manager}` } })
  assert.equal(secondResponse.status, 201)
  assert.deepEqual([reserved.startDate, reserved.endDate], [start, end])
  const listed = await (await get(projectId, admin)).json() as { props: Array<{ reservation: { id: string, startDate: string, endDate: string } }> }
  assert.deepEqual(listed.props[0]?.reservation, { id: reserved._id.toHexString(), startDate: '2027-03-01', endDate: '2027-03-10' })
  const patch = (startDate: string, endDate: string) => fetch(`${baseUrl}/associations/current/projects/${projectId}`, {
    method: 'PATCH', headers: { Authorization: `Bearer ${manager}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Test', description: '', startDate, endDate }),
  })
  await db.collection('reservation').insertOne({ _id: foreignId, associationId: own, propId: secondId, startDate: new Date('2027-04-04T00:00:00Z'), endDate: new Date('2027-04-06T00:00:00Z') })
  assert.equal((await patch('2027-04-01', '2027-04-05')).status, 409)
  assert.deepEqual((await db.collection('reservation').findOne({ _id: reserved._id }))?.startDate, start)
  assert.deepEqual((await db.collection('reservation').findOne({ projectId, propId: secondId }))?.startDate, start)
  assert.deepEqual((await db.collection('projects').findOne({ _id: projectId }))?.startDate, start)
  assert.equal((await patch('2027-04-07', '2027-04-15')).status, 200)
  assert.equal((await db.collection('reservation').findOne({ _id: reserved._id }))?.startDate.toISOString(), '2027-04-07T00:00:00.000Z')
  assert.equal((await db.collection('reservation').findOne({ projectId, propId: secondId }))?.startDate.toISOString(), '2027-04-07T00:00:00.000Z')
  assert.equal((await remove(projectId, id, manager)).status, 204)
  assert.equal(await db.collection('reservation').findOne({ _id: reserved._id }), null)
  assert.ok(await db.collection('reservation').findOne({ _id: foreignId }))
  assert.ok(await db.collection('prop').findOne({ _id: id }))
  assert.ok(await db.collection('reservation').findOne({ projectId, propId: secondId }))
})

test('reservation and removal racing do not leave orphan project reservations', async () => {
  const db = getDatabase()
  for (let i = 0; i < 6; i++) {
    const projectId = new ObjectId()
    const id = new ObjectId()
    await db.collection('projects').insertOne({ _id: projectId, associationId: own, status: 'Aktivt', startDate: new Date('2027-05-01T00:00:00Z'), endDate: new Date('2027-05-10T00:00:00Z') })
    await db.collection('prop').insertOne({ _id: id, associationId: own, name: 'Stol', description: '', availability: true, imageIds: [] })
    assert.equal((await post(projectId, id.toHexString(), admin)).status, 201)
    const [reservation, removal] = await Promise.all([
      fetch(`${url(projectId)}/${id}/reservation`, { method: 'POST', headers: { Authorization: `Bearer ${admin}` } }),
      remove(projectId, id, manager),
    ])
    assert.ok([201, 404].includes(reservation.status), `unexpected ${reservation.status}`)
    assert.equal(removal.status, 204)
    assert.equal(await db.collection('reservation').countDocuments({ projectId, propId: id }), 0)
    assert.equal(await db.collection('projectProps').countDocuments({ projectId, propId: id }), 0)
  }
})

test('project reservations respect association, project status, availability and approved loans', async () => {
  const db = getDatabase()
  const projectId = new ObjectId()
  const id = new ObjectId()
  await db.collection('projects').insertOne({ _id: projectId, associationId: own, status: 'Aktivt', startDate: new Date('2027-06-01T00:00:00Z'), endDate: new Date('2027-06-10T00:00:00Z') })
  await db.collection('prop').insertOne({ _id: id, associationId: own, name: 'Stol', description: '', availability: false, imageIds: [] })
  await db.collection('projectProps').insertOne({ projectId, propId: id, associationId: own, addedAt: new Date() })
  const reserve = (project: ObjectId) => fetch(`${url(project)}/${id}/reservation`, { method: 'POST', headers: { Authorization: `Bearer ${admin}` } })
  assert.equal((await reserve(foreign)).status, 404)
  assert.equal((await reserve(projectId)).status, 409)
  await db.collection('prop').updateOne({ _id: id }, { $set: { availability: true } })
  await db.collection('loan').insertOne({ propId: id, ownerAssociationId: own, borrowerAssociationId: other, status: 'Godkendt', startDate: new Date('2027-06-10T00:00:00Z'), endDate: new Date('2027-06-15T00:00:00Z') })
  assert.equal((await reserve(projectId)).status, 409)
  assert.equal(await db.collection('reservation').countDocuments({ projectId }), 0)
  await db.collection('projects').updateOne({ _id: projectId }, { $set: { status: 'Afsluttet' } })
  assert.equal((await reserve(projectId)).status, 409)
})
