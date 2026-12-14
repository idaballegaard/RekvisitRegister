import { MongoServerError, ObjectId } from 'mongodb'
import { withTransaction } from '../config/database.ts'
import type { AssociationDocument } from '../models/association.model.ts'
import { ROLES, type UserDocument } from '../models/user.model.ts'
import { createUser } from '../repositories/user.repository.ts'
import { hashPassword, validateInitialAdminInput } from './user.service.ts'

export async function createExistingAssociationAdmin(input: {
  associationId: string
  firstName: string
  lastName: string
  userName: string
  email: string
  password: string
}): Promise<void> {
  if (!/^[a-f\d]{24}$/i.test(input.associationId)) {
    throw new Error('Foreningens id skal være et MongoDB ObjectId på 24 hex-tegn.')
  }
  const associationId = new ObjectId(input.associationId)
  const validated = validateInitialAdminInput({ ...input, associationName: 'Eksisterende forening' })
  const passwordHash = await hashPassword(validated.password)

  try {
    await withTransaction(async (database, session) => {
      const association = await database.collection<AssociationDocument>('associations')
        .findOne({ _id: associationId }, { session })
      if (!association) {
        throw new Error('Foreningen findes ikke længere i databasen.')
      }

      const now = new Date()
      const user: UserDocument = {
        firstName: validated.firstName,
        lastName: validated.lastName,
        userName: validated.userName,
        email: validated.email,
        passwordHash,
        role: ROLES.ASSOCIATION_ADMIN,
        associationId,
        createdAt: now,
        updatedAt: now,
      }
      await createUser(user, session)
    })
  } catch (error) {
    if (error instanceof MongoServerError && error.code === 11000) {
      throw new Error('Brugernavnet er allerede i brug, eller e-mailadressen er knyttet til en anden almindelig konto.', { cause: error })
    }
    throw error
  }
}
