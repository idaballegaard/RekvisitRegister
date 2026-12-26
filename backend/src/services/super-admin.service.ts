import { MongoServerError } from 'mongodb'
import { withTransaction } from '../config/database.ts'
import { ROLES, type SuperAdminInput, type UserDocument } from '../models/user.model.ts'
import { createUser } from '../repositories/user.repository.ts'
import { hashPassword, validateSuperAdminInput } from './user.service.ts'

export async function createInitialSuperAdmin(input: SuperAdminInput): Promise<{ userName: string }> {
  const validated = validateSuperAdminInput(input)
  const passwordHash = await hashPassword(validated.password)

  try {
    return await withTransaction(async (database, session) => {
      const existing = await database.collection<UserDocument>('users')
        .countDocuments({ role: ROLES.SUPER_ADMIN }, { session })
      if (existing > 0) throw new Error('Bootstrap stoppet: der findes allerede en superadmin.')
      try {
        await database.collection<{ _id: string, createdAt: Date }>('platformMetadata').insertOne(
          { _id: 'initial-superadmin-created', createdAt: new Date() },
          { session },
        )
      } catch (error) {
        if (error instanceof MongoServerError && error.code === 11000) {
          throw new Error('Bootstrap stoppet: den første superadmin er allerede oprettet.', { cause: error })
        }
        throw error
      }

      const now = new Date()
      const user: UserDocument = {
        firstName: validated.firstName,
        lastName: validated.lastName,
        userName: validated.userName,
        email: validated.email,
        passwordHash,
        role: ROLES.SUPER_ADMIN,
        associationId: null,
        createdAt: now,
        updatedAt: now,
      }
      await createUser(user, session)
      return { userName: user.userName }
    })
  } catch (error) {
    if (error instanceof MongoServerError && error.code === 11000) {
      throw new Error('Brugernavnet er allerede i brug, eller e-mailadressen er knyttet til en anden superadmin.', { cause: error })
    }
    throw error
  }
}
