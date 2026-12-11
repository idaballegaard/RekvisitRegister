import assert from 'node:assert/strict'
import { once } from 'node:events'
import type { Server } from 'node:http'
import test, { after, before } from 'node:test'
import express from 'express'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import { ObjectId } from 'mongodb'
import { closeDatabase, connectToDatabase, getDatabase } from '../config/database.ts'
import router from '../routes/association.routes.ts'
import { createAccessToken } from './access-token.service.ts'

const original = new Map(['MONGODB_URI', 'MONGODB_DB_NAME', 'AUTH_TOKEN_SECRET'].map((key) => [key, process.env[key]]))
let mongo: MongoMemoryReplSet
let server: Server
let base: string
const owner = new ObjectId(), borrower = new ObjectId(), outsider = new ObjectId(), prop = new ObjectId()
const sender = new ObjectId(), recipient = new ObjectId(), colleague = new ObjectId(), search = new ObjectId()
let tokens: Record<string, string>

before(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  process.env.MONGODB_URI = mongo.getUri()
  process.env.MONGODB_DB_NAME = 'loan_rejection_test'
  process.env.AUTH_TOKEN_SECRET = 'loan-rejection-test-secret-with-at-least-32-bytes'
  await connectToDatabase()
  const db = getDatabase(), now = new Date()
  await db.collection('associations').insertMany([
    { _id: owner, name: 'Ejer', createdAt: now, updatedAt: now },
    { _id: borrower, name: 'Låner', createdAt: now, updatedAt: now },
    { _id: outsider, name: 'Andre', createdAt: now, updatedAt: now },
  ])
  await db.collection('prop').insertOne({ _id: prop, associationId: owner, name: 'Stol', availability: true })
  const people = [
    { id: sender, associationId: owner, role: 'associationAdmin' as const },
    { id: recipient, associationId: borrower, role: 'propManager' as const },
    { id: colleague, associationId: borrower, role: 'associationAdmin' as const },
    { id: search, associationId: owner, role: 'searchUser' as const },
  ]
  await db.collection('users').insertMany(people.map(({ id, associationId, role }, i) => ({
    _id: id, associationId, role, firstName: 'Test', lastName: `${i}`, userName: `user${i}`,
    email: `test${i}@example.test`, passwordHash: 'test', emailVerifiedAt: now, createdAt: now, updatedAt: now,
  })))
  tokens = Object.fromEntries(await Promise.all(people.map(async ({ id, associationId, role }, i) => [
    id.toHexString(), await createAccessToken({ userId: id.toHexString(), associationId: associationId.toHexString(), role, firstName: 'Test', lastName: `${i}`, userName: `user${i}` }),
  ])))
  const app = express()
  app.use(express.json(), router)
  server = app.listen(0)
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  base = `http://127.0.0.1:${address.port}`
})

after(async () => {
  if (server?.listening) await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  await closeDatabase()
  await mongo?.stop()
  for (const [key, value] of original) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
})

test('loan rejection is atomic, personal and handles unavailable requesters', async () => {
  const db = getDatabase()
  const request = (path: string, user: ObjectId, init: RequestInit = {}) => fetch(`${base}${path}`, {
    ...init, headers: { Authorization: `Bearer ${tokens[user.toHexString()]}`, 'Content-Type': 'application/json' },
  })
  const createLoan = async (requestedByUserId?: ObjectId) => {
    const _id = new ObjectId()
    await db.collection('loan').insertOne({
      _id, propId: prop, ownerAssociationId: owner, borrowerAssociationId: borrower,
      startDate: new Date('2099-01-01'), endDate: new Date('2099-01-02'), status: 'Afventer svar',
      ...(requestedByUserId ? { requestedByUserId } : {}),
    })
    return _id
  }
  const decide = (id: ObjectId, user = sender, extra: Record<string, unknown> = {}) =>
    request(`/associations/current/loans/${id}`, user, { method: 'PATCH', body: JSON.stringify({ status: 'Afvist', ...extra }) })

  const id = await createLoan(recipient)
  for (const user of [sender, recipient, colleague]) {
    const response = await request(`/associations/current/loans/${id}`, user)
    assert.equal(response.status, 200)
    assert.equal((await response.json() as { loan: { requesterName: string | null } }).loan.requesterName, 'Test 1')
  }
  assert.equal((await request(`/associations/current/loans/${id}`, search)).status, 403)
  assert.equal((await decide(id, search)).status, 403)
  assert.equal((await decide(id, colleague)).status, 404)
  assert.equal((await decide(id, sender, { rejectionReason: 'x'.repeat(2001) })).status, 400)
  const responses = await Promise.all([decide(id, sender, { rejectionReason: '  Optaget  ' }), decide(id, sender, { rejectionReason: '  Optaget  ' })])
  assert.deepEqual(responses.map((response) => response.status).sort(), [200, 409])
  const success = responses.find((response) => response.status === 200)!
  assert.deepEqual(await success.json(), { status: 'Afvist', notificationSent: true })
  const messages = await db.collection('messages').find({ loanId: id }).toArray()
  assert.equal(messages.length, 1)
  assert.equal(messages[0]!.body, 'Din låneanmodning er blevet afvist.\n\nForklaring:\nOptaget')
  assert.equal(messages[0]!.recipientId.toString(), recipient.toHexString())
  assert.equal(messages[0]!.readAt, null)
  const detail = await request(`/associations/current/loans/${id}`, colleague)
  assert.equal((await detail.json() as { loan: { rejectionReason: string } }).loan.rejectionReason, 'Optaget')
  const messagePath = `/messages/${messages[0]!._id}`
  assert.equal((await request(messagePath, colleague)).status, 404)
  assert.equal((await request(messagePath, sender)).status, 200)
  assert.equal((await db.collection('messages').findOne({ _id: messages[0]!._id }))!.readAt, null)
  const opened = await (await request(messagePath, recipient)).json() as { message: { readAt: string, type: string, loanId: string } }
  assert.equal(opened.message.type, 'loanRejection')
  assert.equal(opened.message.loanId, id.toHexString())
  assert.ok(opened.message.readAt)

  const withoutReason = await createLoan(recipient)
  assert.deepEqual(await (await decide(withoutReason)).json(), { status: 'Afvist', notificationSent: true })
  assert.equal((await db.collection('messages').findOne({ loanId: withoutReason }))!.body, 'Din låneanmodning er blevet afvist uden en forklaring.')
  for (const requester of [undefined, new ObjectId(), sender, search]) {
    const old = await createLoan(requester)
    assert.equal((await (await request(`/associations/current/loans/${old}`, sender)).json() as { loan: { requesterName: string | null } }).loan.requesterName, null)
    assert.deepEqual(await (await decide(old, sender, { rejectionReason: 'Desværre' })).json(), { status: 'Afvist', notificationSent: false })
    assert.equal((await db.collection('loan').findOne({ _id: old }))!.rejectionReason, 'Desværre')
    assert.equal(await db.collection('messages').countDocuments({ loanId: old }), 0)
  }
  await db.collection('users').updateOne({ _id: recipient }, { $set: { associationId: outsider } })
  const moved = await createLoan(recipient)
  assert.equal((await (await request(`/associations/current/loans/${moved}`, sender)).json() as { loan: { requesterName: string | null } }).loan.requesterName, null)
  assert.deepEqual(await (await decide(moved)).json(), { status: 'Afvist', notificationSent: false })
  await db.collection('users').updateOne({ _id: recipient }, { $set: { associationId: borrower }, $unset: { emailVerifiedAt: '' } })
  const unverified = await createLoan(recipient)
  assert.deepEqual(await (await decide(unverified)).json(), { status: 'Afvist', notificationSent: true })
  assert.equal(await db.collection('messages').countDocuments({ loanId: unverified }), 1)
  await db.collection('users').updateOne({ _id: sender }, { $unset: { emailVerifiedAt: '' } })
  const unverifiedSender = await createLoan(recipient)
  assert.deepEqual(await (await decide(unverifiedSender)).json(), { status: 'Afvist', notificationSent: true })
  await db.collection('users').updateOne({ _id: recipient }, { $set: { role: 'searchUser', emailVerifiedAt: new Date() } })
  const noAccess = await createLoan(recipient)
  assert.deepEqual(await (await decide(noAccess)).json(), { status: 'Afvist', notificationSent: false })
  await db.collection('users').updateOne({ _id: recipient }, { $set: { role: 'propManager' } })
  const invalid = await createLoan()
  await db.collection('loan').updateOne({ _id: invalid }, { $set: { requestedByUserId: 'invalid' } })
  assert.equal((await request(`/associations/current/loans/${invalid}`, sender)).status, 500)
  assert.equal((await decide(invalid)).status, 500)
  assert.equal((await db.collection('loan').findOne({ _id: invalid }))!.status, 'Afventer svar')
  const missingSender = await createLoan(recipient)
  await db.collection('users').deleteOne({ _id: sender })
  assert.equal((await decide(missingSender)).status, 500)
  assert.equal((await db.collection('loan').findOne({ _id: missingSender }))!.status, 'Afventer svar')
  assert.equal(await db.collection('messages').countDocuments({ loanId: missingSender }), 0)
})
