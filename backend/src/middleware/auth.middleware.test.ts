import assert from 'node:assert/strict'
import { once } from 'node:events'
import type { Server } from 'node:http'
import express from 'express'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import { ObjectId } from 'mongodb'
import test, { after, before } from 'node:test'
import { closeDatabase, connectToDatabase, getDatabase } from '../config/database.ts'
import type { AssociationDocument } from '../models/association.model.ts'
import { PERMISSIONS, ROLES, type UserDocument } from '../models/user.model.ts'
import { createAccessToken } from '../services/access-token.service.ts'
import { login } from '../services/auth.service.ts'
import { hashPassword } from '../services/user.service.ts'
import { createInitialSuperAdmin } from '../services/super-admin.service.ts'
import { requireAuthentication, requirePermission } from './auth.middleware.ts'
import authRouter from '../routes/auth.routes.ts'

const original = new Map(['MONGODB_URI', 'MONGODB_DB_NAME', 'AUTH_TOKEN_SECRET'].map((key) => [key, process.env[key]]))
const signingSecret = 'test-secret-with-at-least-32-bytes'
const associationId = new ObjectId()
const adminId = new ObjectId()
let mongo: MongoMemoryReplSet
let server: Server
let baseUrl: string
let adminToken: string
let superAdminToken: string
let superAdminId: string
const password = 'secure-test-passphrase'

before(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1, dbName: 'auth_middleware_test' } })
  process.env.MONGODB_URI = mongo.getUri()
  process.env.MONGODB_DB_NAME = 'auth_middleware_test'
  process.env.AUTH_TOKEN_SECRET = signingSecret
  await connectToDatabase()
  const now = new Date()
  await getDatabase().collection<AssociationDocument>('associations').insertOne({
    _id: associationId, name: 'Foreningen', createdAt: now, updatedAt: now,
  })
  await getDatabase().collection<UserDocument>('users').insertOne({
    _id: adminId, firstName: 'Ada', lastName: 'Lovelace', userName: 'ada.admin',
    email: 'ada@example.dk', passwordHash: await hashPassword(password),
    role: ROLES.ASSOCIATION_ADMIN, associationId, createdAt: now, updatedAt: now,
  })
  adminToken = await createAccessToken({
    userId: adminId.toHexString(), firstName: 'Ada', lastName: 'Lovelace',
    userName: 'ada.admin', role: ROLES.ASSOCIATION_ADMIN, associationId: associationId.toHexString(),
  })
  const superAdmin = await createInitialSuperAdmin({
    firstName: 'Grace', lastName: 'Hopper', userName: 'grace.admin',
    email: 'grace@example.dk', password,
  })
  const storedSuperAdmin = await getDatabase().collection<UserDocument>('users').findOne({ userName: superAdmin.userName })
  assert.ok(storedSuperAdmin)
  superAdminId = storedSuperAdmin._id.toHexString()
  assert.equal(storedSuperAdmin.associationId, null)
  superAdminToken = await createAccessToken({
    userId: superAdminId, firstName: storedSuperAdmin.firstName,
    lastName: storedSuperAdmin.lastName, userName: storedSuperAdmin.userName,
    role: storedSuperAdmin.role, associationId: null,
  })
  const app = express()
  app.use(express.json(), authRouter)
  app.get('/manage-props', requireAuthentication, requirePermission(PERMISSIONS.MANAGE_PROPS), (_request, response) => response.json({ ok: true }))
  app.get('/messages', requireAuthentication, requirePermission(PERMISSIONS.USE_MESSAGES), (_request, response) => response.json({ ok: true }))
  app.get('/search-props', requireAuthentication, requirePermission(PERMISSIONS.SEARCH_PROPS), (_request, response) => response.json({ ok: true }))
  app.get('/platform', requireAuthentication, requirePermission(PERMISSIONS.MANAGE_PLATFORM), (_request, response) => response.json({ ok: true }))
  app.get('/identity', requireAuthentication, (request, response) => response.json(request.authenticatedUser))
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
  for (const [key, value] of original) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
})

async function get(path: string, token?: string): Promise<Response> {
  return fetch(`${baseUrl}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
}

test('isolates platform access from association permissions and private messages', async () => {
  assert.equal((await get('/platform')).status, 401)
  assert.equal((await get('/manage-props', adminToken)).status, 200)
  assert.equal((await get('/platform', adminToken)).status, 403)
  assert.equal((await get('/platform', superAdminToken)).status, 200)
  assert.equal((await get('/search-props', superAdminToken)).status, 200)
  assert.equal((await get('/manage-props', superAdminToken)).status, 403)
  assert.equal((await get('/messages', superAdminToken)).status, 403)
  const identity = await (await get('/identity', superAdminToken)).json() as { userId: string, role: string, associationId: string | null }
  assert.equal(identity.role, ROLES.SUPER_ADMIN)
  assert.equal(identity.associationId, null)
  assert.equal(identity.userId, superAdminId)
  const profileResponse = await get('/auth/me', superAdminToken)
  assert.equal(profileResponse.status, 200)
  const profile = await profileResponse.json() as { user: { role: string, associationId: string | null, associationName: string | null } }
  assert.deepEqual(profile.user, {
    userId: superAdminId,
    firstName: 'Grace',
    lastName: 'Hopper',
    userName: 'grace.admin',
    email: 'grace@example.dk',
    emailVerified: false,
    role: ROLES.SUPER_ADMIN,
    associationId: null,
    associationName: null,
  })
  const loginResponse = await fetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userName: 'grace.admin', password }),
  })
  assert.equal(loginResponse.status, 200)
  const loginBody = await loginResponse.json() as { user: { role: string, associationId: string | null } }
  assert.deepEqual(loginBody.user, {
    userId: superAdminId,
    firstName: 'Grace',
    lastName: 'Hopper',
    userName: 'grace.admin',
    role: ROLES.SUPER_ADMIN,
    associationId: null,
  })
  const loginResult = await login({ userName: 'grace.admin', password })
  assert.ok(loginResult)
  assert.equal(loginResult.user.role, ROLES.SUPER_ADMIN)
  assert.equal(loginResult.user.associationId, null)
  await assert.rejects(
    createInitialSuperAdmin({ firstName: 'Other', lastName: 'Admin', userName: 'other.admin', email: 'other@example.dk', password }),
    /allerede en superadmin/,
  )
})

test('revokes existing sessions immediately when user or association is disabled', async () => {
  const users = getDatabase().collection<UserDocument>('users')
  const associations = getDatabase().collection<AssociationDocument>('associations')
  assert.ok(await login({ userName: 'ada.admin', password }))

  await users.updateOne({ _id: adminId }, { $set: { disabledAt: new Date() } })
  assert.equal((await get('/manage-props', adminToken)).status, 401)
  assert.equal(await login({ userName: 'ada.admin', password }), null)
  await users.updateOne({ _id: adminId }, { $unset: { disabledAt: '' } })

  await associations.updateOne({ _id: associationId }, { $set: { disabledAt: new Date() } })
  assert.equal((await get('/manage-props', adminToken)).status, 401)
  assert.equal(await login({ userName: 'ada.admin', password }), null)
  await associations.updateOne({ _id: associationId }, { $unset: { disabledAt: '' } })

  await users.updateOne({ _id: adminId }, { $set: { role: ROLES.SUPER_ADMIN, associationId: null } })
  assert.equal((await get('/platform', adminToken)).status, 200)
  assert.equal((await get('/manage-props', adminToken)).status, 403)

  await users.updateOne({ _id: new ObjectId(superAdminId) }, { $set: { disabledAt: new Date() } })
  assert.equal((await get('/platform', superAdminToken)).status, 401)
  assert.equal(await login({ userName: 'grace.admin', password }), null)
})
