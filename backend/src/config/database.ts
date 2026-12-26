import { MongoClient, MongoServerError, type ClientSession, type Db } from 'mongodb'
import { ROLES } from '../models/user.model.ts'

let client: MongoClient | undefined
let database: Db | undefined

export async function connectToDatabase(): Promise<Db> {
  const uri = process.env.MONGODB_URI
  const databaseName = process.env.MONGODB_DB_NAME

  if (!uri) {
    throw new Error('MONGODB_URI mangler i backend/.env')
  }

  if (!databaseName) {
    throw new Error('MONGODB_DB_NAME mangler i backend/.env')
  }

  client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000 })

  try {
    await client.connect()
    database = client.db(databaseName)
    await database.command({ ping: 1 })

    const users = database.collection('users')
    await users.createIndex({ userName: 1 }, { unique: true, name: 'unique_user_name' })
    await users.createIndex(
      { passwordResetTokenHash: 1 },
      { unique: true, sparse: true, name: 'unique_password_reset_token_hash' },
    )
    await users.createIndex(
      { emailVerificationTokenHash: 1 },
      { unique: true, sparse: true, name: 'unique_email_verification_token_hash' },
    )
    await users.createIndex(
      { invitationTokenHash: 1 },
      { unique: true, sparse: true, name: 'unique_invitation_token_hash' },
    )
    const emailIndexes = await users.listIndexes().toArray()
    for (const index of emailIndexes) {
      if (index.key.email === 1
        && index.unique
        && index.name !== 'unique_regular_user_email'
        && index.name !== 'unique_superadmin_email') {
        await users.dropIndex(index.name)
      }
    }

    try {
      await users.createIndex(
        { email: 1 },
        {
          unique: true,
          name: 'unique_regular_user_email',
          collation: { locale: 'en', strength: 2 },
          partialFilterExpression: {
            role: { $in: [ROLES.ASSOCIATION_ADMIN, ROLES.PROP_MANAGER, ROLES.SEARCH_USER] },
          },
        },
      )
      await users.createIndex(
        { email: 1 },
        {
          unique: true,
          name: 'unique_superadmin_email',
          collation: { locale: 'en', strength: 2 },
          partialFilterExpression: { role: ROLES.SUPER_ADMIN },
        },
      )
    } catch (error) {
      if (error instanceof MongoServerError && error.code === 11000) {
        throw new Error(
          'Kan ikke oprette e-mailindeksene: der findes allerede brugere med samme e-mailadresse inden for samme kontotype. Ret dubletterne i databasen, og start backend igen.',
          { cause: error },
        )
      }
      throw error
    }
    await users.createIndex(
      { associationId: 1, role: 1 },
      { name: 'users_by_association_and_role' },
    )
    await database.collection('prop').createIndex(
      { availability: 1, associationId: 1 },
      { name: 'public_prop_search_by_availability_and_association' },
    )
    await database.collection('reservation').createIndex(
      { propId: 1, startDate: 1, endDate: 1 },
      { name: 'reservations_by_prop_and_period' },
    )
    await database.collection('reservation').createIndex(
      { projectId: 1, propId: 1 },
      { unique: true, partialFilterExpression: { projectId: { $type: 'objectId' } }, name: 'unique_project_prop_reservation' },
    )
    await database.collection('loan').createIndex(
      { propId: 1, status: 1, startDate: 1, endDate: 1 },
      { name: 'loans_by_prop_status_and_period' },
    )
    await database.collection('messages').createIndex(
      { recipientId: 1, createdAt: -1, _id: -1 },
      { name: 'messages_by_recipient_and_date' },
    )
    await database.collection('messages').createIndex(
      { recipientId: 1, readAt: 1 },
      { name: 'messages_by_recipient_and_read_status' },
    )
    await database.collection('messages').createIndex(
      { senderId: 1, createdAt: -1, _id: -1 },
      { name: 'messages_by_sender_and_date' },
    )
    await database.collection('projectProps').createIndex(
      { projectId: 1, propId: 1 },
      { unique: true, name: 'unique_project_prop' },
    )
    await database.collection('projectProps').createIndex(
      { associationId: 1, propId: 1 },
      { name: 'project_props_by_association_and_prop' },
    )

    console.log(`Forbundet til MongoDB-databasen "${databaseName}"`)
    return database
  } catch (error) {
    await client.close()
    client = undefined
    database = undefined
    throw error
  }
}

export function getDatabase(): Db {
  if (!database) {
    throw new Error('MongoDB er ikke forbundet')
  }

  return database
}

export async function withTransaction<T>(
  callback: (database: Db, session: ClientSession) => Promise<T>,
): Promise<T> {
  if (!client) {
    throw new Error('MongoDB er ikke forbundet')
  }

  const session = client.startSession()

  try {
    let result!: T
    await session.withTransaction(async () => {
      result = await callback(getDatabase(), session)
    })
    return result
  } finally {
    await session.endSession()
  }
}

export async function closeDatabase(): Promise<void> {
  if (client) {
    await client.close()
    client = undefined
    database = undefined
  }
}