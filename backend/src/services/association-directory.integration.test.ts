import assert from 'node:assert/strict'
import { once } from 'node:events'
import express from 'express'
import { MongoMemoryServer } from 'mongodb-memory-server'
import { ObjectId } from 'mongodb'
import type { Server } from 'node:http'
import test, { after, before } from 'node:test'
import { closeDatabase, connectToDatabase, getDatabase } from '../config/database.ts'
import type { AssociationDocument } from '../models/association.model.ts'
import associationRouter from '../routes/association.routes.ts'
import { createAccessToken } from './access-token.service.ts'

const originalEnvironment = new Map(
  ['MONGODB_URI', 'MONGODB_DB_NAME', 'AUTH_TOKEN_SECRET']
    .map((key) => [key, process.env[key]]),
)
const testSigningSecret = 'association-directory-test-secret-at-least-32-bytes'

let mongoServer: MongoMemoryServer | undefined
let httpServer: Server | undefined
let baseUrl: string
let accessToken: string
let associationIds: { alpha: ObjectId; beta: ObjectId }
let locationId: ObjectId

before(async () => {
  mongoServer = await MongoMemoryServer.create()
  process.env.MONGODB_URI = mongoServer.getUri()
  process.env.MONGODB_DB_NAME = 'association_directory_test'
  process.env.AUTH_TOKEN_SECRET = testSigningSecret
  await connectToDatabase()

  associationIds = { alpha: new ObjectId(), beta: new ObjectId() }
  locationId = new ObjectId()
  const createdAt = new Date()
  const associations: Array<AssociationDocument & { _id: ObjectId }> = [
    { _id: associationIds.beta, name: 'Beta Theatre', createdAt, updatedAt: createdAt },
    {
      _id: associationIds.alpha,
      name: 'Alpha Theatre',
      contactPerson: { name: 'Private Contact', email: 'private@example.test', phone: '123' },
      storageLocationIds: [locationId],
      createdAt,
      updatedAt: createdAt,
    },
  ]
  await getDatabase().collection<AssociationDocument>('associations').insertMany(associations)
  await getDatabase().collection('storagelocation').insertOne({
    _id: locationId, address: 'Industrivej 7', postalCode: '6740', city: 'Bramming',
  })

  accessToken = await createAccessToken({
    userId: new ObjectId().toHexString(),
    firstName: 'Test',
    lastName: 'User',
    userName: 'test.user',
    role: 'searchUser',
    associationId: associationIds.alpha.toHexString(),
  })

  const app = express()
  app.use(associationRouter)
  httpServer = app.listen(0)
  await once(httpServer, 'listening')
  const address = httpServer.address()
  assert.ok(address && typeof address !== 'string')
  baseUrl = `http://127.0.0.1:${address.port}`
})

after(async () => {
  if (httpServer?.listening) {
    await new Promise<void>((resolve, reject) => {
      httpServer?.close((error) => error ? reject(error) : resolve())
    })
  }
  await closeDatabase()
  await mongoServer?.stop()
  for (const [key, value] of originalEnvironment) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
})

test('association directory requires authentication', async () => {
  const response = await fetch(`${baseUrl}/associations`)

  assert.equal(response.status, 401)
  assert.deepEqual(await response.json(), { error: 'Login er påkrævet' })
})

test('association directory returns only sorted ids and names', async () => {
  const response = await fetch(`${baseUrl}/associations`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), {
    associations: [
      { id: associationIds.alpha.toHexString(), name: 'Alpha Theatre' },
      { id: associationIds.beta.toHexString(), name: 'Beta Theatre' },
    ],
  })
})

test('association overview requires authentication and returns contact and linked locations', async () => {
    const anonymous = await fetch(`${baseUrl}/associations/overview`)
    assert.equal(anonymous.status, 401)
    const response = await fetch(`${baseUrl}/associations/overview`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
    assert.deepEqual(await response.json(), {
      associations: [
        {
          id: associationIds.alpha.toHexString(), name: 'Alpha Theatre',
          contactPerson: { name: 'Private Contact', email: 'private@example.test', phone: '123' },
          storageLocations: [{ id: locationId.toHexString(), address: 'Industrivej 7', postalCode: '6740', city: 'Bramming' }],
        },
        { id: associationIds.beta.toHexString(), name: 'Beta Theatre', contactPerson: null, storageLocations: [] },
      ],
    })
})

test('association overview reports missing linked locations rather than omitting them', async () => {
    await getDatabase().collection('storagelocation').deleteOne({ _id: locationId })
    const response = await fetch(`${baseUrl}/associations/overview`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    assert.equal(response.status, 500)
    assert.deepEqual(await response.json(), { error: 'En eller flere lageradresser kunne ikke hentes.' })
})
