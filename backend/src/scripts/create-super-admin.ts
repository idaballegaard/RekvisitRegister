import 'dotenv/config'
import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import { closeDatabase, connectToDatabase } from '../config/database.ts'
import { createInitialSuperAdmin } from '../services/super-admin.service.ts'
import { validateSuperAdminInput } from '../services/user.service.ts'

async function main(): Promise<void> {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error('Scriptet kræver en interaktiv terminal til sikker indtastning af adgangskoden.')
  }
  const uri = process.env.MONGODB_URI
  const databaseName = process.env.MONGODB_DB_NAME
  if (!uri || !databaseName) throw new Error('MONGODB_URI og MONGODB_DB_NAME skal være angivet i backend/.env.')

  let muted = false
  const output = new Writable({
    write(chunk: Buffer, _encoding, callback) {
      if (!muted) process.stdout.write(chunk)
      callback()
    },
  })
  const rl = createInterface({ input: process.stdin, output, terminal: true })
  const abort = new AbortController()
  rl.on('SIGINT', () => abort.abort())
  const question = (prompt: string) => rl.question(prompt, { signal: abort.signal })
  const secret = async (prompt: string): Promise<string> => {
    process.stdout.write(prompt)
    muted = true
    try { return await question('') } finally {
      muted = false
      process.stdout.write('\n')
    }
  }

  try {
    const host = new URL(uri).host
    console.log(`MongoDB-server: ${host}\nDatabase: ${databaseName}`)
    if ((await question('Er dette den rigtige database? Skriv ja for at fortsætte: ')).trim().toLowerCase() !== 'ja') {
      console.log('Oprettelsen blev annulleret.')
      return
    }

    await connectToDatabase()
    const firstName = await question('Fornavn: ')
    const lastName = await question('Efternavn: ')
    const userName = await question('Brugernavn: ')
    const email = await question('E-mail: ')
    const password = await secret('Adgangskode (12-72 UTF-8 bytes, vises ikke): ')
    const repeatedPassword = await secret('Gentag adgangskoden: ')
    if (password !== repeatedPassword) throw new Error('Adgangskoderne er ikke ens.')
    const input = validateSuperAdminInput({ firstName, lastName, userName, email, password })

    console.log(`\nOpretter superadmin "${input.userName}" uden foreningstilknytning i "${databaseName}".`)
    if ((await question('Skriv ja for at oprette superadmin: ')).trim().toLowerCase() !== 'ja') {
      console.log('Oprettelsen blev annulleret.')
      return
    }
    const created = await createInitialSuperAdmin(input)
    console.log(`Superadmin "${created.userName}" blev oprettet.`)
  } finally {
    rl.close()
    await closeDatabase()
  }
}

main().catch((error: unknown) => {
  if (error instanceof Error && error.name === 'AbortError') console.error('\nOprettelsen blev annulleret.')
  else console.error('Kunne ikke oprette superadmin:', error instanceof Error ? error.message : 'Ukendt fejl')
  process.exitCode = 1
})
