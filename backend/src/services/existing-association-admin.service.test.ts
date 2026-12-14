import assert from 'node:assert/strict'
import test from 'node:test'
import { ObjectId } from 'mongodb'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import { closeDatabase, connectToDatabase, getDatabase } from '../config/database.ts'
import { ROLES, type UserDocument } from '../models/user.model.ts'
import { authenticateUser } from './auth.service.ts'
import { createExistingAssociationAdmin } from './existing-association-admin.service.ts'

test('creates an administrator for an existing association without compromising validation', async () => {
  const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  const originalUri = process.env.MONGODB_URI
  const originalName = process.env.MONGODB_DB_NAME
  try {
    process.env.MONGODB_URI = mongo.getUri()
    process.env.MONGODB_DB_NAME = 'association_admin_test'
    await connectToDatabase()
    const associationId = new ObjectId()
    await getDatabase().collection('associations').insertOne({
      _id: associationId, name: 'Testforening', createdAt: new Date(), updatedAt: new Date(),
    })
    const input = {
      associationId: associationId.toHexString(),
      firstName: ' Ada ',
      lastName: ' Lovelace ',
      userName: ' Ada.L ',
      email: ' Ada@Example.dk ',
      password: 'a-long-passphrase',
    }

    await createExistingAssociationAdmin(input)
    const user = await getDatabase().collection<UserDocument>('users').findOne({ userName: 'ada.l' })
    assert.ok(user)
    assert.equal(user.role, ROLES.ASSOCIATION_ADMIN)
    assert.ok(user.associationId instanceof ObjectId && user.associationId.equals(associationId))
    assert.equal(user.email, 'ada@example.dk')
    assert.equal(user.firstName, 'Ada')
    assert.notEqual(user.passwordHash, input.password)
    assert.equal(user.emailVerifiedAt, undefined)
    assert.ok(await authenticateUser(
      { userName: 'ada.l', password: input.password },
      user,
      new TextEncoder().encode('test-signing-key-with-at-least-32-bytes'),
    ))
    await assert.rejects(createExistingAssociationAdmin(input), /allerede i brug/)
    await assert.rejects(
      createExistingAssociationAdmin({ ...input, userName: 'another', email: 'ADA@example.dk' }),
      /allerede i brug/,
    )
    await assert.rejects(
      createExistingAssociationAdmin({ ...input, associationId: new ObjectId().toHexString() }),
      /findes ikke længere/,
    )
    await assert.rejects(createExistingAssociationAdmin({ ...input, associationId: 'invalid' }), /ObjectId/)
    await assert.rejects(createExistingAssociationAdmin({ ...input, password: 'short' }), /mindst 12/)
    assert.equal(await getDatabase().collection('users').countDocuments(), 1)
  } finally {
    await closeDatabase()
    await mongo.stop()
    if (originalUri === undefined) delete process.env.MONGODB_URI
    else process.env.MONGODB_URI = originalUri
    if (originalName === undefined) delete process.env.MONGODB_DB_NAME
    else process.env.MONGODB_DB_NAME = originalName
  }
})
