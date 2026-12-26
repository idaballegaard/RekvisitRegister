import assert from 'node:assert/strict'
import { once } from 'node:events'
import express from 'express'
import { MongoMemoryServer } from 'mongodb-memory-server'
import { ObjectId } from 'mongodb'
import type { Server } from 'node:http'
import test, { after, before, mock } from 'node:test'
import { closeDatabase, connectToDatabase, getDatabase } from '../config/database.ts'
import type { AssociationDocument } from '../models/association.model.ts'
import type { UserDocument } from '../models/user.model.ts'
import associationRouter from '../routes/association.routes.ts'
import { createAccessToken } from './access-token.service.ts'
import { getAssociationOverview } from './association.service.ts'

const originalEnvironment = new Map(
  ['MONGODB_URI', 'MONGODB_DB_NAME', 'AUTH_TOKEN_SECRET']
    .map((key) => [key, process.env[key]]),
)
const testSigningSecret = 'association-directory-test-secret-at-least-32-bytes'

let mongoServer: MongoMemoryServer | undefined
let httpServer: Server | undefined
let baseUrl: string
let accessToken: string
let authenticatedUserId: ObjectId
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

  authenticatedUserId = new ObjectId()
  await getDatabase().collection<UserDocument>('users').insertOne({
    _id: authenticatedUserId, firstName: 'Test', lastName: 'User', userName: 'test.user',
    email: 'test@example.test', passwordHash: 'test', role: 'searchUser',
    associationId: associationIds.alpha, createdAt, updatedAt: createdAt,
  })
  accessToken = await createAccessToken({
    userId: authenticatedUserId.toHexString(),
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
      currentAssociationId: associationIds.alpha.toHexString(),
      associations: [
        {
          id: associationIds.alpha.toHexString(), name: 'Alpha Theatre',
          contactPerson: { name: 'Private Contact', email: 'private@example.test', phone: '123' },
          storageLocations: [{ id: locationId.toHexString(), address: 'Industrivej 7', postalCode: '6740', city: 'Bramming' }],
          hasUnavailableContactInformation: false,
          hasUnavailableStorageLocations: false,
        },
        { id: associationIds.beta.toHexString(), name: 'Beta Theatre', contactPerson: null, storageLocations: [], hasUnavailableContactInformation: false, hasUnavailableStorageLocations: false },
      ],
    })
})

test('association overview retains associations with missing or invalid names', async () => {
  const associations = getDatabase().collection('associations')
  const log = mock.method(console, 'error', () => {})
  try {
    for (const name of [null, '', '   ', 123, undefined]) {
      if (name === undefined) {
        await associations.updateOne({ _id: associationIds.alpha }, { $unset: { name: '' } })
      } else {
        await associations.updateOne({ _id: associationIds.alpha }, { $set: { name } })
      }
      const response = await fetch(`${baseUrl}/associations/overview`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      })
      assert.equal(response.status, 200)
      const body = await response.json() as { associations: Array<{
        id: string; name: string | null; contactPerson: { email: string } | null; storageLocations: Array<{ id: string }>
      }> }
      assert.equal(body.associations.length, 2)
      const affected = body.associations.find((association) => association.id === associationIds.alpha.toHexString())
      const other = body.associations.find((association) => association.id === associationIds.beta.toHexString())
      assert.equal(affected?.name, null)
      assert.equal(affected?.contactPerson?.email, 'private@example.test')
      assert.equal(affected?.storageLocations[0]?.id, locationId.toHexString())
      assert.equal(other?.name, 'Beta Theatre')
    }
    assert.equal(log.mock.calls.length, 5)
    for (const call of log.mock.calls) {
      assert.match(String(call.arguments[0]), new RegExp(associationIds.alpha.toHexString()))
    }
  } finally {
    log.mock.restore()
    await associations.updateOne({ _id: associationIds.alpha }, { $set: { name: 'Alpha Theatre' } })
  }
})

test('association overview preserves valid contact fields and logs invalid contact data', async () => {
  const associations = getDatabase().collection('associations')
  const log = mock.method(console, 'error', () => {})
  try {
    for (const [contactPerson, expected] of [
      [{ name: 'Kontakt', email: 'invalid-email', phone: '123' }, { name: 'Kontakt', email: '', phone: '123' }],
      [{ name: 'Kontakt', email: 'test@example.dk' }, { name: 'Kontakt', email: 'test@example.dk', phone: '' }],
      ['invalid', null],
    ] as const) {
      await associations.updateOne({ _id: associationIds.alpha }, { $set: { contactPerson } })
      const response = await fetch(`${baseUrl}/associations/overview`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      })
      assert.equal(response.status, 200)
      const body = await response.json() as { associations: Array<{
        contactPerson: unknown; hasUnavailableContactInformation: boolean; storageLocations: unknown[]
      }> }
      assert.equal(body.associations.length, 2)
      assert.deepEqual(body.associations[0]?.contactPerson, expected)
      assert.equal(body.associations[0]?.hasUnavailableContactInformation, true)
      assert.equal(body.associations[0]?.storageLocations.length, 1)
      assert.equal(body.associations[1]?.hasUnavailableContactInformation, false)
    }
    assert.equal(log.mock.calls.length, 3)
    for (const call of log.mock.calls) {
      assert.match(String(call.arguments[0]), new RegExp(associationIds.alpha.toHexString()))
      assert.doesNotMatch(String(call.arguments[0]), /invalid-email|test@example.dk/)
    }
  } finally {
    log.mock.restore()
    await associations.updateOne({ _id: associationIds.alpha }, {
      $set: { contactPerson: { name: 'Private Contact', email: 'private@example.test', phone: '123' } },
    })
  }
})

test('association overview preserves valid locations and reports invalid references', async () => {
    const missingId = new ObjectId()
    const invalidId = new ObjectId()
    const associations = getDatabase().collection('associations')
    await getDatabase().collection('storagelocation').insertOne({
      _id: invalidId, address: '', postalCode: '6700', city: 'Esbjerg',
    })
    await associations.updateOne({ _id: associationIds.alpha }, {
      $set: { storageLocationIds: [locationId, missingId, invalidId, 'invalid-reference'] },
    })
    const log = mock.method(console, 'error', () => {})
    try {
      const response = await fetch(`${baseUrl}/associations/overview`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      })
      assert.equal(response.status, 200)
      const body = await response.json() as { associations: Array<{
        id: string; storageLocations: Array<{ id: string }>; hasUnavailableStorageLocations: boolean
      }> }
      assert.equal(body.associations.length, 2)
      assert.deepEqual(body.associations[0]?.storageLocations.map((location) => location.id), [locationId.toHexString()])
      assert.equal(body.associations[0]?.hasUnavailableStorageLocations, true)
      assert.equal(body.associations[1]?.hasUnavailableStorageLocations, false)
      const messages = log.mock.calls.map((call) => String(call.arguments[0]))
      assert.equal(messages.length, 3)
      assert.ok(messages.every((message) => message.includes(associationIds.alpha.toHexString())))
      assert.ok(messages.some((message) => message.includes(missingId.toHexString())))
      assert.ok(messages.some((message) => message.includes(invalidId.toHexString())))
      assert.ok(messages.some((message) => message.includes('indeks 3')))
    } finally {
      log.mock.restore()
    }
})

test('association overview flags a malformed location list without affecting other associations', async () => {
  await getDatabase().collection('associations').updateOne({ _id: associationIds.alpha }, {
    $set: { storageLocationIds: 'invalid' },
  })

  const log = mock.method(console, 'error', () => {})
  try {
    const response = await fetch(`${baseUrl}/associations/overview`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    assert.equal(response.status, 200)
    const body = await response.json() as { associations: Array<{
      storageLocations: unknown[]; hasUnavailableStorageLocations: boolean
    }> }
    assert.deepEqual(body.associations[0]?.storageLocations, [])
    assert.equal(body.associations[0]?.hasUnavailableStorageLocations, true)
    assert.equal(body.associations[1]?.hasUnavailableStorageLocations, false)
    assert.match(String(log.mock.calls[0]?.arguments[0]), new RegExp(associationIds.alpha.toHexString()))
  } finally {
    log.mock.restore()
  }
})

test('association overview reports a database connection failure', async () => {
  await closeDatabase()
  await assert.rejects(getAssociationOverview(), /MongoDB er ikke forbundet/)
})
