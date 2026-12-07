import assert from 'node:assert/strict'
import { once } from 'node:events'
import express from 'express'
import { MongoMemoryServer } from 'mongodb-memory-server'
import { ObjectId } from 'mongodb'
import type { Server } from 'node:http'
import test, { after, before } from 'node:test'
import { closeDatabase, connectToDatabase, getDatabase } from '../config/database.ts'
import associationRouter from '../routes/association.routes.ts'
import { createAccessToken } from './access-token.service.ts'

const originalUri = process.env.MONGODB_URI
const originalDb = process.env.MONGODB_DB_NAME
const originalSecret = process.env.AUTH_TOKEN_SECRET
let mongo: MongoMemoryServer
let server: Server
let baseUrl: string
const own = new ObjectId()
const other = new ObjectId()
const ownId = new ObjectId()
let adminToken: string
let managerToken: string
let searchToken: string

before(async () => {
  mongo = await MongoMemoryServer.create()
  process.env.MONGODB_URI = mongo.getUri()
  process.env.MONGODB_DB_NAME = 'project_overview_test'
  process.env.AUTH_TOKEN_SECRET = 'project-overview-test-secret-at-least-32-bytes'
  await connectToDatabase()
  await getDatabase().collection('projects').insertMany([
    { _id: ownId, associationId: own, name: 'Forårsforestilling', status: 'Aktivt', startDate: new Date('2027-03-01T00:00:00Z'), endDate: new Date('2027-04-15T00:00:00Z') },
    { associationId: own, name: 'Tidligere forestilling', status: 'Afsluttet', startDate: new Date('2026-03-01T00:00:00Z'), endDate: new Date('2026-04-01T00:00:00Z') },
    { associationId: other, name: 'Anden forenings projekt', status: 'Aktivt', startDate: new Date('2027-03-01T00:00:00Z'), endDate: new Date('2027-04-01T00:00:00Z') },
  ])
  const token = (role: 'associationAdmin' | 'propManager' | 'searchUser') => createAccessToken({
    userId: new ObjectId().toHexString(), firstName: 'Test', lastName: 'User', userName: 'test',
    role, associationId: own.toHexString(),
  })
  ;[adminToken, managerToken, searchToken] = await Promise.all([token('associationAdmin'), token('propManager'), token('searchUser')])
  const app = express()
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
  const token = await createAccessToken({
    userId: new ObjectId().toHexString(), firstName: 'Test', lastName: 'User', userName: 'test',
    role: 'propManager', associationId: new ObjectId().toHexString(),
  })
  const response = await fetch(`${baseUrl}/associations/current/projects`, { headers: { Authorization: `Bearer ${token}` } })
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { projects: [] })
})

test('reports invalid project data explicitly', async () => {
  await getDatabase().collection('projects').updateOne({ _id: ownId }, { $set: { status: 'Ugyldig' } })
  const response = await fetch(`${baseUrl}/associations/current/projects`, { headers: { Authorization: `Bearer ${adminToken}` } })
  assert.equal(response.status, 500)
  assert.match((await response.json() as { error: string }).error, /ugyldige oplysninger/)
})
