import assert from 'node:assert/strict'
import { once } from 'node:events'
import express from 'express'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import { ObjectId } from 'mongodb'
import type { Server } from 'node:http'
import test, { after, before } from 'node:test'
import { closeDatabase, connectToDatabase, getDatabase } from '../config/database.ts'
import type { AssociationDocument } from '../models/association.model.ts'
import type { LoanDocument } from '../models/loan.model.ts'
import type { PropDocument } from '../models/prop.model.ts'
import type { ReservationDocument } from '../models/reservation.model.ts'
import type { StorageLocationDocument } from '../models/storage-location.model.ts'
import associationRouter from '../routes/association.routes.ts'
import { createAccessToken } from './access-token.service.ts'

const originalEnvironment = new Map(
  ['MONGODB_URI', 'MONGODB_DB_NAME', 'AUTH_TOKEN_SECRET']
    .map((key) => [key, process.env[key]]),
)
const testSecret = 'public-prop-detail-test-secret-at-least-32-bytes'
const dayOffset = (days: number): string => {
  const date = new Date()
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

let mongoServer: MongoMemoryReplSet | undefined
let httpServer: Server | undefined
let baseUrl: string
let borrowerToken: string
let ownerToken: string
let ownerAssociationId: ObjectId
let borrowerAssociationId: ObjectId
let propId: ObjectId
let unavailablePropId: ObjectId
let storageLocationId: ObjectId

before(async () => {
  mongoServer = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  process.env.MONGODB_URI = mongoServer.getUri()
  process.env.MONGODB_DB_NAME = 'public_prop_detail_test'
  process.env.AUTH_TOKEN_SECRET = testSecret
  await connectToDatabase()

  ownerAssociationId = new ObjectId()
  borrowerAssociationId = new ObjectId()
  propId = new ObjectId()
  unavailablePropId = new ObjectId()
  storageLocationId = new ObjectId()
  const now = new Date()
  const associations: AssociationDocument[] = [
    {
      name: 'Skarntyden',
      storageLocationIds: [storageLocationId],
      contactPerson: { name: 'Signe Kontakt', email: 'signe@example.dk', phone: '+4512345678' },
      createdAt: now,
      updatedAt: now,
    },
    {
      name: 'Lånerforeningen',
      createdAt: now,
      updatedAt: now,
    },
  ]
  await getDatabase().collection<AssociationDocument>('associations').insertMany([
    { _id: ownerAssociationId, ...associations[0]! },
    { _id: borrowerAssociationId, ...associations[1]! },
  ])
  await getDatabase().collection<StorageLocationDocument>('storagelocation').insertOne({
    _id: storageLocationId,
    address: 'Teatergade 2',
    postalCode: '6700',
    city: 'Esbjerg',
  })

  const prop: PropDocument = {
    name: 'Træstol med armlæn',
    description: 'Brun træstol med polstret sæde.',
    associationId: ownerAssociationId,
    storageLocationId,
    availability: true,
    dimensions: { height: 90, width: 58, depth: 52, unit: 'cm' },
    quantity: 1,
    colour: 'Brun',
    placement: 'Ved bagvæggen, til venstre for reolen.',
    tags: ['Stol', 'Træ'],
    condition: 'Brugt, men stabil.',
    historicalPeriod: '1900-tallet',
    imageIds: [],
  }
  await getDatabase().collection<PropDocument>('prop').insertMany([
    { _id: propId, ...prop },
    { _id: unavailablePropId, ...prop, name: 'Utilgængelig stol', availability: false },
  ])
  await getDatabase().collection<ReservationDocument>('reservation').insertOne({
    associationId: ownerAssociationId,
    propId,
    startDate: new Date(`${dayOffset(10)}T00:00:00.000Z`),
    endDate: new Date(`${dayOffset(12)}T00:00:00.000Z`),
    createdByUserId: new ObjectId().toHexString(),
    createdAt: now,
  })
  await getDatabase().collection<LoanDocument>('loan').insertOne({
    propId,
    ownerAssociationId,
    borrowerAssociationId: new ObjectId(),
    startDate: new Date(`${dayOffset(30)}T00:00:00.000Z`),
    endDate: new Date(`${dayOffset(32)}T00:00:00.000Z`),
    status: 'Godkendt',
  })

  borrowerToken = await createAccessToken({
    userId: new ObjectId().toHexString(),
    firstName: 'Låner',
    lastName: 'Test',
    userName: 'borrower',
    role: 'searchUser',
    associationId: borrowerAssociationId.toHexString(),
  })
  ownerToken = await createAccessToken({
    userId: new ObjectId().toHexString(),
    firstName: 'Ejer',
    lastName: 'Test',
    userName: 'owner',
    role: 'searchUser',
    associationId: ownerAssociationId.toHexString(),
  })

  const app = express()
  app.use(express.json())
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

test('public details provide the approved prop and association information', async () => {
  const response = await fetch(`${baseUrl}/props/${propId.toHexString()}`, {
    headers: { Authorization: `Bearer ${borrowerToken}` },
  })
  assert.equal(response.status, 200)
  const body = await response.json() as { prop: Record<string, unknown> }
  assert.equal(body.prop.name, 'Træstol med armlæn')
  assert.deepEqual(body.prop.storageLocation, {
    address: 'Teatergade 2',
    postalCode: '6700',
    city: 'Esbjerg',
  })
  assert.deepEqual(body.prop.association, {
    id: ownerAssociationId.toHexString(),
    name: 'Skarntyden',
    contactPerson: {
      name: 'Signe Kontakt',
      email: 'signe@example.dk',
      phone: '+4512345678',
    },
  })
  assert.equal(body.prop.placement, 'Ved bagvæggen, til venstre for reolen.')
  assert.equal(Array.isArray(body.prop.occupiedPeriods), true)
  assert.equal('availability' in body.prop, false)
  assert.equal('associationId' in body.prop, false)
})

test('public details require search permission and hide unavailable props', async () => {
  const unauthenticated = await fetch(`${baseUrl}/props/${propId.toHexString()}`)
  assert.equal(unauthenticated.status, 401)

  const hidden = await fetch(`${baseUrl}/props/${unavailablePropId.toHexString()}`, {
    headers: { Authorization: `Bearer ${borrowerToken}` },
  })
  assert.equal(hidden.status, 404)
})

test('loan requests validate dates, reject conflicts, and create pending requests', async () => {
  const headers = {
    Authorization: `Bearer ${borrowerToken}`,
    'Content-Type': 'application/json',
  }
  const invalidDate = await fetch(`${baseUrl}/props/${propId.toHexString()}/loans`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ startDate: 'invalid', endDate: dayOffset(90) }),
  })
  assert.equal(invalidDate.status, 400)

  const pastDate = await fetch(`${baseUrl}/props/${propId.toHexString()}/loans`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ startDate: dayOffset(-1), endDate: dayOffset(1) }),
  })
  assert.equal(pastDate.status, 400)

  const reservedPeriod = await fetch(`${baseUrl}/props/${propId.toHexString()}/loans`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ startDate: dayOffset(10), endDate: dayOffset(11) }),
  })
  assert.equal(reservedPeriod.status, 409)

  const loanedPeriod = await fetch(`${baseUrl}/props/${propId.toHexString()}/loans`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ startDate: dayOffset(30), endDate: dayOffset(31) }),
  })
  assert.equal(loanedPeriod.status, 409)

  const selfRequest = await fetch(`${baseUrl}/props/${propId.toHexString()}/loans`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${ownerToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ startDate: dayOffset(90), endDate: dayOffset(92) }),
  })
  assert.equal(selfRequest.status, 409)

  const startDate = dayOffset(90)
  const endDate = dayOffset(92)
  const response = await fetch(`${baseUrl}/props/${propId.toHexString()}/loans`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ startDate, endDate }),
  })
  assert.equal(response.status, 201)
  const body = await response.json() as {
    message: string
    loan: { id: string; startDate: string; endDate: string; status: string }
  }
  assert.equal(body.message, 'Låneanmodningen er sendt.')
  assert.match(body.loan.id, /^[a-f\d]{24}$/i)
  assert.equal(body.loan.startDate, startDate)
  assert.equal(body.loan.endDate, endDate)
  assert.equal(body.loan.status, 'Afventer svar')
})
