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
  assert.equal((await fetch(`${base}/messages/unread-count`)).status, 401)
  assert.equal((await request('/messages/unread-count', search)).status, 403)
  const count = async (user: ObjectId) => {
    const response = await request('/messages/unread-count', user)
    assert.equal(response.status, 200)
    assert.match(response.headers.get('cache-control') ?? '', /no-store/)
    return (await response.json() as { count: number }).count
  }
  assert.equal(await count(b), 0)
  const recipients = await (await request('/messages/recipients', a)).json() as { recipients: Array<{ id: string }> }
  assert.deepEqual(recipients.recipients.map((item) => item.id).sort(), [b.toHexString(), c.toHexString()].sort())
  const sent = await request('/messages', a, { method: 'POST', body: JSON.stringify({ recipientId: b.toHexString(), subject: 'Hej', body: 'En besked' }) })
  assert.equal(sent.status, 201)
  const { message } = await sent.json() as { message: { id: string, readAt: string | null } }
  assert.equal(message.readAt, null)
  assert.equal(await count(b), 1)
  assert.equal(await count(a), 0)
  assert.equal(await count(c), 0)
  const unauthorized = await request(`/messages/${message.id}`, c)
  assert.equal(unauthorized.status, 404)
  assert.equal((await request(`/messages/${new ObjectId().toHexString()}`, c)).status, 404)
  assert.equal((await request(`/messages/${message.id}`, search)).status, 403)
  assert.deepEqual((await (await request('/messages?folder=inbox', c)).json() as { messages: unknown[] }).messages, [])
  assert.equal((await (await request(`/messages/${message.id}`, a)).json() as { message: { readAt: null } }).message.readAt, null)
  assert.equal(await count(b), 1)
  const secondResponse = await request('/messages', a, { method: 'POST', body: JSON.stringify({ recipientId: b.toHexString(), subject: 'En til', body: 'Hej igen' }) })
  const second = await secondResponse.json() as { message: { id: string } }
  assert.equal(await count(b), 2)
  const read = await (await request(`/messages/${message.id}`, b)).json() as { message: { readAt: string } }
  assert.ok(read.message.readAt)
  assert.equal(await count(b), 1)
  await request(`/messages/${second.message.id}`, b)
  assert.equal(await count(b), 0)
  assert.equal((await (await request(`/messages/${message.id}`, b)).json() as { message: { readAt: string } }).message.readAt, read.message.readAt)
  assert.equal((await (await request('/messages?folder=sent', a)).json() as { messages: unknown[] }).messages.length, 2)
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
  assert.equal(await count(c), 1)
  assert.equal((await (await request('/messages?folder=inbox', c)).json() as { messages: unknown[] }).messages.length, 1)
  await getDatabase().collection('users').updateOne({ _id: b }, { $unset: { emailVerifiedAt: '' } })
  const crossAssociation = await request('/messages', a, { method: 'POST', body: JSON.stringify({ recipientId: b.toHexString(), subject: 'Hej igen', body: 'Hej' }) })
  assert.equal(crossAssociation.status, 201)
  const bothUnverified = await (await request('/messages/recipients', a)).json() as { recipients: Array<{ id: string }> }
  assert.deepEqual(bothUnverified.recipients.map((item) => item.id).sort(), [b.toHexString(), c.toHexString()].sort())
})

test('conversations group linked replies, protect participants and mark only incoming messages read', async () => {
  const request = (path: string, id: ObjectId, init: RequestInit = {}) => fetch(`${base}${path}`, {
    ...init, headers: { Authorization: `Bearer ${tokens[id.toHexString()]}`, 'Content-Type': 'application/json' },
  })
  const send = async (from: ObjectId, to: ObjectId, body: string, inReplyToId?: string) => {
    const response = await request('/messages', from, { method: 'POST', body: JSON.stringify({ recipientId: to.toHexString(), subject: 'Samme emne', body, ...(inReplyToId ? { inReplyToId } : {}) }) })
    assert.equal(response.status, 201)
    return (await response.json() as { message: { id: string } }).message.id
  }
  const initial = await send(a, b, 'Første')
  const reply = await send(b, a, 'Svar', initial)
  const next = await send(a, b, 'Svar igen', reply)
  const branch = await send(a, b, 'Et andet svar', reply)
  const unrelated = await send(a, b, 'Samme emne, anden samtale')
  assert.equal((await request(`/messages/conversations/${initial}`, c)).status, 404)
  assert.equal((await request('/messages/conversations?folder=inbox', search)).status, 403)
  const inbox = await (await request('/messages/conversations?folder=inbox', b)).json() as { conversations: Array<{ id: string, unreadCount: number, latest: { id: string, body: string } }> }
  const thread = inbox.conversations.find((item) => item.id === initial)
  assert.equal(thread?.unreadCount, 3)
  assert.equal(thread?.latest.id, branch)
  assert.equal(thread?.latest.body, 'Et andet svar')
  assert.ok(inbox.conversations.some((item) => item.id === unrelated))
  const response = await request(`/messages/conversations/${reply}`, b)
  assert.equal(response.status, 200)
  const conversation = await response.json() as { messages: Array<{ id: string, readAt: string | null }> }
  assert.deepEqual(conversation.messages.map((item) => item.id), [initial, reply, next, branch])
  assert.ok(conversation.messages[0]?.readAt)
  assert.equal(conversation.messages[1]?.readAt, null)
  assert.ok(conversation.messages[2]?.readAt)
  assert.ok(conversation.messages[3]?.readAt)
  const after = await (await request('/messages/conversations?folder=inbox', b)).json() as { conversations: Array<{ id: string, unreadCount: number }> }
  assert.equal(after.conversations.find((item) => item.id === initial)?.unreadCount, 0)
  const sent = await (await request('/messages/conversations?folder=sent', b)).json() as { conversations: Array<{ id: string, latest: { id: string, body: string } }> }
  assert.equal(sent.conversations.find((item) => item.id === initial)?.latest.id, reply)
  assert.equal(sent.conversations.find((item) => item.id === initial)?.latest.body, 'Svar')
})

test('search finds authorized conversations across folders and history without marking messages read', async () => {
  const request = (path: string, id: ObjectId, init: RequestInit = {}) => fetch(`${base}${path}`, {
    ...init, headers: { Authorization: ['Bearer', tokens[id.toHexString()]].join(' '), 'Content-Type': 'application/json' },
  })
  const send = async (from: ObjectId, to: ObjectId, subject: string, body: string, inReplyToId?: string) => {
    const response = await request('/messages', from, { method: 'POST', body: JSON.stringify({ recipientId: to.toHexString(), subject, body, ...(inReplyToId ? { inReplyToId } : {}) }) })
    assert.equal(response.status, 201)
    return (await response.json() as { message: { id: string } }).message.id
  }
  const initial = await send(a, b, 'Unikt søgeemne', 'Ældre tekst til søgning')
  const reply = await send(b, a, 'Svar', 'Seneste tekst', initial)
  const sentOnly = await send(a, b, 'Kun sendt søgetest', 'Separat indhold')
  const searchFor = async (user: ObjectId, query: unknown) => request('/messages/conversations/search', user, {
    method: 'POST', body: JSON.stringify({ query }),
  })
  const results = async (user: ObjectId, query: string) => {
    const response = await searchFor(user, query)
    assert.equal(response.status, 200)
    assert.match(response.headers.get('cache-control') ?? '', /no-store/)
    return (await response.json() as { conversations: Array<{ id: string, latest: { id: string }, unreadCount: number }> }).conversations
  }
  const byBody = await results(a, '  ÆLDRE TEKST  ')
  assert.deepEqual(byBody.map((item) => item.id), [initial])
  assert.equal(byBody[0]?.latest.id, reply)
  assert.equal(byBody[0]?.unreadCount, 1)
  assert.deepEqual((await results(b, 'unikt søgeemne')).map((item) => item.id), [initial])
  assert.deepEqual((await results(a, 'kun sendt søgetest')).map((item) => item.id), [sentOnly])
  assert.ok((await results(b, 'test 0')).some((item) => item.id === initial))
  assert.deepEqual(await results(c, 'ældre tekst til søgning'), [])
  assert.equal((await searchFor(search, 'ældre tekst')).status, 403)
  assert.equal((await fetch(`${base}/messages/conversations/search`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: 'tekst' }) })).status, 401)
  for (const invalid of ['', ' ', 42, 'x'.repeat(5001)]) assert.equal((await searchFor(a, invalid)).status, 400)
  assert.equal((await request('/messages/conversations?folder=all', a)).status, 400)
  const stored = await getDatabase().collection('messages').findOne({ _id: new ObjectId(reply) })
  assert.equal(stored?.readAt, null)
})
