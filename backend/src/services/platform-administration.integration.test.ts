import assert from 'node:assert/strict'
import { once } from 'node:events'
import express from 'express'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import { ObjectId } from 'mongodb'
import type { Server } from 'node:http'
import test, { after, before } from 'node:test'
import { closeDatabase, connectToDatabase, getDatabase } from '../config/database.ts'
import type { AssociationDocument } from '../models/association.model.ts'
import { ROLES, type UserDocument } from '../models/user.model.ts'
import associationRouter from '../routes/association.routes.ts'
import authRouter from '../routes/auth.routes.ts'
import { createAccessToken } from './access-token.service.ts'
import {
  acceptAssociationUserInvitation,
  invitePlatformAssociationAdmin,
} from './association-user.service.ts'
import { login } from './auth.service.ts'
import { createInitialSuperAdmin } from './super-admin.service.ts'
import { hashPassword } from './user.service.ts'

const originalEnvironment = new Map([
  'MONGODB_URI',
  'MONGODB_DB_NAME',
  'AUTH_TOKEN_SECRET',
  'SMTP_HOST',
  'SMTP_PORT',
  'SMTP_USER',
  'SMTP_PASSWORD',
  'SMTP_FROM',
  'FRONTEND_BASE_URL',
].map((key) => [key, process.env[key]]))
const signingSecret = 'platform-administration-test-secret-at-least-32-bytes'
const associationId = new ObjectId()
const disabledAssociationId = new ObjectId()
const adminId = new ObjectId()
const memberId = new ObjectId()
const secondSuperAdminId = new ObjectId()
const password = 'secure-platform-test-passphrase'
let mongo: MongoMemoryReplSet
let server: Server
let baseUrl: string
let adminToken: string
let memberToken: string
let superAdminToken: string
let superAdminId: ObjectId

before(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1, dbName: 'platform_administration_test' } })
  process.env.MONGODB_URI = mongo.getUri()
  process.env.MONGODB_DB_NAME = 'platform_administration_test'
  process.env.AUTH_TOKEN_SECRET = signingSecret
  process.env.SMTP_HOST = 'smtp.example.test'
  process.env.SMTP_PORT = '587'
  process.env.SMTP_USER = 'test'
  process.env.SMTP_PASSWORD = 'test'
  process.env.SMTP_FROM = 'test@example.test'
  process.env.FRONTEND_BASE_URL = 'https://example.test'
  await connectToDatabase()

  const now = new Date()
  await getDatabase().collection<AssociationDocument>('associations').insertMany([
    {
      _id: associationId,
      name: 'Aktiv Forening',
      contactPerson: { name: 'Kontakt', email: 'kontakt@example.dk', phone: '12345678' },
      createdAt: now,
      updatedAt: now,
    },
    {
      _id: disabledAssociationId,
      name: 'Deaktiveret Forening',
      disabledAt: now,
      createdAt: now,
      updatedAt: now,
    },
  ])
  const passwordHash = await hashPassword(password)
  await getDatabase().collection<UserDocument>('users').insertMany([
    {
      _id: adminId,
      firstName: 'Anna',
      lastName: 'Admin',
      userName: 'anna.admin',
      email: 'anna@example.dk',
      passwordHash,
      emailVerifiedAt: now,
      role: ROLES.ASSOCIATION_ADMIN,
      associationId,
      createdAt: now,
      updatedAt: now,
    },
    {
      _id: memberId,
      firstName: 'Mads',
      lastName: 'Medlem',
      userName: 'mads.member',
      email: 'mads@example.dk',
      passwordHash,
      emailVerifiedAt: now,
      role: ROLES.PROP_MANAGER,
      associationId,
      createdAt: now,
      updatedAt: now,
    },
  ])
  const initialSuperAdmin = await createInitialSuperAdmin({
    firstName: 'Grace',
    lastName: 'Hopper',
    userName: 'grace.platform',
    email: 'grace@example.dk',
    password,
  })
  const storedSuperAdmin = await getDatabase().collection<UserDocument>('users')
    .findOne({ userName: initialSuperAdmin.userName })
  assert.ok(storedSuperAdmin)
  superAdminId = storedSuperAdmin._id
  await getDatabase().collection<UserDocument>('users').insertOne({
    _id: secondSuperAdminId,
    firstName: 'Katherine',
    lastName: 'Johnson',
    userName: 'katherine.platform',
    email: 'katherine@example.dk',
    passwordHash,
    role: ROLES.SUPER_ADMIN,
    associationId: null,
    createdAt: now,
    updatedAt: now,
  })

  adminToken = await createAccessToken({
    userId: adminId.toHexString(), firstName: 'Anna', lastName: 'Admin',
    userName: 'anna.admin', role: ROLES.ASSOCIATION_ADMIN, associationId: associationId.toHexString(),
  })
  memberToken = await createAccessToken({
    userId: memberId.toHexString(), firstName: 'Mads', lastName: 'Medlem',
    userName: 'mads.member', role: ROLES.PROP_MANAGER, associationId: associationId.toHexString(),
  })
  superAdminToken = await createAccessToken({
    userId: storedSuperAdmin._id.toHexString(),
    firstName: storedSuperAdmin.firstName,
    lastName: storedSuperAdmin.lastName,
    userName: storedSuperAdmin.userName,
    role: ROLES.SUPER_ADMIN,
    associationId: null,
  })

  const app = express()
  app.use(express.json(), associationRouter, authRouter)
  server = app.listen(0)
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  baseUrl = `http://127.0.0.1:${address.port}`
})

after(async () => {
  if (server?.listening) {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve())
    })
  }
  await closeDatabase()
  await mongo?.stop()
  for (const [key, value] of originalEnvironment) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
})

function request(path: string, token?: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers)
  if (token) headers.set('Authorization', `Bearer ${token}`)
  if (init.body) headers.set('Content-Type', 'application/json')
  return fetch(`${baseUrl}${path}`, { ...init, headers })
}

test('platform routes are restricted to superadmins and return sanitized global directories', async () => {
  assert.equal((await request('/platform/associations')).status, 401)
  assert.equal((await request('/platform/associations', adminToken)).status, 403)

  const associationResponse = await request('/platform/associations', superAdminToken)
  assert.equal(associationResponse.status, 200)
  assert.equal(associationResponse.headers.get('cache-control'), 'private, no-store')
  const associationBody = await associationResponse.json() as {
    associations: Array<{ id: string; name: string; status: string }>
  }
  assert.deepEqual(associationBody.associations.map(({ id, name, status }) => ({ id, name, status })), [
    { id: associationId.toHexString(), name: 'Aktiv Forening', status: 'active' },
    { id: disabledAssociationId.toHexString(), name: 'Deaktiveret Forening', status: 'disabled' },
  ])

  const usersResponse = await request('/platform/users', superAdminToken)
  assert.equal(usersResponse.status, 200)
  assert.equal(usersResponse.headers.get('cache-control'), 'private, no-store')
  const usersBody = await usersResponse.json() as { users: Array<Record<string, unknown>> }
  const listedAdmin = usersBody.users.find((user) => user.id === adminId.toHexString())
  assert.equal(listedAdmin?.role, ROLES.ASSOCIATION_ADMIN)
  assert.equal(listedAdmin?.associationId, associationId.toHexString())
  assert.equal(listedAdmin?.associationName, 'Aktiv Forening')
  assert.equal('passwordHash' in listedAdmin!, false)
  assert.equal('invitationTokenHash' in listedAdmin!, false)
  assert.equal('messages' in listedAdmin!, false)
})

test('platform directories tolerate existing records without creation timestamps', async () => {
  const legacyAssociationId = new ObjectId()
  const legacyUserId = new ObjectId()
  const associations = getDatabase().collection('associations')
  const users = getDatabase().collection('users')
  await associations.insertOne({
    _id: legacyAssociationId,
    name: 'Ældre Forening',
  })
  await users.insertOne({
    _id: legacyUserId,
    firstName: 'Ældre',
    lastName: 'Bruger',
    userName: 'legacy.user',
    email: 'legacy@example.dk',
    passwordHash: 'test',
    role: ROLES.PROP_MANAGER,
    associationId: legacyAssociationId,
  })

  try {
    const associationResponse = await request('/platform/associations', superAdminToken)
    assert.equal(associationResponse.status, 200)
    const associationBody = await associationResponse.json() as {
      associations: Array<{ id: string; createdAt: string | null; updatedAt: string | null }>
    }
    const legacyAssociation = associationBody.associations.find(
      (association) => association.id === legacyAssociationId.toHexString(),
    )
    assert.deepEqual(
      { createdAt: legacyAssociation?.createdAt, updatedAt: legacyAssociation?.updatedAt },
      { createdAt: null, updatedAt: null },
    )

    const userResponse = await request('/platform/users', superAdminToken)
    assert.equal(userResponse.status, 200)
    const userBody = await userResponse.json() as {
      users: Array<{ id: string; createdAt: string | null }>
    }
    const legacyUser = userBody.users.find((user) => user.id === legacyUserId.toHexString())
    assert.equal(legacyUser?.createdAt, null)
  } finally {
    await users.deleteOne({ _id: legacyUserId })
    await associations.deleteOne({ _id: legacyAssociationId })
  }
})

test('superadmins can create associations with validated contact details', async () => {
  const response = await request('/platform/associations', superAdminToken, {
    method: 'POST',
    body: JSON.stringify({
      name: '  Ny Forening ',
      contactPerson: { name: '  Nanna Kontakt ', email: ' Nanna@Example.dk ', phone: ' 12345678 ' },
    }),
  })
  assert.equal(response.status, 201)
  const body = await response.json() as {
    association: { id: string; name: string; status: string; contactPerson: { name: string; email: string; phone: string } }
  }
  assert.equal(body.association.name, 'Ny Forening')
  assert.equal(body.association.status, 'active')
  assert.deepEqual(body.association.contactPerson, {
    name: 'Nanna Kontakt',
    email: 'nanna@example.dk',
    phone: '12345678',
  })

  const invalid = await request('/platform/associations', superAdminToken, {
    method: 'POST',
    body: JSON.stringify({ name: '', contactPerson: {} }),
  })
  assert.equal(invalid.status, 400)
})

test('platform invitation creates a linked association admin and preserves the invitation flow', async () => {
  let invitationUrl = ''
  const user = await invitePlatformAssociationAdmin(
    associationId.toHexString(),
    {
      firstName: '  Freja ',
      lastName: 'Ansvarlig',
      userName: 'freja.admin',
      email: 'Freja@Example.dk',
    },
    async (_email, url) => { invitationUrl = url },
  )
  assert.equal(user.role, ROLES.ASSOCIATION_ADMIN)
  assert.equal(user.status, 'pending')
  const savedUser = await getDatabase().collection<UserDocument>('users').findOne({ userName: 'freja.admin' })
  assert.ok(savedUser)
  assert.equal(savedUser.associationId?.toHexString(), associationId.toHexString())
  assert.ok(savedUser.invitationTokenHash)
  const invitationToken = new URL(invitationUrl).searchParams.get('token')
  assert.ok(invitationToken)
  await acceptAssociationUserInvitation(invitationToken, password)
  assert.equal((await login({ userName: 'freja.admin', password }))?.user.role, ROLES.ASSOCIATION_ADMIN)

  const disabledTarget = await request(`/platform/associations/${disabledAssociationId}/admins`, superAdminToken, {
    method: 'POST',
    body: JSON.stringify({
      firstName: 'Test',
      lastName: 'Admin',
      userName: 'disabled.admin',
      email: 'disabled@example.dk',
    }),
  })
  assert.equal(disabledTarget.status, 409)
})

test('blocking and reactivating users immediately changes access without deleting account data', async () => {
  const blocked = await request(`/platform/users/${memberId}/status`, superAdminToken, {
    method: 'PATCH',
    body: JSON.stringify({ status: 'disabled' }),
  })
  assert.equal(blocked.status, 200)
  assert.equal((await blocked.json() as { user: { status: string } }).user.status, 'disabled')
  assert.equal((await request('/auth/me', memberToken)).status, 401)
  assert.equal(await login({ userName: 'mads.member', password }), null)

  const savedUser = await getDatabase().collection<UserDocument>('users').findOne({ _id: memberId })
  assert.equal(savedUser?.firstName, 'Mads')
  assert.equal(savedUser?.associationId?.toHexString(), associationId.toHexString())

  const reactivated = await request(`/platform/users/${memberId}/status`, superAdminToken, {
    method: 'PATCH',
    body: JSON.stringify({ status: 'active' }),
  })
  assert.equal(reactivated.status, 200)
  assert.equal((await request('/auth/me', memberToken)).status, 200)
  assert.ok(await login({ userName: 'mads.member', password }))

  assert.equal((await request(`/platform/users/${memberId}/status`, superAdminToken, {
    method: 'PATCH',
    body: JSON.stringify({ status: 'invalid' }),
  })).status, 400)
})

test('deactivating and reactivating associations preserves data and controls linked users', async () => {
  const deactivated = await request(`/platform/associations/${associationId}/status`, superAdminToken, {
    method: 'PATCH',
    body: JSON.stringify({ status: 'disabled' }),
  })
  assert.equal(deactivated.status, 200)
  assert.equal((await request('/auth/me', adminToken)).status, 401)
  assert.equal((await getDatabase().collection('associations').countDocuments({ _id: associationId })), 1)
  assert.equal((await getDatabase().collection('users').countDocuments({ associationId })), 3)

  const reactivated = await request(`/platform/associations/${associationId}/status`, superAdminToken, {
    method: 'PATCH',
    body: JSON.stringify({ status: 'active' }),
  })
  assert.equal(reactivated.status, 200)
  assert.equal((await request('/auth/me', adminToken)).status, 200)
})

test('concurrent superadmin blocking cannot remove the last active superadmin', async () => {
  const attempts = await Promise.all([
    request(`/platform/users/${superAdminId}/status`, superAdminToken, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'disabled' }),
    }),
    request(`/platform/users/${secondSuperAdminId}/status`, superAdminToken, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'disabled' }),
    }),
  ])
  assert.deepEqual(attempts.map((response) => response.status).sort(), [200, 409])
  assert.equal(await getDatabase().collection<UserDocument>('users').countDocuments({
    role: ROLES.SUPER_ADMIN,
    disabledAt: { $exists: false },
  }), 1)
})
