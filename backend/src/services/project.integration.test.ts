import assert from 'node:assert/strict'
import { once } from 'node:events'
import express from 'express'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import { ObjectId } from 'mongodb'
import type { Server } from 'node:http'
import test, { after, before } from 'node:test'
import { closeDatabase, connectToDatabase, getDatabase } from '../config/database.ts'
import associationRouter from '../routes/association.routes.ts'
import { createAccessToken } from './access-token.service.ts'

const originalUri = process.env.MONGODB_URI
const originalDb = process.env.MONGODB_DB_NAME
const originalSecret = process.env.AUTH_TOKEN_SECRET
let mongo: MongoMemoryReplSet
let server: Server
let baseUrl: string
const own = new ObjectId()
const other = new ObjectId()
const ownId = new ObjectId()
const otherId = new ObjectId()
const completedId = new ObjectId()
let adminToken: string
let managerToken: string
let searchToken: string
const adminId = new ObjectId()
const managerId = new ObjectId()

before(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  process.env.MONGODB_URI = mongo.getUri()
  process.env.MONGODB_DB_NAME = 'project_overview_test'
  process.env.AUTH_TOKEN_SECRET = 'project-overview-test-secret-at-least-32-bytes'
  await connectToDatabase()
  await getDatabase().collection('associations').insertMany([
    { _id: own, name: 'Egen forening' },
    { _id: other, name: 'Anden forening' },
  ])
  await getDatabase().collection('projects').insertMany([
    { _id: ownId, associationId: own, name: 'Forårsforestilling', description: 'En beskrivelse', status: 'Aktivt', startDate: new Date('2027-03-01T00:00:00Z'), endDate: new Date('2027-04-15T00:00:00Z'), createdBy: adminId, createdAt: new Date('2026-01-01T00:00:00Z') },
    { _id: completedId, associationId: own, name: 'Tidligere forestilling', description: '', status: 'Afsluttet', startDate: new Date('2026-03-01T00:00:00Z'), endDate: new Date('2026-04-01T00:00:00Z') },
    { _id: otherId, associationId: other, name: 'Anden forenings projekt', description: 'Privat', status: 'Aktivt', startDate: new Date('2027-03-01T00:00:00Z'), endDate: new Date('2027-04-01T00:00:00Z') },
  ])
  const searchId = new ObjectId()
  await getDatabase().collection('users').insertMany([
    { _id: adminId, firstName: 'Test', lastName: 'Admin', userName: 'test.admin', email: 'admin@example.test', passwordHash: 'test', role: 'associationAdmin', associationId: own, createdAt: new Date(), updatedAt: new Date() },
    { _id: managerId, firstName: 'Test', lastName: 'Manager', userName: 'test.manager', email: 'manager@example.test', passwordHash: 'test', role: 'propManager', associationId: own, createdAt: new Date(), updatedAt: new Date() },
    { _id: searchId, firstName: 'Test', lastName: 'Search', userName: 'test.search', email: 'search@example.test', passwordHash: 'test', role: 'searchUser', associationId: own, createdAt: new Date(), updatedAt: new Date() },
  ])
  const token = (role: 'associationAdmin' | 'propManager' | 'searchUser') => createAccessToken({
    userId: (role === 'associationAdmin' ? adminId : role === 'propManager' ? managerId : searchId).toHexString(), firstName: 'Test', lastName: 'User', userName: `test.${role}`,
    role, associationId: own.toHexString(),
  })
  ;[adminToken, managerToken, searchToken] = await Promise.all([token('associationAdmin'), token('propManager'), token('searchUser')])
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
  for (const [key, value] of [['MONGODB_URI', originalUri], ['MONGODB_DB_NAME', originalDb], ['AUTH_TOKEN_SECRET', originalSecret]] as const) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
})

test('requires authentication and permission for projects', async () => {
  assert.equal((await fetch(`${baseUrl}/associations/current/projects`)).status, 401)
  assert.equal((await fetch(`${baseUrl}/associations/current/projects`, { headers: { Authorization: `Bearer ${searchToken}` } })).status, 403)
})

test('both authorized roles see only their association projects', async () => {
  for (const token of [adminToken, managerToken]) {
    const response = await fetch(`${baseUrl}/associations/current/projects?associationId=${other.toHexString()}`, { headers: { Authorization: `Bearer ${token}` } })
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
    const body = await response.json() as { projects: Array<{ name: string; startDate: string; status: string }> }
    assert.deepEqual(body.projects.map((project) => project.name), ['Tidligere forestilling', 'Forårsforestilling'])
    assert.equal(body.projects[1]?.startDate, '2027-03-01')
    assert.equal(body.projects[1]?.status, 'Aktivt')
  }
})

test('returns an empty list for an association with no projects', async () => {
  const emptyAssociationId = new ObjectId()
  const emptyUserId = new ObjectId()
  await getDatabase().collection('associations').insertOne({ _id: emptyAssociationId, name: 'Tom forening' })
  await getDatabase().collection('users').insertOne({
    _id: emptyUserId, firstName: 'Test', lastName: 'Empty', userName: 'test.empty',
    email: 'empty@example.test', passwordHash: 'test', role: 'propManager',
    associationId: emptyAssociationId, createdAt: new Date(), updatedAt: new Date(),
  })
  const token = await createAccessToken({
    userId: emptyUserId.toHexString(), firstName: 'Test', lastName: 'Empty', userName: 'test.empty',
    role: 'propManager', associationId: emptyAssociationId.toHexString(),
  })
  const response = await fetch(`${baseUrl}/associations/current/projects`, { headers: { Authorization: `Bearer ${token}` } })
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { projects: [] })
})

test('creates projects for both roles using authenticated identity, not client fields', async () => {
  for (const [token, userId] of [[adminToken, adminId], [managerToken, managerId]] as const) {
    const response = await fetch(`${baseUrl}/associations/current/projects`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: '  Ny forestilling  ', description: '  Beskrivelse  ', startDate: '2027-03-01', endDate: '2027-03-01', associationId: other.toHexString(), createdBy: other.toHexString(), status: 'Afsluttet' }),
    })
    assert.equal(response.status, 201)
    const { project } = await response.json() as { project: { id: string; name: string; status: string; startDate: string; endDate: string } }
    assert.deepEqual({ ...project, id: undefined }, { id: undefined, name: 'Ny forestilling', status: 'Aktivt', startDate: '2027-03-01', endDate: '2027-03-01' })
    const stored = await getDatabase().collection('projects').findOne({ _id: new ObjectId(project.id) })
    assert.ok(stored)
    assert.ok(stored.associationId.equals(own))
    assert.ok(stored.createdBy.equals(userId))
    assert.equal(stored.description, 'Beskrivelse')
    assert.equal(stored.startDate.toISOString(), '2027-03-01T00:00:00.000Z')
    assert.ok(stored.createdAt instanceof Date)
  }
  const list = await fetch(`${baseUrl}/associations/current/projects`, { headers: { Authorization: `Bearer ${adminToken}` } })
  const body = await list.json() as { projects: Array<{ name: string }> }
  assert.equal(body.projects.filter((project) => project.name === 'Ny forestilling').length, 2)
})

test('rejects unauthorized and invalid creation without writing', async () => {
  const url = `${baseUrl}/associations/current/projects`
  const valid = { name: 'Projekt', description: '', startDate: '2027-01-01', endDate: '2027-01-01' }
  const count = await getDatabase().collection('projects').countDocuments()
  const post = (body: unknown, token?: string) => fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  })
  assert.equal((await post(valid)).status, 401)
  assert.equal((await post(valid, searchToken)).status, 403)
  for (const value of [
    null, [], { ...valid, name: '  ' }, { ...valid, name: 'a'.repeat(121) },
    { ...valid, description: 'a'.repeat(2001) }, { ...valid, description: 5 },
    { ...valid, startDate: '2027-02-29' }, { ...valid, endDate: '2026-12-31' },
    { ...valid, endDate: '' },
  ]) {
    assert.equal((await post(value, adminToken)).status, 400)
  }
  assert.equal(await getDatabase().collection('projects').countDocuments(), count)
})

test('reads and edits active and completed projects for both roles while preserving metadata', async () => {
  for (const [token, id, status] of [[adminToken, ownId, 'Aktivt'], [managerToken, completedId, 'Afsluttet']] as const) {
    const url = `${baseUrl}/associations/current/projects/${id}`
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
    const before = await getDatabase().collection('projects').findOne({ _id: id })
    const read = await fetch(url, { headers })
    assert.equal(read.status, 200)
    assert.equal(read.headers.get('cache-control'), 'private, no-store')
    assert.equal(typeof ((await read.json()) as { project: { description: unknown } }).project.description, 'string')
    const response = await fetch(url, { method: 'PATCH', headers, body: JSON.stringify({
      name: '  Rettet forestilling ', description: '  Ny beskrivelse ', startDate: '2027-05-01', endDate: '2027-05-02',
      status: 'Aktivt', associationId: other.toHexString(), createdBy: managerId.toHexString(),
    }) })
    assert.equal(response.status, 200)
    const result = await response.json() as { project: { id: string; name: string; description: string; status: string } }
    assert.equal(result.project.id, id.toHexString())
    assert.equal(result.project.name, 'Rettet forestilling')
    assert.equal(result.project.description, 'Ny beskrivelse')
    assert.equal(result.project.status, status)
    const saved = await getDatabase().collection('projects').findOne({ _id: id })
    assert.ok(saved && before)
    assert.ok(saved.associationId.equals(own))
    assert.deepEqual(saved.createdBy, before.createdBy)
    assert.deepEqual(saved.createdAt, before.createdAt)
    assert.equal(saved.startDate.toISOString(), '2027-05-01T00:00:00.000Z')
    assert.equal(saved.endDate.toISOString(), '2027-05-02T00:00:00.000Z')
  }
})

test('blocks invalid, unauthorized and cross-association edits and reads', async () => {
  const valid = { name: 'Projekt', description: '', startDate: '2027-01-01', endDate: '2027-01-02' }
  const send = (id: string, method: 'GET' | 'PATCH', token?: string, body: unknown = valid) => fetch(`${baseUrl}/associations/current/projects/${id}`, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(method === 'PATCH' ? { body: JSON.stringify(body) } : {}),
  })
  const original = await getDatabase().collection('projects').findOne({ _id: otherId })
  for (const method of ['GET', 'PATCH'] as const) {
    assert.equal((await send(ownId.toHexString(), method)).status, 401)
    assert.equal((await send(ownId.toHexString(), method, searchToken)).status, 403)
    assert.equal((await send(otherId.toHexString(), method, adminToken)).status, 404)
    assert.equal((await send('invalid', method, adminToken)).status, 404)
    assert.equal((await send(new ObjectId().toHexString(), method, adminToken)).status, 404)
  }
  for (const invalid of [{ ...valid, name: ' ' }, { ...valid, startDate: '2027-02-29' }, { ...valid, endDate: '2026-01-01' }, { ...valid, description: 'x'.repeat(2001) }]) {
    assert.equal((await send(ownId.toHexString(), 'PATCH', adminToken, invalid)).status, 400)
  }
  assert.deepEqual(await getDatabase().collection('projects').findOne({ _id: otherId }), original)
})

test('completes only active projects for both roles while preserving all other data', async () => {
  const collection = getDatabase().collection('projects')
  const ids = [new ObjectId(), new ObjectId()]
  for (const id of ids) await collection.insertOne({
    _id: id, associationId: own, name: 'Projekt til afslutning', description: 'Beskrivelse',
    startDate: new Date('2027-01-01'), endDate: new Date('2027-03-01'), status: 'Aktivt', createdBy: adminId, createdAt: new Date('2026-01-01'),
  })
  for (const [index, token] of [adminToken, managerToken].entries()) {
    const id = ids[index]!
    const before = await collection.findOne({ _id: id })
    const url = `${baseUrl}/associations/current/projects/${id}/complete`
    const response = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${token}` } })
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
    assert.deepEqual(await response.json(), { id: id.toHexString(), status: 'Afsluttet' })
    assert.deepEqual(await collection.findOne({ _id: id }), { ...before, status: 'Afsluttet' })
    assert.equal((await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${token}` } })).status, 409)
    const edit = await fetch(`${baseUrl}/associations/current/projects/${id}`, {
      method: 'PATCH', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Rettet efter afslutning', description: '', startDate: '2027-01-01', endDate: '2027-03-01' }),
    })
    assert.equal(edit.status, 200)
    assert.equal(((await edit.json()) as { project: { status: string } }).project.status, 'Afsluttet')
  }
})

test('rejects unauthorized, foreign, invalid and concurrent completion requests', async () => {
  const collection = getDatabase().collection('projects')
  const id = new ObjectId()
  await collection.insertOne({ _id: id, associationId: own, status: 'Aktivt' })
  const send = (target: string, token?: string) => fetch(`${baseUrl}/associations/current/projects/${target}/complete`, {
    method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {},
  })
  assert.equal((await send(id.toHexString())).status, 401)
  assert.equal((await send(id.toHexString(), searchToken)).status, 403)
  assert.equal((await send(otherId.toHexString(), adminToken)).status, 404)
  assert.equal((await send('invalid', adminToken)).status, 404)
  assert.equal((await send(new ObjectId().toHexString(), adminToken)).status, 404)
  const results = await Promise.all([send(id.toHexString(), adminToken), send(id.toHexString(), managerToken)])
  assert.deepEqual(results.map((result) => result.status).sort(), [200, 409])
  assert.equal((await collection.findOne({ _id: otherId }))?.status, 'Aktivt')
  await collection.deleteOne({ _id: id })
})

test('reactivates completed projects for both roles and rejects unauthorized or concurrent requests', async () => {
  const collection = getDatabase().collection('projects')
  const send = (target: string, token?: string) => fetch(`${baseUrl}/associations/current/projects/${target}/reactivate`, {
    method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {},
  })
  for (const token of [adminToken, managerToken]) {
    const id = new ObjectId()
    await collection.insertOne({ _id: id, associationId: own, status: 'Afsluttet', startDate: new Date('2020-01-01'), endDate: new Date('2020-01-02'), name: 'Tidligere projekt' })
    const before = await collection.findOne({ _id: id })
    assert.equal((await send(id.toHexString())).status, 401)
    assert.equal((await send(id.toHexString(), searchToken)).status, 403)
    const response = await send(id.toHexString(), token)
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
    assert.deepEqual(await response.json(), { id: id.toHexString(), status: 'Aktivt' })
    assert.deepEqual(await collection.findOne({ _id: id }), { ...before, status: 'Aktivt' })
    assert.equal((await send(id.toHexString(), token)).status, 409)
  }
  assert.equal((await send(otherId.toHexString(), adminToken)).status, 404)
  assert.equal((await send('invalid', adminToken)).status, 404)
  assert.equal((await send(new ObjectId().toHexString(), adminToken)).status, 404)
  const id = new ObjectId()
  await collection.insertOne({ _id: id, associationId: own, status: 'Afsluttet' })
  const results = await Promise.all([send(id.toHexString(), adminToken), send(id.toHexString(), managerToken)])
  assert.deepEqual(results.map((result) => result.status).sort(), [200, 409])
  await collection.deleteOne({ _id: id })
})

test('reports invalid project data explicitly', async () => {
  await getDatabase().collection('projects').updateOne({ _id: ownId }, { $set: { status: 'Ugyldig' } })
  const before = await getDatabase().collection('projects').findOne({ _id: ownId })
  const completion = await fetch(`${baseUrl}/associations/current/projects/${ownId}/complete`, {
    method: 'POST', headers: { Authorization: `Bearer ${adminToken}` },
  })
  assert.equal(completion.status, 500)
  assert.equal((await fetch(`${baseUrl}/associations/current/projects/${ownId}/reactivate`, {
    method: 'POST', headers: { Authorization: `Bearer ${adminToken}` },
  })).status, 500)
  assert.deepEqual(await getDatabase().collection('projects').findOne({ _id: ownId }), before)
  const update = await fetch(`${baseUrl}/associations/current/projects/${ownId}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Navn', description: '', startDate: '2027-01-01', endDate: '2027-01-02' }),
  })
  assert.equal(update.status, 500)
  assert.deepEqual(await getDatabase().collection('projects').findOne({ _id: ownId }), before)
  const response = await fetch(`${baseUrl}/associations/current/projects`, { headers: { Authorization: `Bearer ${adminToken}` } })
  assert.equal(response.status, 500)
  assert.match((await response.json() as { error: string }).error, /ugyldige oplysninger/)
})
