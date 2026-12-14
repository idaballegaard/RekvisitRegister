import { spawn, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { fileURLToPath } from 'node:url'
import { MongoClient, ObjectId } from 'mongodb'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import { hashPassword } from '../src/services/user.service.ts'

export const testPassword = 'Journey-test-password-123'

export async function startLoanJourneyBackend() {
  const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  const client = new MongoClient(mongo.getUri())
  let child: ChildProcess | undefined
  let logs = ''
  try {
    await client.connect()
    const db = client.db('loan_journey_test')
    const owner = new ObjectId()
    const borrower = new ObjectId()
    const location = new ObjectId()
    const propId = new ObjectId()
    const now = new Date()
    await db.collection('associations').insertMany([
      { _id: owner, name: 'Ejerforeningen', storageLocationIds: [location], createdAt: now, updatedAt: now },
      { _id: borrower, name: 'Lånerforeningen', storageLocationIds: [], createdAt: now, updatedAt: now },
    ])
    await db.collection('storagelocation').insertOne({
      _id: location, address: 'Teatergade 2', postalCode: '6700', city: 'Esbjerg',
    })
    await db.collection('prop').insertOne({
      _id: propId, name: 'Rejsens træstol', description: 'En stol til scenen.',
      associationId: owner, storageLocationId: location, availability: true,
      dimensions: { height: 90, width: 45, depth: 45, unit: 'cm' },
      quantity: 1, colour: 'Brun', placement: 'Ved reolen', tags: [],
      condition: '', historicalPeriod: '', imageIds: [],
    })
    const passwordHash = await hashPassword(testPassword)
    await db.collection('users').insertMany([
      { firstName: 'Ejer', lastName: 'Test', userName: 'journey.owner', email: 'owner@example.test',
        role: 'associationAdmin', associationId: owner, passwordHash, emailVerifiedAt: now, createdAt: now, updatedAt: now },
      { firstName: 'Låner', lastName: 'Test', userName: 'journey.borrower', email: 'borrower@example.test',
        role: 'associationAdmin', associationId: borrower, passwordHash, emailVerifiedAt: now, createdAt: now, updatedAt: now },
      { firstName: 'Rekvisit', lastName: 'Test', userName: 'journey.manager', email: 'manager@example.test',
        role: 'propManager', associationId: owner, passwordHash, emailVerifiedAt: now, createdAt: now, updatedAt: now },
    ])

    const reservation = createServer()
    reservation.listen(0, '127.0.0.1')
    await once(reservation, 'listening')
    const address = reservation.address()
    if (!address || typeof address === 'string') throw new Error('Kunne ikke reservere en testport.')
    const port = address.port
    await new Promise<void>((resolve, reject) => reservation.close((error) => error ? reject(error) : resolve()))
    child = spawn(process.execPath, ['src/app.ts'], {
      cwd: fileURLToPath(new URL('../', import.meta.url)),
      env: {
        ...process.env,
        NODE_ENV: 'test',
        PORT: String(port),
        MONGODB_URI: mongo.getUri(),
        MONGODB_DB_NAME: 'loan_journey_test',
        AUTH_TOKEN_SECRET: 'isolated-loan-journey-test-secret-at-least-32-bytes',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    child.stdout?.on('data', (data: Buffer) => { logs += data.toString() })
    child.stderr?.on('data', (data: Buffer) => { logs += data.toString() })
    let spawnError: Error | undefined
    child.on('error', (error) => { spawnError = error })
    const url = `http://127.0.0.1:${port}`
    const deadline = Date.now() + 30_000
    let ready = false
    while (Date.now() < deadline && child.exitCode === null && !spawnError) {
      try {
        const response = await fetch(`${url}/health`)
        if (response.ok && logs.includes(`Serveren kører på http://localhost:${port}`)) {
          ready = true
          break
        }
      } catch {
        // Wait for the backend to bind its port.
      }
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    if (!ready) throw new Error(`Testbackend startede ikke: ${spawnError?.message ?? logs}`)
    const backend = child
    return {
      url,
      propId: propId.toHexString(),
      setBorrowerName: (name: string | null) => db.collection('associations').updateOne({ _id: borrower }, { $set: { name } }),
      clearEmailVerification: (userName: string) => db.collection('users').updateOne({ userName }, { $unset: { emailVerifiedAt: '' } }),
      clearLoans: () => db.collection('loan').deleteMany({ propId }),
      async stop() {
        if (backend.exitCode === null && backend.signalCode === null) {
          backend.kill('SIGTERM')
          await once(backend, 'exit')
        }
        await client.close()
        await mongo.stop()
      },
    }
  } catch (error) {
    if (child?.pid && child.exitCode === null && child.signalCode === null) {
      child.kill('SIGTERM')
      await once(child, 'exit')
    }
    await client.close()
    await mongo.stop()
    throw error
  }
}
