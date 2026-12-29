import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import express from 'express'
import { MongoMemoryServer } from 'mongodb-memory-server'
import { ObjectId } from 'mongodb'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Server } from 'node:http'
import test, { after, before } from 'node:test'
import { closeDatabase, connectToDatabase, getDatabase } from '../config/database.ts'
import type { AssociationDocument } from '../models/association.model.ts'
import type { LoanDocument } from '../models/loan.model.ts'
import type { PropDocument } from '../models/prop.model.ts'
import type { ReservationDocument } from '../models/reservation.model.ts'
import associationRouter from '../routes/association.routes.ts'
import { createProp as saveProp, updatePropByIdForAssociation } from '../repositories/prop.repository.ts'
import { createAccessToken } from './access-token.service.ts'

const originalEnvironment = new Map(
  ['MONGODB_URI', 'MONGODB_DB_NAME', 'AUTH_TOKEN_SECRET', 'PROP_IMAGE_DIR']
    .map((key) => [key, process.env[key]]),
)
const searchTestSecret = 'public-search-test-secret-has-at-least-32-bytes'

let mongoServer: MongoMemoryServer | undefined
let httpServer: Server | undefined
let baseUrl: string
let accessToken: string
let searchUserId: ObjectId
let associationId: ObjectId
let otherAssociationId: ObjectId
let imageDirectory: string
let availableImageId: string
let disabledImageId: string
let orphanImageId: string
let propIds: {
  available: ObjectId
  reserved: ObjectId
  loaned: ObjectId
  disabled: ObjectId
  otherAssociation: ObjectId
  orphan: ObjectId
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
  imageDirectory = await mkdtemp(join(tmpdir(), 'public-prop-search-'))
  process.env.PROP_IMAGE_DIR = imageDirectory
  await connectToDatabase()

  associationId = new ObjectId()
  otherAssociationId = new ObjectId()
  propIds = {
    available: new ObjectId(),
    reserved: new ObjectId(),
    loaned: new ObjectId(),
    disabled: new ObjectId(),
    otherAssociation: new ObjectId(),
    orphan: new ObjectId(),
  }
  availableImageId = new ObjectId().toHexString()
  disabledImageId = new ObjectId().toHexString()
  orphanImageId = new ObjectId().toHexString()

  const associations: AssociationDocument[] = [
    { name: 'Esbjerg Theatre', createdAt: new Date(), updatedAt: new Date() },
    { name: 'Other Theatre', createdAt: new Date(), updatedAt: new Date() },
  ]
  await getDatabase().collection<AssociationDocument>('associations').insertMany([
    { _id: associationId, ...associations[0] },
    { _id: otherAssociationId, ...associations[1] },
  ])
  await getDatabase().collection('prop').insertMany([
    createProp(propIds.available, associationId, {
      imageIds: [availableImageId],
      tags: ['lamp', 'oak-grain'],
    }),
    createProp(propIds.reserved, associationId, { name: 'Reserved lamp' }),
    createProp(propIds.loaned, associationId, { name: 'Loaned lamp' }),
    createProp(propIds.disabled, associationId, {
      name: 'Unavailable lamp',
      availability: false,
      imageIds: [disabledImageId],
    }),
    createProp(propIds.otherAssociation, otherAssociationId),
    createProp(propIds.orphan, new ObjectId(), { imageIds: [orphanImageId] }),
  ])
  await Promise.all([
    writeFile(join(imageDirectory, `${availableImageId}.webp`), Buffer.from('available image')),
    writeFile(join(imageDirectory, `${disabledImageId}.webp`), Buffer.from('disabled image')),
    writeFile(join(imageDirectory, `${orphanImageId}.webp`), Buffer.from('orphan image')),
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
  searchUserId = new ObjectId()
  await getDatabase().collection('users').insertOne({
    _id: searchUserId, firstName: 'Search', lastName: 'Tester', userName: 'search.tester',
    email: 'search@example.test', passwordHash: 'test', role: 'searchUser', associationId,
    createdAt: new Date(), updatedAt: new Date(),
  })
  accessToken = await createAccessToken({
    userId: searchUserId.toHexString(),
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
  await rm(imageDirectory, { recursive: true, force: true })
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
    imageIds: [availableImageId],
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

test('public search matches whole tags case-insensitively while retaining partial name and description matches', async () => {
  const [tablewareId, tagId, nameId, descriptionId, specialTagId, newlineTagId] = [
    new ObjectId(), new ObjectId(), new ObjectId(), new ObjectId(), new ObjectId(), new ObjectId(),
  ]
  assert.ok(tablewareId && tagId && nameId && descriptionId && specialTagId && newlineTagId)
  const ids = [tablewareId, tagId, nameId, descriptionId, specialTagId, newlineTagId]
  try {
    await getDatabase().collection('prop').insertMany([
      createProp(tablewareId, associationId, { name: 'Kop', description: 'En kop', tags: ['borddækning'] }),
      createProp(tagId, associationId, { name: 'Plade', description: 'En plade', tags: ['Bord', 'scene'] }),
      createProp(nameId, associationId, { name: 'Spisebord', description: 'Et møbel', tags: [] }),
      createProp(descriptionId, associationId, { name: 'Dug', description: 'En dug til bordet', tags: [] }),
      createProp(specialTagId, associationId, { name: 'Vase', description: 'En vase', tags: ['scene.*'] }),
      createProp(newlineTagId, associationId, { name: 'Ske', description: 'En ske', tags: ['bord\n'] }),
    ])

    const tagSearchCases: Array<[string, ObjectId[]]> = [
      ['bord', [tagId, nameId, descriptionId]],
      ['BORDDÆKNING', [tablewareId]],
      ['dækning', []],
      ['scene.*', [specialTagId]],
      ['scene.', []],
      ['OAK-GRAIN', [propIds.available]],
      ['OAK-GRA', []],
    ]
    for (const [query, expected] of tagSearchCases) {
      const response = await fetch(`${baseUrl}/props/search?q=${encodeURIComponent(query)}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      })
      assert.equal(response.status, 200, query)
      const body = await response.json() as { results: Array<{ id: string }> }
      assert.deepEqual(
        body.results.map(({ id }) => id).sort(),
        expected.map((id) => id.toHexString()).sort(),
        query,
      )
    }

    const filterCases: Array<[ObjectId, ObjectId[]]> = [
      [associationId, [propIds.available]],
      [otherAssociationId, []],
    ]
    for (const [ownerId, expected] of filterCases) {
      const params = new URLSearchParams({
        q: 'OAK-GRAIN',
        associationId: ownerId.toHexString(),
        fromDate: '2027-01-12',
        toDate: '2027-01-12',
      })
      const response = await fetch(`${baseUrl}/props/search?${params}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      })
      assert.equal(response.status, 200)
      const body = await response.json() as { results: Array<{ id: string }> }
      assert.deepEqual(body.results.map(({ id }) => id), expected.map((id) => id.toHexString()))
    }
  } finally {
    await getDatabase().collection('prop').deleteMany({ _id: { $in: ids } })
  }
})

test('public search requires authentication', async () => {
  const response = await fetch(`${baseUrl}/props/search?q=lamp`)

  assert.equal(response.status, 401)
  assert.deepEqual(await response.json(), { error: 'Login er påkrævet' })
})

test('recent props are limited, ordered by creation time and exclude unavailable or orphaned props', async () => {
  const ids = Array.from({ length: 10 }, () => new ObjectId())
  const legacyId = ObjectId.createFromTime(Math.floor(new Date('2030-01-05T00:00:00Z').getTime() / 1000))
  const unavailableId = new ObjectId()
  const orphanId = new ObjectId()
  const allIds = [...ids, legacyId, unavailableId, orphanId]
  try {
    await getDatabase().collection('prop').insertMany([
      ...ids.map((id, index) => createProp(id, associationId, { createdAt: new Date(`2030-01-${String(index + 1).padStart(2, '0')}T12:00:00Z`) })),
      createProp(legacyId, associationId),
      createProp(unavailableId, associationId, { availability: false, createdAt: new Date('2100-01-01') }),
      createProp(orphanId, new ObjectId(), { createdAt: new Date('2100-01-01') }),
    ])
    const response = await fetch(`${baseUrl}/props/recent`, { headers: { Authorization: 'Bearer ' + accessToken } })
    assert.equal(response.status, 200)
    const body = await response.json() as { results: Array<Record<string, unknown>> }
    assert.deepEqual(body.results.map((prop) => prop.id), [ids[9], ids[8], ids[7], ids[6], ids[5], ids[4], legacyId, ids[3]].map((id) => id!.toHexString()))
    assert.deepEqual(Object.keys(body.results[0]!).sort(), ['association', 'description', 'id', 'imageIds', 'name'])
    assert.equal((await fetch(`${baseUrl}/props/recent`)).status, 401)
  } finally {
    await getDatabase().collection('prop').deleteMany({ _id: { $in: allIds } })
  }
})

test('new props record creation time and retain it on update', async () => {
  const { _id, ...input } = createProp(new ObjectId(), associationId)
  const before = Date.now()
  const saved = await saveProp(input)
  try {
    assert.ok(saved.createdAt instanceof Date)
    assert.ok(saved.createdAt.getTime() >= before && saved.createdAt.getTime() <= Date.now())
    await updatePropByIdForAssociation(saved._id, associationId, { ...input, name: 'Updated' })
    const updated = await getDatabase().collection<PropDocument>('prop').findOne({ _id: saved._id })
    assert.equal(updated?.createdAt?.getTime(), saved.createdAt.getTime())
  } finally {
    await getDatabase().collection('prop').deleteOne({ _id: saved._id })
  }
})

test('search users can fetch images only for available props that own them', async () => {
  const imageResponse = await fetch(
    `${baseUrl}/props/${propIds.available.toHexString()}/images/${availableImageId}`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  )
  assert.equal(imageResponse.status, 200)
  assert.equal(imageResponse.headers.get('content-type'), 'image/webp')
  assert.equal(imageResponse.headers.get('cache-control'), 'private, no-store')
  assert.deepEqual(Buffer.from(await imageResponse.arrayBuffer()), Buffer.from('available image'))

  const unrelatedPropResponse = await fetch(
    `${baseUrl}/props/${propIds.otherAssociation.toHexString()}/images/${availableImageId}`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  )
  assert.equal(unrelatedPropResponse.status, 404)

  const unavailablePropResponse = await fetch(
    `${baseUrl}/props/${propIds.disabled.toHexString()}/images/${disabledImageId}`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  )
  assert.equal(unavailablePropResponse.status, 404)

  const orphanPropResponse = await fetch(
    `${baseUrl}/props/${propIds.orphan.toHexString()}/images/${orphanImageId}`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  )
  assert.equal(orphanPropResponse.status, 404)

  const unauthenticatedResponse = await fetch(
    `${baseUrl}/props/${propIds.available.toHexString()}/images/${availableImageId}`,
  )
  assert.equal(unauthenticatedResponse.status, 401)
})

test('loan images are available only to authorized loan parties even for unavailable props', async () => {
  const loanId = new ObjectId()
  await getDatabase().collection<LoanDocument>('loan').insertOne({
    _id: loanId,
    propId: propIds.disabled,
    ownerAssociationId: associationId,
    borrowerAssociationId: otherAssociationId,
    startDate: new Date('2027-01-12T00:00:00.000Z'),
    endDate: new Date('2027-01-15T00:00:00.000Z'),
    status: 'Godkendt',
  })
  const outsiderAssociationId = new ObjectId()
  await getDatabase().collection('associations').insertOne({ _id: outsiderAssociationId, name: 'Outsider' })
  const userIds = [new ObjectId(), new ObjectId(), new ObjectId()]
  const associationIds = [associationId, otherAssociationId, outsiderAssociationId]
  await getDatabase().collection('users').insertMany(userIds.map((userId, index) => ({
    _id: userId, firstName: 'Test', lastName: 'User', userName: `loan.image.${index}`,
    email: `loan.image.${index}@example.test`, passwordHash: 'test', role: 'associationAdmin',
    associationId: associationIds[index], createdAt: new Date(), updatedAt: new Date(),
  })))
  const tokenFor = (index: number) => createAccessToken({
    userId: userIds[index]!.toHexString(), firstName: 'Test', lastName: 'User', userName: `loan.image.${index}`,
    role: 'associationAdmin', associationId: associationIds[index]!.toHexString(),
  })
  const [owner, borrower, outsider] = await Promise.all([
    tokenFor(0), tokenFor(1), tokenFor(2),
  ])
  const path = `${baseUrl}/associations/current/loans/${loanId}/images/${disabledImageId}`
  try {
    for (const token of [owner, borrower]) {
      const headers = { Authorization: 'Bearer ' + token }
      const response = await fetch(path, { headers })
      assert.equal(response.status, 200)
      assert.equal(response.headers.get('cache-control'), 'private, no-store')
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), Buffer.from('disabled image'))
      const list = await fetch(`${baseUrl}/associations/current/loans`, { headers })
      const body = await list.json() as { loans: Array<{ id: string, imageId?: string, propId?: string }> }
      assert.equal(body.loans.find((loan) => loan.id === loanId.toHexString())?.imageId, disabledImageId)
      assert.equal(body.loans.find((loan) => loan.id === loanId.toHexString())?.propId,
        token === owner ? propIds.disabled.toHexString() : undefined)
      const detail = await fetch(`${baseUrl}/associations/current/loans/${loanId}`, { headers })
      const detailBody = await detail.json() as { loan: { imageId?: string, propId?: string } }
      assert.equal(detailBody.loan.imageId, disabledImageId)
      assert.equal(detailBody.loan.propId, token === owner ? propIds.disabled.toHexString() : undefined)
    }
    await getDatabase().collection('prop').updateOne({ _id: propIds.disabled }, { $set: { availability: true } })
    const availableDetail = await fetch(`${baseUrl}/associations/current/loans/${loanId}`, { headers: { Authorization: 'Bearer ' + borrower } })
    assert.equal((await availableDetail.json() as { loan: { propId?: string } }).loan.propId, propIds.disabled.toHexString())
    const availableList = await fetch(`${baseUrl}/associations/current/loans`, { headers: { Authorization: 'Bearer ' + borrower } })
    assert.equal((await availableList.json() as { loans: Array<{ id: string, propId?: string }> }).loans.find((loan) => loan.id === loanId.toHexString())?.propId, propIds.disabled.toHexString())
    assert.equal((await fetch(path)).status, 401)
    assert.equal((await fetch(path, { headers: { Authorization: 'Bearer ' + accessToken } })).status, 403)
    assert.equal((await fetch(path, { headers: { Authorization: 'Bearer ' + outsider } })).status, 404)
    assert.equal((await fetch(`${baseUrl}/associations/current/loans/${loanId}/images/${availableImageId}`, {
      headers: { Authorization: 'Bearer ' + owner },
    })).status, 404)
    await getDatabase().collection('prop').updateOne({ _id: propIds.disabled }, { $set: { imageIds: ['invalid'] } })
    const invalidList = await fetch(`${baseUrl}/associations/current/loans`, { headers: { Authorization: 'Bearer ' + owner } })
    assert.equal(invalidList.status, 500)
    assert.match((await invalidList.json() as { error: string }).error, /ugyldige billedoplysninger/)
    await getDatabase().collection('loan').updateOne({ _id: loanId }, {
      $set: { propId: new ObjectId(), deletedPropName: 'Slettet rekvisit', status: 'Afleveret' },
    })
    const deleted = await fetch(`${baseUrl}/associations/current/loans/${loanId}`, { headers: { Authorization: 'Bearer ' + owner } })
    const deletedBody = await deleted.json() as { loan: { propName: string, imageId?: string, propId?: string } }
    assert.equal(deleted.status, 200)
    assert.equal(deletedBody.loan.propName, 'Slettet rekvisit')
    assert.equal(deletedBody.loan.imageId, undefined)
    assert.equal(deletedBody.loan.propId, undefined)
    assert.equal((await fetch(path, { headers: { Authorization: 'Bearer ' + owner } })).status, 404)
  } finally {
    await getDatabase().collection('prop').updateOne({ _id: propIds.disabled }, { $set: { imageIds: [disabledImageId], availability: false } })
    await getDatabase().collection('loan').deleteOne({ _id: loanId })
  }
})

test('public search hides props owned by deactivated associations', async () => {
  const unrelatedUserId = new ObjectId()
  await getDatabase().collection('users').insertOne({
    _id: unrelatedUserId,
    firstName: 'Other',
    lastName: 'Search',
    userName: 'other.search',
    email: 'other.search@example.test',
    passwordHash: 'test',
    role: 'searchUser',
    associationId: otherAssociationId,
    createdAt: new Date(),
    updatedAt: new Date(),
  })
  const unrelatedToken = await createAccessToken({
    userId: unrelatedUserId.toHexString(),
    firstName: 'Other',
    lastName: 'Search',
    userName: 'other.search',
    role: 'searchUser',
    associationId: otherAssociationId.toHexString(),
  })
  await getDatabase().collection('associations').updateOne(
    { _id: associationId },
    { $set: { disabledAt: new Date() } },
  )
  try {
    const response = await fetch(`${baseUrl}/props/search?q=Antique`, {
      headers: { Authorization: `Bearer ${unrelatedToken}` },
    })
    assert.equal(response.status, 200)
    const body = await response.json() as { results: Array<{ id: string }> }
    assert.equal(body.results.some(({ id }) => id === propIds.available.toHexString()), false)
    assert.equal(body.results.some(({ id }) => id === propIds.otherAssociation.toHexString()), true)
  } finally {
    await getDatabase().collection('associations').updateOne(
      { _id: associationId },
      { $unset: { disabledAt: '' } },
    )
    await getDatabase().collection('users').deleteOne({ _id: unrelatedUserId })
  }
})
