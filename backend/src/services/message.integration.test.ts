import assert from 'node:assert/strict'
import { once } from 'node:events'
import type { Server } from 'node:http'
import test, { after, before } from 'node:test'
import express from 'express'
import { MongoMemoryServer } from 'mongodb-memory-server'
import { ObjectId } from 'mongodb'
import { closeDatabase, connectToDatabase, getDatabase } from '../config/database.ts'
import router from '../routes/association.routes.ts'
import { createAccessToken } from './access-token.service.ts'

const original = new Map(['MONGODB_URI', 'MONGODB_DB_NAME', 'AUTH_TOKEN_SECRET'].map((key) => [key, process.env[key]]))
let mongo: MongoMemoryServer
let server: Server
let base: string
const a = new ObjectId(), b = new ObjectId(), c = new ObjectId(), search = new ObjectId()
const association = new ObjectId(), other = new ObjectId()
let tokens: Record<string, string>

before(async () => {
  mongo = await MongoMemoryServer.create()
  process.env.MONGODB_URI = mongo.getUri()
  process.env.MONGODB_DB_NAME = 'message_test'
  process.env.AUTH_TOKEN_SECRET = 'message-test-secret-with-at-least-32-bytes'
  await connectToDatabase()
  const now = new Date()
  await getDatabase().collection('associations').insertMany([
    { _id: association, name: 'Første', createdAt: now, updatedAt: now },
    { _id: other, name: 'Anden', createdAt: now, updatedAt: now },
  ])
  const users = [
    { id: a, role: 'associationAdmin' as const, associationId: association },
    { id: b, role: 'propManager' as const, associationId: other },
    { id: c, role: 'propManager' as const, associationId: association },
    { id: search, role: 'searchUser' as const, associationId: association },
  ]
  await getDatabase().collection('users').insertMany(users.map(({ id, role, associationId }, index) => ({
    _id: id, role, associationId, firstName: 'Test', lastName: `${index}`, userName: `user${index}`,
    email: `test${index}@example.test`, passwordHash: 'test', emailVerifiedAt: now, createdAt: now, updatedAt: now,
  })))
  tokens = Object.fromEntries(await Promise.all(users.map(async ({ id, role, associationId }, index) => [
    id.toHexString(), await createAccessToken({ userId: id.toHexString(), firstName: 'Test', lastName: `${index}`, userName: `user${index}`, role, associationId: associationId.toHexString() }),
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

test('messages are personal, readable only by participants and only recipients mark them read', async () => {
  const request = (path: string, id: ObjectId, init: RequestInit = {}) => fetch(`${base}${path}`, {
    ...init, headers: { Authorization: `Bearer ${tokens[id.toHexString()]}`, 'Content-Type': 'application/json' },
  })
  assert.equal((await fetch(`${base}/messages?folder=inbox`)).status, 401)
  assert.equal((await request('/messages?folder=inbox', search)).status, 403)
  const recipients = await (await request('/messages/recipients', a)).json() as { recipients: Array<{ id: string }> }
  assert.deepEqual(recipients.recipients.map((item) => item.id).sort(), [b.toHexString(), c.toHexString()].sort())
  const sent = await request('/messages', a, { method: 'POST', body: JSON.stringify({ recipientId: b.toHexString(), subject: 'Hej', body: 'En besked' }) })
  assert.equal(sent.status, 201)
  const { message } = await sent.json() as { message: { id: string, readAt: string | null } }
  assert.equal(message.readAt, null)
  const unauthorized = await request(`/messages/${message.id}`, c)
  assert.equal(unauthorized.status, 404)
  assert.equal((await request(`/messages/${new ObjectId().toHexString()}`, c)).status, 404)
  assert.equal((await request(`/messages/${message.id}`, search)).status, 403)
  assert.deepEqual((await (await request('/messages?folder=inbox', c)).json() as { messages: unknown[] }).messages, [])
  assert.equal((await (await request(`/messages/${message.id}`, a)).json() as { message: { readAt: null } }).message.readAt, null)
  const read = await (await request(`/messages/${message.id}`, b)).json() as { message: { readAt: string } }
  assert.ok(read.message.readAt)
  assert.equal((await (await request(`/messages/${message.id}`, b)).json() as { message: { readAt: string } }).message.readAt, read.message.readAt)
  assert.equal((await (await request('/messages?folder=sent', a)).json() as { messages: unknown[] }).messages.length, 1)
  const reply = await request('/messages', b, { method: 'POST', body: JSON.stringify({ recipientId: a.toHexString(), subject: 'Sv: Hej', body: 'Svar', inReplyToId: message.id }) })
  assert.equal(reply.status, 201)
  assert.equal((await request('/messages', c, { method: 'POST', body: JSON.stringify({ recipientId: a.toHexString(), subject: 'Sv', body: 'Svar', inReplyToId: message.id }) })).status, 400)
  assert.equal((await request('/messages', a, { method: 'POST', body: JSON.stringify({ recipientId: search.toHexString(), subject: 'Hej', body: 'Hej' }) })).status, 400)
  assert.equal((await request('/messages', a, { method: 'POST', body: JSON.stringify({ recipientId: b.toHexString(), subject: ' ', body: 'Hej' }) })).status, 400)
  assert.equal((await request('/messages', a, { method: 'POST', body: JSON.stringify({ recipientId: a.toHexString(), subject: 'Hej', body: 'Hej' }) })).status, 400)
  assert.equal((await request('/messages', a, { method: 'POST', body: JSON.stringify({ recipientId: b.toHexString(), subject: 'Hej', body: 'x'.repeat(5001) }) })).status, 400)
  await getDatabase().collection('users').updateOne({ _id: c }, { $unset: { emailVerifiedAt: '' } })
  const updatedRecipients = await (await request('/messages/recipients', a)).json() as { recipients: Array<{ id: string }> }
  assert.deepEqual(updatedRecipients.recipients.map((item) => item.id).sort(), [b.toHexString(), c.toHexString()].sort())
  assert.equal((await request('/messages', a, { method: 'POST', body: JSON.stringify({ recipientId: c.toHexString(), subject: 'Hej', body: 'Hej' }) })).status, 201)
  assert.equal((await (await request('/messages?folder=inbox', c)).json() as { messages: unknown[] }).messages.length, 1)
  await getDatabase().collection('users').updateOne({ _id: b }, { $unset: { emailVerifiedAt: '' } })
  const crossAssociation = await request('/messages', a, { method: 'POST', body: JSON.stringify({ recipientId: b.toHexString(), subject: 'Hej igen', body: 'Hej' }) })
  assert.equal(crossAssociation.status, 201)
  const bothUnverified = await (await request('/messages/recipients', a)).json() as { recipients: Array<{ id: string }> }
  assert.deepEqual(bothUnverified.recipients.map((item) => item.id).sort(), [b.toHexString(), c.toHexString()].sort())
})
