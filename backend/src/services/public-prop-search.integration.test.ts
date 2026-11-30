import assert from 'node:assert/strict'
import { once } from 'node:events'
import express from 'express'
import { MongoMemoryServer } from 'mongodb-memory-server'
import { ObjectId } from 'mongodb'
import type { Server } from 'node:http'
import test, { after, before } from 'node:test'
import { closeDatabase, connectToDatabase, getDatabase } from '../config/database.ts'
import type { AssociationDocument } from '../models/association.model.ts'
import type { LoanDocument } from '../models/loan.model.ts'
import type { PropDocument } from '../models/prop.model.ts'
import type { ReservationDocument } from '../models/reservation.model.ts'
import associationRouter from '../routes/association.routes.ts'
import { createAccessToken } from './access-token.service.ts'

const originalEnvironment = new Map(
  ['MONGODB_URI', 'MONGODB_DB_NAME', 'AUTH_TOKEN_SECRET']
    .map((key) => [key, process.env[key]]),
)
const searchTestSecret = 'public-search-test-secret-has-at-least-32-bytes'

let mongoServer: MongoMemoryServer | undefined
let httpServer: Server | undefined
let baseUrl: string
let accessToken: string
let associationId: ObjectId
let otherAssociationId: ObjectId
let propIds: {
  available: ObjectId
  reserved: ObjectId
  loaned: ObjectId
  disabled: ObjectId
  otherAssociation: ObjectId
}

function createProp(
  id: ObjectId,
  ownerAssociationId: ObjectId,
  overrides: Partial<PropDocument> = {},
): PropDocument & { _id: ObjectId } {
  return {
    _id: id,
    name: 'Antique lamp',
    description: 'A brass theatre lamp',
    associationId: ownerAssociationId,
    storageLocationId: new ObjectId(),
    availability: true,
    dimensions: { height: 1, width: 1, depth: 1, unit: 'cm' },
    quantity: 1,
    colour: 'brass',
    placement: 'shelf 1',
    tags: ['lamp'],
    condition: 'Good condition',
    historicalPeriod: '1920s',
    ...overrides,
  }
}

before(async () => {
  mongoServer = await MongoMemoryServer.create()
  process.env.MONGODB_URI = mongoServer.getUri()
  process.env.MONGODB_DB_NAME = 'public_prop_search_test'
  process.env.AUTH_TOKEN_SECRET = searchTestSecret
  await connectToDatabase()

  associationId = new ObjectId()
  otherAssociationId = new ObjectId()
  propIds = {
    available: new ObjectId(),
    reserved: new ObjectId(),
    loaned: new ObjectId(),
    disabled: new ObjectId(),
    otherAssociation: new ObjectId(),
  }

  const associations: AssociationDocument[] = [
    { name: 'Esbjerg Theatre', createdAt: new Date(), updatedAt: new Date() },
    { name: 'Other Theatre', createdAt: new Date(), updatedAt: new Date() },
  ]
  await getDatabase().collection<AssociationDocument>('associations').insertMany([
    { _id: associationId, ...associations[0] },
    { _id: otherAssociationId, ...associations[1] },
  ])
  await getDatabase().collection('prop').insertMany([
    createProp(propIds.available, associationId),
    createProp(propIds.reserved, associationId, { name: 'Reserved lamp' }),
    createProp(propIds.loaned, associationId, { name: 'Loaned lamp' }),
    createProp(propIds.disabled, associationId, { name: 'Unavailable lamp', availability: false }),
    createProp(propIds.otherAssociation, otherAssociationId),
  ])

  await getDatabase().collection<ReservationDocument>('reservation').insertOne({
    associationId,
    propId: propIds.reserved,
    startDate: new Date('2027-01-10T00:00:00.000Z'),
    endDate: new Date('2027-01-12T00:00:00.000Z'),
    createdByUserId: new ObjectId().toHexString(),
    createdAt: new Date(),
  })
  await getDatabase().collection<LoanDocument>('loan').insertOne({
    propId: propIds.loaned,
    ownerAssociationId: associationId,
    borrowerAssociationId: otherAssociationId,
    startDate: new Date('2027-01-12T00:00:00.000Z'),
    endDate: new Date('2027-01-15T00:00:00.000Z'),
    status: 'Godkendt',
  })
  accessToken = await createAccessToken({
    userId: new ObjectId().toHexString(),
    firstName: 'Search',
    lastName: 'Tester',
    userName: 'search.tester',
    role: 'searchUser',
    associationId: associationId.toHexString(),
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

test('public search matches names and descriptions and returns only public card fields', async () => {
  const response = await fetch(`${baseUrl}/props/search?q=brass`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })

  assert.equal(response.status, 200)
  const body = await response.json() as { results: Array<Record<string, unknown>> }
  assert.equal(body.results.length, 4)
  const firstAssociationResult = body.results.find(
    (result) => result.id === propIds.available.toHexString(),
  )
  assert.deepEqual(firstAssociationResult, {
    id: propIds.available.toHexString(),
    name: 'Antique lamp',
    description: 'A brass theatre lamp',
    association: {
      id: associationId.toHexString(),
      name: 'Esbjerg Theatre',
    },
  })
  assert.equal('storageLocationId' in body.results[0]!, false)
  assert.equal('condition' in body.results[0]!, false)
})

test('public search filters by association and respects inclusive reservation and approved-loan dates', async () => {
  const associationResponse = await fetch(
    `${baseUrl}/props/search?q=lamp&associationId=${associationId.toHexString()}`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  )
  const associationBody = await associationResponse.json() as { results: Array<{ id: string }> }
  assert.deepEqual(
    associationBody.results.map(({ id }) => id).sort(),
    [propIds.available, propIds.loaned, propIds.reserved].map((id) => id.toHexString()).sort(),
  )

  const dateResponse = await fetch(
    `${baseUrl}/props/search?q=lamp&fromDate=2027-01-12&toDate=2027-01-12`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  )
  const dateBody = await dateResponse.json() as { results: Array<{ id: string }> }
  assert.deepEqual(
    dateBody.results.map(({ id }) => id).sort(),
    [propIds.available, propIds.otherAssociation].map((id) => id.toHexString()).sort(),
  )
})

test('public search rejects invalid, incomplete and unbounded queries', async () => {
  for (const query of [
    '',
    'associationId=not-an-id',
    'q=lamp&fromDate=2027-01-12',
    'q=lamp&fromDate=2027-02-01&toDate=2027-01-01',
    `q=${'x'.repeat(101)}`,
  ]) {
    const response = await fetch(`${baseUrl}/props/search?${query}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    assert.equal(response.status, 400, query)
  }
})

test('public search treats regular-expression syntax as literal text', async () => {
  const response = await fetch(`${baseUrl}/props/search?q=${encodeURIComponent('.*')}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })

  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { results: [] })
})

test('public search requires authentication', async () => {
  const response = await fetch(`${baseUrl}/props/search?q=lamp`)

  assert.equal(response.status, 401)
  assert.deepEqual(await response.json(), { error: 'Login er påkrævet' })
})
