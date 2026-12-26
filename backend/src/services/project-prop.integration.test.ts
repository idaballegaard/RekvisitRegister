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
import { requestPropLoan as requestPropLoanAsUser, decideAssociationLoan, getAssociationLoan, getAssociationLoans, AssociationLoansError, LoanRequestConflictError, type LoanRequestInput } from './loan.service.ts'
import { completeAssociationProject } from './project.service.ts'
import { removeProjectProp } from './project-prop.service.ts'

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
const userId = new ObjectId().toHexString()
const requestPropLoan = (associationId: string, propId: string, input: LoanRequestInput) =>
  requestPropLoanAsUser(associationId, propId, input, userId)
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
  await db.collection('associations').insertMany([
    { _id: own, name: 'Egen forening' },
    { _id: other, name: 'Ejerforeningen' },
  ])
  await db.collection('projects').insertMany([
    { _id: active, associationId: own, status: 'Aktivt' },
    { _id: completed, associationId: own, status: 'Afsluttet' },
    { _id: foreign, associationId: other, status: 'Aktivt' },
  ])
  await db.collection('prop').insertMany([
    { _id: prop, associationId: own, name: 'Stol', description: 'En stol', availability: true, imageIds: [imageId] },
    { _id: foreignProp, associationId: other, name: 'Andens stol', description: '', availability: true, imageIds: [] },
  ])
  const tokenIds = {
    associationAdmin: new ObjectId(),
    propManager: new ObjectId(),
    searchUser: new ObjectId(),
  }
  await db.collection('users').insertMany(Object.entries(tokenIds).map(([role, id]) => ({
    _id: id, firstName: 'Test', lastName: 'User', userName: `test.${role}`,
    email: `${role}@example.test`, passwordHash: 'test', role, associationId: own,
    createdAt: new Date(), updatedAt: new Date(),
  })))
  const token = (role: 'associationAdmin' | 'propManager' | 'searchUser') => createAccessToken({
    userId: tokenIds[role].toHexString(), firstName: 'Test', lastName: 'User', userName: `test.${role}`,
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

test('both roles add to active projects and completed projects retain their lists', async () => {
  const secondActive = new ObjectId()
  await getDatabase().collection('projects').insertOne({ _id: secondActive, associationId: own, status: 'Aktivt' })
  for (const [project, token] of [[active, admin], [secondActive, manager]] as const) {
    const empty = await get(project, token)
    assert.equal(empty.status, 200)
    assert.equal(empty.headers.get('cache-control'), 'private, no-store')
    assert.deepEqual(await empty.json(), { props: [] })
    assert.equal((await post(project, prop.toHexString(), token)).status, 201)
    assert.equal((await post(project, prop.toHexString(), token)).status, 409)
    assert.deepEqual(await (await get(project, token)).json(), { props: [{ propId: prop.toHexString(), name: 'Stol', deleted: false, description: 'En stol', imageId }] })
  }
  for (const token of [admin, manager]) {
    const response = await post(completed, prop.toHexString(), token)
    assert.equal(response.status, 409)
    assert.match((await response.json() as { error: string }).error, /Kun aktive projekter/)
  }
  assert.equal(await getDatabase().collection('projectProps').countDocuments({ projectId: completed }), 0)
  await completeAssociationProject(own.toHexString(), secondActive.toHexString())
  assert.equal(await getDatabase().collection('reservation').countDocuments(), 0)
  assert.equal((await getDatabase().collection('prop').findOne({ _id: prop }))?.availability, true)
  await getDatabase().collection('prop').updateOne({ _id: prop }, { $set: { name: 'Ny stol', description: 'Ny beskrivelse', imageIds: [] } })
  assert.deepEqual(await (await get(active, manager)).json(), { props: [{ propId: prop.toHexString(), name: 'Ny stol', deleted: false, description: 'Ny beskrivelse' }] })
  await deleteAssociationProp(own.toHexString(), prop.toHexString())
  for (const project of [active, secondActive]) {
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
    await getDatabase().collection('projectProps').insertOne({ projectId: completed, associationId: own, propId: id, addedAt: new Date() })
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
  await db.collection('projectProps').insertOne({ projectId: completed, associationId: own, propId: ownProp, addedAt: new Date() })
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

test('removing a project reservation keeps the list and other reservations for active and completed projects', async () => {
  const db = getDatabase()
  for (const [status, token] of [['Aktivt', admin], ['Afsluttet', manager]] as const) {
    const projectId = new ObjectId()
    const id = new ObjectId()
    const reservationId = new ObjectId()
    const otherReservationId = new ObjectId()
    const startDate = new Date('2099-01-01T00:00:00Z')
    const endDate = new Date('2099-01-10T00:00:00Z')
    await db.collection('projects').insertOne({ _id: projectId, associationId: own, status })
    await db.collection('prop').insertOne({ _id: id, associationId: own, name: 'Lampe', description: '', availability: true, imageIds: [] })
    await db.collection('projectProps').insertOne({ projectId, associationId: own, propId: id, addedAt: new Date() })
    await db.collection('reservation').insertMany([
      { _id: reservationId, associationId: own, propId: id, projectId, startDate, endDate },
      { _id: otherReservationId, associationId: own, propId: id, startDate: new Date('2099-02-01T00:00:00Z'), endDate: new Date('2099-02-10T00:00:00Z') },
    ])
    const endpoint = `${baseUrl}/associations/current/props/${id}/reservations/${reservationId}`
    assert.equal((await fetch(endpoint, { method: 'DELETE' })).status, 401)
    assert.equal((await fetch(endpoint, { method: 'DELETE', headers: { Authorization: `Bearer ${search}` } })).status, 403)
    assert.equal((await fetch(`${baseUrl}/associations/current/props/${foreignProp}/reservations/${reservationId}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } })).status, 404)
    assert.equal((await fetch(endpoint, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } })).status, 200)
    assert.equal((await fetch(endpoint, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } })).status, 404)
    assert.ok(await db.collection('reservation').findOne({ _id: otherReservationId }))
    assert.ok(await db.collection('projectProps').findOne({ projectId, propId: id }))
    const response = await get(projectId, token)
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { props: [{ propId: id.toHexString(), name: 'Lampe', deleted: false, description: '' }] })
  }
})

test('active projects with past periods still accept props and reservations without changing existing agreements', async () => {
  const db = getDatabase()
  const projectId = new ObjectId()
  const existingPropId = new ObjectId()
  const newPropId = new ObjectId()
  const borrowedPropId = new ObjectId()
  const existingReservationId = new ObjectId()
  const existingLoanId = new ObjectId()
  const startDate = new Date('2000-01-01T00:00:00.000Z')
  const endDate = new Date('2000-01-10T00:00:00.000Z')

  await db.collection('projects').insertOne({
    _id: projectId, associationId: own, name: 'Historisk periode', description: '',
    status: 'Aktivt', startDate, endDate,
  })
  await db.collection('prop').insertMany([
    { _id: existingPropId, associationId: own, name: 'Eksisterende lampe', description: '', availability: true, imageIds: [] },
    { _id: newPropId, associationId: own, name: 'Ny stol', description: '', availability: true, imageIds: [] },
    { _id: borrowedPropId, associationId: other, name: 'Lånt bord', description: '', availability: true, imageIds: [] },
  ])
  await db.collection('projectProps').insertMany([
    { projectId, associationId: own, propId: existingPropId, addedAt: new Date('1999-12-01T00:00:00.000Z') },
    { projectId, associationId: own, propId: borrowedPropId, ownerAssociationId: other, addedAt: new Date('1999-12-02T00:00:00.000Z'), loanId: existingLoanId },
  ])
  await db.collection('reservation').insertOne({
    _id: existingReservationId, associationId: own, projectId, propId: existingPropId, startDate, endDate,
  })
  await db.collection('loan').insertOne({
    _id: existingLoanId, projectId, propId: borrowedPropId, ownerAssociationId: other,
    borrowerAssociationId: own, status: 'Afventer svar', startDate, endDate,
  })
  const projectBefore = await db.collection('projects').findOne({ _id: projectId })
  const reservationBefore = await db.collection('reservation').findOne({ _id: existingReservationId })
  const loanBefore = await db.collection('loan').findOne({ _id: existingLoanId })
  assert.ok(projectBefore && reservationBefore && loanBefore)

  assert.equal((await post(projectId, newPropId.toHexString(), admin)).status, 201)
  const reserve = await fetch(`${url(projectId)}/${newPropId}/reservation`, {
    method: 'POST', headers: { Authorization: `Bearer ${admin}` },
  })
  assert.equal(reserve.status, 201)

  const projectAfter = await db.collection('projects').findOne({ _id: projectId })
  assert.deepEqual(
    { status: projectAfter?.status, startDate: projectAfter?.startDate, endDate: projectAfter?.endDate },
    { status: projectBefore.status, startDate: projectBefore.startDate, endDate: projectBefore.endDate },
  )
  assert.deepEqual(await db.collection('reservation').findOne({ _id: existingReservationId }), reservationBefore)
  assert.deepEqual(await db.collection('loan').findOne({ _id: existingLoanId }), loanBefore)
  const newReservation = await db.collection('reservation').findOne({ projectId, propId: newPropId })
  assert.deepEqual([newReservation?.startDate, newReservation?.endDate], [startDate, endDate])
  const body = await (await get(projectId, admin)).json() as {
    props: Array<{ propId: string, reservation?: { startDate: string, endDate: string }, loan?: { status: string } }>
  }
  assert.equal(body.props.length, 3)
  assert.ok(body.props.some((item) => item.propId === existingPropId.toHexString()))
  assert.ok(body.props.some((item) => item.propId === borrowedPropId.toHexString() && item.loan?.status === 'Afventer svar'))
  assert.deepEqual(body.props.find((item) => item.propId === newPropId.toHexString())?.reservation, {
    id: newReservation?._id.toHexString(), startDate: '2000-01-01', endDate: '2000-01-10',
  })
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

test('loan requests link only active borrower projects and removal preserves every loan', async () => {
  const db = getDatabase()
  const projectId = new ObjectId()
  const otherProject = new ObjectId()
  const secondProject = new ObjectId()
  const id = new ObjectId()
  const image = new ObjectId().toHexString()
  await db.collection('projects').insertMany([
    { _id: projectId, associationId: own, name: 'Testprojekt', description: '', status: 'Aktivt', startDate: new Date('2027-01-01'), endDate: new Date('2027-01-02') },
    { _id: otherProject, associationId: other, status: 'Aktivt' },
    { _id: secondProject, associationId: own, status: 'Aktivt' },
  ])
  await db.collection('prop').insertOne({ _id: id, associationId: other, name: 'Lånt stol', description: 'En stol', availability: true, imageIds: [image] })
  const request = (project: unknown, token = admin, startDate = '2099-01-10', endDate = '2099-01-12') => fetch(`${baseUrl}/props/${id}/loans`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ projectId: project, startDate, endDate }),
  })
  assert.equal((await request('bad')).status, 400)
  assert.equal((await request(null)).status, 400)
  assert.equal((await request(projectId.toHexString(), search)).status, 403)
  assert.equal((await request(otherProject.toHexString())).status, 404)
  assert.equal((await request(new ObjectId().toHexString())).status, 404)
  assert.equal((await request(completed.toHexString())).status, 409)
  assert.equal(await db.collection('loan').countDocuments({ propId: id }), 0)
  assert.equal(await db.collection('projectProps').countDocuments({ propId: id }), 0)

  const first = await request(projectId.toHexString())
  assert.equal(first.status, 201)
  const firstBody = await first.json() as { loan: { id: string } }
  const second = await request(projectId.toHexString(), manager, '2099-02-01', '2099-02-03')
  assert.equal(second.status, 409)
  const third = await request(secondProject.toHexString(), admin, '2099-03-01', '2099-03-03')
  assert.equal(third.status, 201)
  const thirdBody = await third.json() as { loan: { id: string } }
  const loans = db.collection('loan')
  assert.equal(await loans.countDocuments({ propId: id, projectId, status: 'Afventer svar' }), 1)
  assert.equal(await db.collection('projectProps').countDocuments({ projectId, propId: id }), 1)
  const patch = await fetch(`${baseUrl}/associations/current/projects/${projectId}`, {
    method: 'PATCH', headers: { Authorization: `Bearer ${admin}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Testprojekt', description: '', startDate: '2027-04-01', endDate: '2027-04-03' }),
  })
  assert.equal(patch.status, 200)
  assert.equal((await loans.findOne({ _id: new ObjectId(firstBody.loan.id) }))?.startDate.toISOString(), '2099-01-10T00:00:00.000Z')
  assert.deepEqual(await (await get(projectId, admin)).json(), { props: [{
    propId: id.toHexString(), name: 'Lånt stol', deleted: false, description: 'En stol',
    external: true, associationName: 'Ejerforeningen', available: true, imageId: image,
    loan: { id: firstBody.loan.id, status: 'Afventer svar', startDate: '2099-01-10', endDate: '2099-01-12' },
  }] })
  const reservation = await fetch(`${url(projectId)}/${id}/reservation`, { method: 'POST', headers: { Authorization: `Bearer ${admin}` } })
  assert.equal(reservation.status, 404)
  await db.collection('prop').updateOne({ _id: id }, { $set: { availability: false } })
  const unavailable = await (await get(projectId, admin)).json() as { props: Array<{ available: boolean, imageId?: string }> }
  assert.equal(unavailable.props[0]?.available, false)
  assert.equal(unavailable.props[0]?.imageId, undefined)
  await loans.updateOne({ _id: new ObjectId(firstBody.loan.id) }, { $set: { status: 'Godkendt' } })
  assert.equal((await remove(projectId, id, manager)).status, 204)
  for (const [loanId, status] of [[firstBody.loan.id, 'Godkendt']] as const) {
    const loan = await loans.findOne({ _id: new ObjectId(loanId) })
    assert.equal(loan?.projectId, undefined)
    assert.equal(loan?.status, status)
  }
  assert.equal(await db.collection('projectProps').countDocuments({ projectId, propId: id }), 0)
  assert.ok((await loans.findOne({ _id: new ObjectId(thirdBody.loan.id) }))?.projectId.equals(secondProject))
  assert.equal(await db.collection('projectProps').countDocuments({ projectId: secondProject, propId: id }), 1)
  assert.ok(await db.collection('prop').findOne({ _id: id }))
})

test('only the borrower sees the current linked project name in loan lists and details', async () => {
  const db = getDatabase()
  const borrower = new ObjectId()
  const owner = new ObjectId()
  const projectId = new ObjectId()
  const id = new ObjectId()
  await db.collection('associations').insertMany([{ _id: borrower, name: 'Låner' }, { _id: owner, name: 'Ejer' }])
  await db.collection('projects').insertOne({ _id: projectId, associationId: borrower, name: 'Forestilling', status: 'Aktivt' })
  await db.collection('prop').insertOne({ _id: id, associationId: owner, name: 'Lånt bord', description: '', availability: true, imageIds: [] })
  const requested = await requestPropLoan(borrower.toHexString(), id.toHexString(), { projectId: projectId.toHexString(), startDate: '2099-07-01', endDate: '2099-07-02' })
  const loanId = requested.id
  const loanFor = async (association: ObjectId) => (await getAssociationLoans(association.toHexString())).find((loan) => loan.id === loanId)
  assert.equal((await loanFor(borrower))?.projectName, 'Forestilling')
  assert.equal((await getAssociationLoan(borrower.toHexString(), loanId)).projectName, 'Forestilling')
  assert.equal((await loanFor(borrower))?.projectId, projectId.toHexString())
  assert.equal((await getAssociationLoan(borrower.toHexString(), loanId)).projectId, projectId.toHexString())
  assert.equal((await loanFor(owner))?.projectName, undefined)
  assert.equal((await getAssociationLoan(owner.toHexString(), loanId)).projectName, undefined)
  assert.equal((await loanFor(owner))?.projectId, undefined)
  assert.equal((await getAssociationLoan(owner.toHexString(), loanId)).projectId, undefined)
  await db.collection('projects').updateOne({ _id: projectId }, { $set: { name: 'Nyt navn', status: 'Afsluttet' } })
  assert.equal((await loanFor(borrower))?.projectName, 'Nyt navn')
  assert.equal((await getAssociationLoan(borrower.toHexString(), loanId)).projectName, 'Nyt navn')
  await db.collection('projects').updateOne({ _id: projectId }, { $set: { associationId: owner } })
  await assert.rejects(getAssociationLoan(borrower.toHexString(), loanId), AssociationLoansError)
  assert.equal((await getAssociationLoan(owner.toHexString(), loanId)).projectName, undefined)
  await db.collection('projects').updateOne({ _id: projectId }, { $set: { associationId: borrower, name: ' ' } })
  await assert.rejects(getAssociationLoan(borrower.toHexString(), loanId), AssociationLoansError)
  await db.collection('projects').updateOne({ _id: projectId }, { $set: { name: 'Nyt navn' } })
  await removeProjectProp(borrower.toHexString(), projectId.toHexString(), id.toHexString())
  assert.equal((await loanFor(borrower))?.projectName, undefined)
  assert.equal((await loanFor(borrower))?.projectId, undefined)
  assert.equal((await getAssociationLoan(borrower.toHexString(), loanId)).projectName, undefined)
  assert.equal((await getAssociationLoan(borrower.toHexString(), loanId)).status, 'Afventer svar')
})

test('deleted external props remain identifiable on borrower project lists', async () => {
  const db = getDatabase()
  const projectId = new ObjectId()
  const id = new ObjectId()
  await db.collection('projects').insertOne({ _id: projectId, associationId: own, status: 'Aktivt' })
  await db.collection('prop').insertOne({ _id: id, associationId: other, name: 'Historisk rekvisit', description: '', availability: true, imageIds: [] })
  const response = await fetch(`${baseUrl}/props/${id}/loans`, {
    method: 'POST', headers: { Authorization: `Bearer ${admin}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ projectId, startDate: '2099-05-01', endDate: '2099-05-02' }),
  })
  assert.equal(response.status, 201)
  const body = await response.json() as { loan: { id: string } }
  await db.collection('loan').updateOne({ _id: new ObjectId(body.loan.id) }, { $set: { status: 'Afvist' } })
  await deleteAssociationProp(other.toHexString(), id.toHexString())
  assert.deepEqual(await (await get(projectId, admin)).json(), { props: [{
    propId: id.toHexString(), name: 'Historisk rekvisit', deleted: true, external: true, associationName: 'Ejerforeningen',
    loan: { id: body.loan.id, status: 'Afvist', startDate: '2099-05-01', endDate: '2099-05-02' },
  }] })
  assert.equal((await remove(projectId, id, manager)).status, 204)
  const loan = await db.collection('loan').findOne({ _id: new ObjectId(body.loan.id) })
  assert.equal(loan?.deletedPropName, 'Historisk rekvisit')
  assert.equal(loan?.projectId, undefined)
  assert.equal(loan?.status, 'Afvist')
})

test('project loan requests and removal serialize without orphaned links', async () => {
  const db = getDatabase()
  for (let i = 0; i < 5; i++) {
    const projectId = new ObjectId()
    const id = new ObjectId()
    await db.collection('projects').insertOne({ _id: projectId, associationId: own, status: 'Aktivt' })
    await db.collection('prop').insertOne({ _id: id, associationId: other, name: 'Stol', description: '', availability: true, imageIds: [] })
    const request = (startDate: string) => requestPropLoan(own.toHexString(), id.toHexString(), {
      projectId: projectId.toHexString(), startDate, endDate: startDate,
    })

    await request('2099-03-01')
    const [addition, removal] = await Promise.allSettled([request('2099-04-01'), removeProjectProp(own.toHexString(), projectId.toHexString(), id.toHexString())])
    assert.equal(removal.status, 'fulfilled')
    if (addition.status === 'rejected') assert.ok(addition.reason instanceof LoanRequestConflictError)
    const linkCount = await db.collection('projectProps').countDocuments({ projectId, propId: id })
    const loanCount = await db.collection('loan').countDocuments({ projectId, propId: id })
    assert.equal(linkCount > 0, loanCount > 0)
    assert.equal(await db.collection('loan').countDocuments({ propId: id }), addition.status === 'fulfilled' ? 2 : 1)
  }
})

test('one project loan is active at a time and ended requests can be retried', async () => {
      const db = getDatabase()
      const projectId = new ObjectId()
      const id = new ObjectId()
      await db.collection('projects').insertOne({ _id: projectId, associationId: own, status: 'Aktivt' })
      await db.collection('prop').insertOne({ _id: id, associationId: other, name: 'Stol', description: '', availability: true, imageIds: [] })
      const request = (startDate: string) => requestPropLoan(own.toHexString(), id.toHexString(), {
        projectId: projectId.toHexString(), startDate, endDate: startDate,
      })
      const results = await Promise.allSettled([request('2099-07-01'), request('2099-08-01')])
      const fulfilled = results.filter((result) => result.status === 'fulfilled')
      const rejected = results.filter((result) => result.status === 'rejected')
      assert.equal(fulfilled.length, 1)
      assert.equal(rejected.length, 1)
      assert.ok(rejected[0]?.reason instanceof LoanRequestConflictError)
      const first = fulfilled[0]!.value
      await decideAssociationLoan(other.toHexString(), first.id, 'Afvist', userId)
      const listed = async () => (await (await get(projectId, admin)).json() as { props: Array<{ loan: { id: string, status: string } }> }).props[0]!.loan
      assert.deepEqual(await listed(), { id: first.id, status: 'Afvist', startDate: first.startDate, endDate: first.endDate })
      const second = await request('2099-09-01')
      assert.equal((await listed()).id, second.id)
      await decideAssociationLoan(own.toHexString(), second.id, 'Annulleret')
      assert.equal((await listed()).status, 'Annulleret')
      const third = await request('2099-10-01')
      await decideAssociationLoan(other.toHexString(), third.id, 'Godkendt')
      assert.equal((await listed()).status, 'Godkendt')
      await assert.rejects(request('2099-11-01'), LoanRequestConflictError)
      await decideAssociationLoan(own.toHexString(), third.id, 'Afleveret')
      assert.equal((await listed()).status, 'Afleveret')
      const fourth = await request('2099-12-01')
      assert.equal((await listed()).id, fourth.id)
      assert.equal((await listed()).status, 'Afventer svar')
})

test('legacy multiple active project loans are explicitly flagged', async () => {
      const db = getDatabase()
      const projectId = new ObjectId()
      const id = new ObjectId()
      await db.collection('projects').insertOne({ _id: projectId, associationId: own, status: 'Aktivt' })
      await db.collection('prop').insertOne({ _id: id, associationId: other, name: 'Stol', description: '', availability: true, imageIds: [] })
      await db.collection('projectProps').insertOne({ projectId, propId: id, associationId: own, ownerAssociationId: other, addedAt: new Date() })
      await db.collection('loan').insertMany(['Afventer svar', 'Godkendt'].map((status) => ({
        projectId, propId: id, borrowerAssociationId: own, ownerAssociationId: other, status,
        startDate: new Date('2099-01-01'), endDate: new Date('2099-01-02'),
      })))
      const body = await (await get(projectId, admin)).json() as { props: Array<{ loan: { multipleActive: boolean } }> }
      assert.equal(body.props[0]?.loan.multipleActive, true)
      await assert.rejects(requestPropLoan(own.toHexString(), id.toHexString(), {
        projectId: projectId.toHexString(), startDate: '2099-05-01', endDate: '2099-05-02',
      }), LoanRequestConflictError)
})

test('completion preserves the project list, reservations, pending requests and approved loans', async () => {
  const db = getDatabase()
  const projectId = new ObjectId()
  const reservedProp = new ObjectId()
  const plannedProp = new ObjectId()
  const pendingProp = new ObjectId()
  const approvedProp = new ObjectId()
  const newProp = new ObjectId()
  await db.collection('projects').insertOne({
    _id: projectId, associationId: own, status: 'Aktivt',
    startDate: new Date('2099-01-01T00:00:00Z'), endDate: new Date('2099-01-10T00:00:00Z'),
  })
  await db.collection('prop').insertMany([
    ...[reservedProp, plannedProp, newProp].map((_id) => ({ _id, associationId: own, name: 'Egen rekvisit', description: '', availability: true, imageIds: [] })),
    ...[pendingProp, approvedProp].map((_id) => ({ _id, associationId: other, name: 'Lånt rekvisit', description: '', availability: true, imageIds: [] })),
  ])
  for (const id of [reservedProp, plannedProp]) assert.equal((await post(projectId, id.toHexString(), admin)).status, 201)
  const reserve = (id: ObjectId) => fetch(`${url(projectId)}/${id}/reservation`, { method: 'POST', headers: { Authorization: `Bearer ${admin}` } })
  assert.equal((await reserve(reservedProp)).status, 201)
  for (const id of [pendingProp, approvedProp]) {
    await requestPropLoan(own.toHexString(), id.toHexString(), { projectId: projectId.toHexString(), startDate: '2099-02-01', endDate: '2099-02-10' })
  }
  await db.collection('loan').updateOne({ projectId, propId: approvedProp }, { $set: { status: 'Godkendt' } })
  const reservationBefore = await db.collection('reservation').find({ projectId }).toArray()
  const loansBefore = await db.collection('loan').find({ projectId }).sort({ propId: 1 }).toArray()
  const listBefore = await (await get(projectId, admin)).json()
  assert.equal(reservationBefore.length, 1)
  assert.deepEqual(loansBefore.map((loan) => loan.status).sort(), ['Afventer svar', 'Godkendt'])

  assert.equal((await fetch(`${baseUrl}/associations/current/projects/${projectId}/complete`, { method: 'POST', headers: { Authorization: `Bearer ${manager}` } })).status, 200)
  assert.equal((await db.collection('projects').findOne({ _id: projectId }))?.status, 'Afsluttet')
  assert.deepEqual(await db.collection('reservation').find({ projectId }).toArray(), reservationBefore)
  assert.deepEqual(await db.collection('loan').find({ projectId }).sort({ propId: 1 }).toArray(), loansBefore)
  assert.deepEqual(await (await get(projectId, admin)).json(), listBefore)
  assert.equal((await post(projectId, newProp.toHexString(), admin)).status, 409)
  assert.equal((await reserve(plannedProp)).status, 409)
  const projectBefore = await db.collection('projects').findOne({ _id: projectId })
  const reactivation = await fetch(`${baseUrl}/associations/current/projects/${projectId}/reactivate`, { method: 'POST', headers: { Authorization: `Bearer ${manager}` } })
  assert.equal(reactivation.status, 200)
  assert.deepEqual(await db.collection('projects').findOne({ _id: projectId }), { ...projectBefore, status: 'Aktivt' })
  assert.deepEqual(await db.collection('reservation').find({ projectId }).toArray(), reservationBefore)
  assert.deepEqual(await db.collection('loan').find({ projectId }).sort({ propId: 1 }).toArray(), loansBefore)
  assert.deepEqual(await (await get(projectId, admin)).json(), listBefore)
  assert.equal((await post(projectId, newProp.toHexString(), admin)).status, 201)
  assert.equal((await reserve(plannedProp)).status, 201)
})

test('completion and addition of a prop are serialized', async () => {
  const db = getDatabase()
  for (let i = 0; i < 5; i++) {
    const projectId = new ObjectId()
    const id = new ObjectId()
    await db.collection('projects').insertOne({ _id: projectId, associationId: own, status: 'Aktivt' })
    await db.collection('prop').insertOne({ _id: id, associationId: own, name: 'Stol', description: '', availability: true, imageIds: [] })
    const [addition] = await Promise.all([
      post(projectId, id.toHexString(), admin),
      completeAssociationProject(own.toHexString(), projectId.toHexString()),
    ])
    assert.ok([201, 409].includes(addition.status))
    assert.equal(await db.collection('projectProps').countDocuments({ projectId, propId: id }), addition.status === 201 ? 1 : 0)
    assert.equal((await post(projectId, id.toHexString(), manager)).status, 409)
  }
})

test('completing a project concurrently with a loan request preserves a valid ordering', async () => {
  const db = getDatabase()
  for (let i = 0; i < 5; i++) {
    const projectId = new ObjectId()
    const id = new ObjectId()
    await db.collection('projects').insertOne({ _id: projectId, associationId: own, status: 'Aktivt' })
    await db.collection('prop').insertOne({ _id: id, associationId: other, name: 'Stol', description: '', availability: true, imageIds: [] })
    const [request, completion] = await Promise.allSettled([
      requestPropLoan(own.toHexString(), id.toHexString(), { projectId: projectId.toHexString(), startDate: '2099-06-01', endDate: '2099-06-02' }),
      completeAssociationProject(own.toHexString(), projectId.toHexString()),
    ])
    assert.equal(completion.status, 'fulfilled')
    if (request.status === 'rejected') assert.ok(request.reason instanceof LoanRequestConflictError)
    const expected = request.status === 'fulfilled' ? 1 : 0
    assert.equal(await db.collection('loan').countDocuments({ projectId, propId: id }), expected)
    assert.equal(await db.collection('projectProps').countDocuments({ projectId, propId: id }), expected)
  }
})
