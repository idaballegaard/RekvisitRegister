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
import { LoanRequestConflictError, requestPropLoan as requestPropLoanAsUser, type LoanRequestInput } from './loan.service.ts'
import { getPublicPropDetail } from './public-prop-detail.service.ts'
import { danishDate } from './danish-date.ts'

const originalEnvironment = new Map(
  ['MONGODB_URI', 'MONGODB_DB_NAME', 'AUTH_TOKEN_SECRET']
    .map((key) => [key, process.env[key]]),
)
const testSecret = 'public-prop-detail-test-secret-at-least-32-bytes'
const dayOffset = (days: number): string => {
  const date = new Date(`${danishDate()}T00:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

let mongoServer: MongoMemoryReplSet | undefined
let httpServer: Server | undefined
let baseUrl: string
let borrowerToken: string
let searchToken: string
const borrowerUserId = new ObjectId()
const searchUserId = new ObjectId()
const ownerUserId = new ObjectId()
const managerUserId = new ObjectId()
const requestPropLoan = (associationId: string, propId: string, input: LoanRequestInput) =>
  requestPropLoanAsUser(associationId, propId, input, borrowerUserId.toHexString())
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
  await getDatabase().collection('users').insertMany([
    { _id: borrowerUserId, firstName: 'Låner', lastName: 'Test', userName: 'borrower', email: 'borrower@example.test', passwordHash: 'test', role: 'associationAdmin', associationId: borrowerAssociationId, createdAt: now, updatedAt: now },
    { _id: searchUserId, firstName: 'Søg', lastName: 'Test', userName: 'search', email: 'search@example.test', passwordHash: 'test', role: 'searchUser', associationId: borrowerAssociationId, createdAt: now, updatedAt: now },
    { _id: ownerUserId, firstName: 'Ejer', lastName: 'Test', userName: 'owner', email: 'owner@example.test', passwordHash: 'test', role: 'associationAdmin', associationId: ownerAssociationId, createdAt: now, updatedAt: now },
    { _id: managerUserId, firstName: 'Manager', lastName: 'Test', userName: 'manager', email: 'manager@example.test', passwordHash: 'test', role: 'propManager', associationId: borrowerAssociationId, createdAt: now, updatedAt: now },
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
    userId: borrowerUserId.toHexString(),
    firstName: 'Låner',
    lastName: 'Test',
    userName: 'borrower',
    role: 'associationAdmin',
    associationId: borrowerAssociationId.toHexString(),
  })
  searchToken = await createAccessToken({
    userId: searchUserId.toHexString(), firstName: 'Søg', lastName: 'Test',
    userName: 'search', role: 'searchUser', associationId: borrowerAssociationId.toHexString(),
  })
  ownerToken = await createAccessToken({
    userId: ownerUserId.toHexString(),
    firstName: 'Ejer',
    lastName: 'Test',
    userName: 'owner',
    role: 'associationAdmin',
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
  const searchRequest = await fetch(`${baseUrl}/props/${propId.toHexString()}/loans`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${searchToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ startDate: dayOffset(90), endDate: dayOffset(92) }),
  })
  assert.equal(searchRequest.status, 403)
  for (const path of [`/props/${propId}`, '/associations/overview']) {
    const response = await fetch(`${baseUrl}${path}`, { headers: { Authorization: `Bearer ${searchToken}` } })
    assert.equal(response.status, 200)
  }
  for (const path of ['/associations/current', '/associations/current/props', `/associations/current/props/${propId}/images/${new ObjectId()}`]) {
    const response = await fetch(`${baseUrl}${path}`, { headers: { Authorization: `Bearer ${searchToken}` } })
    assert.equal(response.status, 403)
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
    body: JSON.stringify({ startDate, endDate, requestedByUserId: new ObjectId().toHexString() }),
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
  const savedLoan = await getDatabase().collection<LoanDocument>('loan')
    .findOne({ _id: new ObjectId(body.loan.id) })
  assert.equal(savedLoan?.borrowerMessage, undefined)
  assert.equal(savedLoan?.requestedByUserId?.toHexString(), borrowerUserId.toHexString())

  const managerToken = await createAccessToken({
    userId: managerUserId.toHexString(), firstName: 'Manager', lastName: 'Test',
    userName: 'manager', role: 'propManager', associationId: borrowerAssociationId.toHexString(),
  })
  const managerResponse = await fetch(`${baseUrl}/props/${propId.toHexString()}/loans`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${managerToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ startDate: dayOffset(93), endDate: dayOffset(94) }),
  })
  assert.equal(managerResponse.status, 201)
  const managerLoan = await managerResponse.json() as { loan: { id: string } }
  const storedManagerLoan = await getDatabase().collection<LoanDocument>('loan').findOne({ _id: new ObjectId(managerLoan.loan.id) })
  assert.equal(storedManagerLoan?.requestedByUserId?.toHexString(), managerUserId.toHexString())
})

test('loan requests store an optional message and make it available to both associations', async () => {
  const headers = {
    Authorization: `Bearer ${borrowerToken}`,
    'Content-Type': 'application/json',
  }
  const url = `${baseUrl}/props/${propId.toHexString()}/loans`
  const period = { startDate: dayOffset(100), endDate: dayOffset(102) }
  for (const borrowerMessage of [null, 123, 'a'.repeat(2001)]) {
    const response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ ...period, borrowerMessage }),
    })
    assert.equal(response.status, 400)
  }

  const response = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({ ...period, borrowerMessage: '  Hej!\nTil vores forestilling.  ' }),
  })
  assert.equal(response.status, 201)
  const body = await response.json() as { loan: { id: string } }
  const savedLoan = await getDatabase().collection<LoanDocument>('loan')
    .findOne({ _id: new ObjectId(body.loan.id) })
  assert.equal(savedLoan?.borrowerMessage, 'Hej!\nTil vores forestilling.')

  for (const token of [ownerToken, borrowerToken]) {
    const detail = await fetch(`${baseUrl}/associations/current/loans/${body.loan.id}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    assert.equal(detail.status, 200)
    const detailBody = await detail.json() as { loan: { borrowerMessage: string | null } }
    assert.equal(detailBody.loan.borrowerMessage, 'Hej!\nTil vores forestilling.')
  }

  for (const [index, borrowerMessage] of ['', '   ', 'a'.repeat(2000)].entries()) {
    const result = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ startDate: dayOffset(110 + index * 3), endDate: dayOffset(111 + index * 3), borrowerMessage }),
    })
    assert.equal(result.status, 201)
    const resultBody = await result.json() as { loan: { id: string } }
    const loan = await getDatabase().collection<LoanDocument>('loan')
      .findOne({ _id: new ObjectId(resultBody.loan.id) })
    assert.equal(loan?.borrowerMessage, borrowerMessage.trim() || undefined)
  }
})

test('pending requests block inclusive overlaps only for the same borrower and are private', async () => {
  const borrower = borrowerAssociationId.toHexString()
  const prop = propId.toHexString()
  const pending = { startDate: dayOffset(200), endDate: dayOffset(202) }
  const created = await requestPropLoan(borrower, prop, pending)

  const detail = await fetch(`${baseUrl}/props/${prop}`, {
    headers: { Authorization: `Bearer ${borrowerToken}` },
  })
  assert.equal(detail.headers.get('cache-control'), 'private, no-store')
  const body = await detail.json() as { prop: { pendingLoanPeriods: { startDate: string; endDate: string }[] } }
  assert.ok(body.prop.pendingLoanPeriods.some((period) => (
    period.startDate === pending.startDate && period.endDate === pending.endDate
  )))
  const ownerDetail = await fetch(`${baseUrl}/props/${prop}`, {
    headers: { Authorization: `Bearer ${ownerToken}` },
  })
  const ownerBody = await ownerDetail.json() as { prop: { pendingLoanPeriods: unknown[] } }
  assert.deepEqual(ownerBody.prop.pendingLoanPeriods, [])

  for (const period of [
    pending,
    { startDate: dayOffset(198), endDate: dayOffset(200) },
    { startDate: dayOffset(202), endDate: dayOffset(204) },
    { startDate: dayOffset(199), endDate: dayOffset(203) },
  ]) {
    await assert.rejects(requestPropLoan(borrower, prop, period), LoanRequestConflictError)
  }
  const response = await fetch(`${baseUrl}/props/${prop}/loans`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${borrowerToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(pending),
  })
  assert.equal(response.status, 409)
  assert.match((await response.json() as { error: string }).error, /ventende låneanmodning/)

  await requestPropLoan(borrower, prop, { startDate: dayOffset(203), endDate: dayOffset(204) })
  const otherAssociation = new ObjectId()
  await getDatabase().collection<AssociationDocument>('associations').insertOne({
    _id: otherAssociation, name: 'Andre', createdAt: new Date(), updatedAt: new Date(),
  })
  await requestPropLoan(otherAssociation.toHexString(), prop, pending)
  const otherUserId = new ObjectId()
  await getDatabase().collection('users').insertOne({
    _id: otherUserId, firstName: 'Anden', lastName: 'Låner', userName: 'other',
    email: 'other@example.test', passwordHash: 'test', role: 'searchUser',
    associationId: otherAssociation, createdAt: new Date(), updatedAt: new Date(),
  })
  const otherToken = await createAccessToken({
    userId: otherUserId.toHexString(),
    firstName: 'Anden',
    lastName: 'Låner',
    userName: 'other',
    role: 'searchUser',
    associationId: otherAssociation.toHexString(),
  })
  const otherDetail = await fetch(`${baseUrl}/props/${prop}`, {
    headers: { Authorization: `Bearer ${otherToken}` },
  })
  const otherBody = await otherDetail.json() as { prop: { pendingLoanPeriods: unknown[] } }
  assert.deepEqual(otherBody.prop.pendingLoanPeriods, [pending])
  await getDatabase().collection<LoanDocument>('loan').updateOne(
    { _id: new ObjectId(created.id) }, { $set: { status: 'Annulleret' } },
  )
  const replacement = await requestPropLoan(borrower, prop, pending)
  await getDatabase().collection<LoanDocument>('loan').updateOne(
    { _id: new ObjectId(replacement.id) }, { $set: { status: 'Afvist' } },
  )
  await requestPropLoan(borrower, prop, pending)
})

test('one association can request different props for the same period', async () => {
  const original = await getDatabase().collection<PropDocument>('prop').findOne({ _id: propId })
  assert.ok(original)
  const secondPropId = new ObjectId()
  await getDatabase().collection<PropDocument>('prop').insertOne({
    ...original, _id: secondPropId, name: 'En anden stol',
  })
  const period = { startDate: dayOffset(250), endDate: dayOffset(252) }
  const firstUrl = `${baseUrl}/props/${propId.toHexString()}`
  const secondUrl = `${baseUrl}/props/${secondPropId.toHexString()}`
  const headers = { Authorization: `Bearer ${borrowerToken}`, 'Content-Type': 'application/json' }

  const firstRequest = await fetch(`${firstUrl}/loans`, { method: 'POST', headers, body: JSON.stringify(period) })
  assert.equal(firstRequest.status, 201)
  const before = await fetch(secondUrl, { headers })
  assert.equal(before.status, 200)
  const beforeBody = await before.json() as { prop: { pendingLoanPeriods: unknown[] } }
  assert.deepEqual(beforeBody.prop.pendingLoanPeriods, [])

  const secondRequest = await fetch(`${secondUrl}/loans`, { method: 'POST', headers, body: JSON.stringify(period) })
  assert.equal(secondRequest.status, 201)
  const after = await fetch(secondUrl, { headers })
  const afterBody = await after.json() as { prop: { pendingLoanPeriods: unknown[] } }
  assert.deepEqual(afterBody.prop.pendingLoanPeriods, [period])
  const duplicate = await fetch(`${secondUrl}/loans`, { method: 'POST', headers, body: JSON.stringify(period) })
  assert.equal(duplicate.status, 409)
})

test('concurrent overlapping requests from the same association create only one loan', async () => {
  const input = { startDate: dayOffset(300), endDate: dayOffset(301) }
  const outcomes = await Promise.allSettled([
    requestPropLoan(borrowerAssociationId.toHexString(), propId.toHexString(), input),
    requestPropLoan(borrowerAssociationId.toHexString(), propId.toHexString(), input),
  ])
  assert.equal(outcomes.filter((result) => result.status === 'fulfilled').length, 1)
  const rejected = outcomes.find((result) => result.status === 'rejected')
  assert.ok(rejected && rejected.status === 'rejected' && rejected.reason instanceof LoanRequestConflictError)
  assert.equal(await getDatabase().collection<LoanDocument>('loan').countDocuments({
    propId,
    borrowerAssociationId,
    startDate: new Date(`${input.startDate}T00:00:00.000Z`),
    status: 'Afventer svar',
  }), 1)
})

test('public periods use the Danish calendar day after midnight', async (t) => {
  const previous = new ObjectId()
  const current = new ObjectId()
  await getDatabase().collection<ReservationDocument>('reservation').insertMany([
    {
      _id: previous, associationId: ownerAssociationId, propId,
      startDate: new Date('2026-12-01T00:00:00Z'), endDate: new Date('2026-12-01T00:00:00Z'),
      createdByUserId: new ObjectId().toHexString(), createdAt: new Date(),
    },
    {
      _id: current, associationId: ownerAssociationId, propId,
      startDate: new Date('2026-12-02T00:00:00Z'), endDate: new Date('2026-12-02T00:00:00Z'),
      createdByUserId: new ObjectId().toHexString(), createdAt: new Date(),
    },
  ])
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-01T23:00:00Z') })
  const detail = await getPublicPropDetail(propId.toHexString(), borrowerAssociationId.toHexString())
  assert.equal(detail.occupiedPeriods.some((period) => period.id === previous.toHexString()), false)
  assert.equal(detail.occupiedPeriods.some((period) => period.id === current.toHexString()), true)
})

test('deactivated owner associations hide public props and reject new loan requests', async () => {
  await getDatabase().collection('associations').updateOne(
    { _id: ownerAssociationId },
    { $set: { disabledAt: new Date() } },
  )
  try {
    const detail = await fetch(`${baseUrl}/props/${propId.toHexString()}`, {
      headers: { Authorization: `Bearer ${searchToken}` },
    })
    assert.equal(detail.status, 404)

    const loan = await fetch(`${baseUrl}/props/${propId.toHexString()}/loans`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${borrowerToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ startDate: dayOffset(400), endDate: dayOffset(401) }),
    })
    assert.equal(loan.status, 404)
  } finally {
    await getDatabase().collection('associations').updateOne(
      { _id: ownerAssociationId },
      { $unset: { disabledAt: '' } },
    )
  }
})
