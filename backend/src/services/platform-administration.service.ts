import { ObjectId, type WithId } from 'mongodb'
import { getDatabase, withTransaction } from '../config/database.ts'
import type { AssociationDocument } from '../models/association.model.ts'
import { ROLES, type UserDocument } from '../models/user.model.ts'
import { validateUpdateAssociationInput } from './association.service.ts'

export type PlatformStatus = 'active' | 'disabled'

export interface PlatformAssociation {
  id: string
  name: string
  contactPerson: AssociationDocument['contactPerson'] | null
  status: PlatformStatus
  createdAt: string | null
  updatedAt: string | null
}

export interface PlatformUser {
  id: string
  firstName: string
  lastName: string
  userName: string
  email: string
  role: UserDocument['role']
  associationId: string | null
  associationName: string | null
  status: PlatformStatus | 'pending' | 'unverified'
  createdAt: string | null
}

export class PlatformAssociationNotFoundError extends Error {}
export class PlatformUserNotFoundError extends Error {}
export class LastActiveSuperAdminError extends Error {}
export class InvalidPlatformStatusError extends Error {}

export function validatePlatformStatus(input: unknown): PlatformStatus {
  if (typeof input !== 'object' || input === null || Array.isArray(input)
    || !('status' in input)
    || (input.status !== 'active' && input.status !== 'disabled')) {
    throw new InvalidPlatformStatusError()
  }
  return input.status
}

export async function getPlatformAssociations(): Promise<PlatformAssociation[]> {
  const associations = await getDatabase().collection<AssociationDocument>('associations')
    .find({}, { projection: { name: 1, contactPerson: 1, disabledAt: 1, createdAt: 1, updatedAt: 1 } })
    .sort({ name: 1, _id: 1 })
    .toArray()

  return associations.map(toPlatformAssociation)
}

export async function createPlatformAssociation(input: unknown): Promise<PlatformAssociation> {
  const validated = validateUpdateAssociationInput(input)
  const now = new Date()
  const association: AssociationDocument = {
    ...validated,
    createdAt: now,
    updatedAt: now,
  }
  const result = await getDatabase().collection<AssociationDocument>('associations').insertOne(association)
  return toPlatformAssociation({ ...association, _id: result.insertedId })
}

export async function updatePlatformAssociationStatus(
  associationId: string,
  status: PlatformStatus,
): Promise<PlatformAssociation> {
  const id = parseObjectId(associationId, PlatformAssociationNotFoundError)
  const now = new Date()
  const result = await getDatabase().collection<AssociationDocument>('associations').findOneAndUpdate(
    { _id: id },
    status === 'disabled'
      ? { $set: { disabledAt: now, updatedAt: now } }
      : { $unset: { disabledAt: '' }, $set: { updatedAt: now } },
    { returnDocument: 'after' },
  )
  if (!result) throw new PlatformAssociationNotFoundError()
  return toPlatformAssociation(result)
}

export async function getPlatformUsers(): Promise<PlatformUser[]> {
  const database = getDatabase()
  const users = await database.collection<UserDocument>('users')
    .find({}, {
      projection: {
        firstName: 1,
        lastName: 1,
        userName: 1,
        email: 1,
        role: 1,
        associationId: 1,
        disabledAt: 1,
        emailVerifiedAt: 1,
        invitationTokenHash: 1,
        createdAt: 1,
      },
    })
    .sort({ firstName: 1, lastName: 1, _id: 1 })
    .toArray()
  const associationIds = users.flatMap((user) => user.associationId instanceof ObjectId ? [user.associationId] : [])
  const associations = associationIds.length
    ? await database.collection<AssociationDocument>('associations')
      .find({ _id: { $in: associationIds } }, { projection: { name: 1 } })
      .toArray()
    : []
  const associationNames = new Map(associations.map((association) => [
    association._id.toHexString(),
    association.name,
  ]))

  return users.map((user) => toPlatformUser(user, associationNames))
}

export async function updatePlatformUserStatus(
  userId: string,
  status: PlatformStatus,
): Promise<Pick<PlatformUser, 'id' | 'status'>> {
  const id = parseObjectId(userId, PlatformUserNotFoundError)
  const disabling = status === 'disabled'

  return withTransaction(async (database, session) => {
    const user = await database.collection<UserDocument>('users').findOne({ _id: id }, { session })
    if (!user) throw new PlatformUserNotFoundError()

    const isCurrentlyDisabled = Boolean(user.disabledAt)
    if (disabling && !isCurrentlyDisabled && user.role === ROLES.SUPER_ADMIN) {
      const metadata = database.collection<{ _id: string; revision?: number; createdAt?: Date }>('platformMetadata')
      await metadata.updateOne(
        { _id: 'superadmin-status-lock' },
        { $inc: { revision: 1 }, $setOnInsert: { createdAt: new Date() } },
        { upsert: true, session },
      )
      const activeSuperAdmins = await database.collection<UserDocument>('users').countDocuments(
        { role: ROLES.SUPER_ADMIN, disabledAt: { $exists: false } },
        { session },
      )
      if (activeSuperAdmins <= 1) throw new LastActiveSuperAdminError()
    }

    if (disabling && !isCurrentlyDisabled) {
      await database.collection<UserDocument>('users').updateOne(
        { _id: id },
        { $set: { disabledAt: new Date(), updatedAt: new Date() } },
        { session },
      )
    } else if (!disabling && isCurrentlyDisabled) {
      await database.collection<UserDocument>('users').updateOne(
        { _id: id },
        { $unset: { disabledAt: '' }, $set: { updatedAt: new Date() } },
        { session },
      )
    }

    return { id: user._id.toHexString(), status }
  })
}

function parseObjectId(value: string, NotFoundError: new () => Error): ObjectId {
  if (!/^[a-f\d]{24}$/i.test(value)) throw new NotFoundError()
  return new ObjectId(value)
}

function toPlatformAssociation(
  association: WithId<AssociationDocument>,
): PlatformAssociation {
  return {
    id: association._id.toHexString(),
    name: association.name,
    contactPerson: association.contactPerson ?? null,
    status: association.disabledAt ? 'disabled' : 'active',
    createdAt: toIsoDate(association.createdAt),
    updatedAt: toIsoDate(association.updatedAt),
  }
}

function toPlatformUser(
  user: WithId<UserDocument>,
  associationNames: Map<string, string>,
): PlatformUser {
  const associationId = user.associationId instanceof ObjectId
    ? user.associationId.toHexString()
    : null
  const status = user.disabledAt
    ? 'disabled'
    : user.emailVerifiedAt
      ? 'active'
      : user.invitationTokenHash
        ? 'pending'
        : 'unverified'
  return {
    id: user._id.toHexString(),
    firstName: user.firstName,
    lastName: user.lastName,
    userName: user.userName,
    email: user.email,
    role: user.role,
    associationId,
    associationName: associationId ? associationNames.get(associationId) ?? null : null,
    status,
    createdAt: toIsoDate(user.createdAt),
  }
}

function toIsoDate(value: Date | undefined): string | null {
  return value instanceof Date && Number.isFinite(value.getTime())
    ? value.toISOString()
    : null
}
