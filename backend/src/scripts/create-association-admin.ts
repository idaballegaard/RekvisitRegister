import 'dotenv/config'
import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import { closeDatabase, connectToDatabase } from '../config/database.ts'
import { findAssociations } from '../repositories/association.repository.ts'
import { createExistingAssociationAdmin } from '../services/existing-association-admin.service.ts'

async function main(): Promise<void> {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error('Scriptet kræver en interaktiv terminal til sikker indtastning af adgangskoden.')
  }
  const uri = process.env.MONGODB_URI
  const databaseName = process.env.MONGODB_DB_NAME
  if (!uri || !databaseName) {
    throw new Error('MONGODB_URI og MONGODB_DB_NAME skal være angivet i backend/.env.')
  }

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
    try {
      return await question('')
    } finally {
      muted = false
      process.stdout.write('\n')
    }
  }

  try {
    const host = new URL(uri).host
    console.log(`Atlas-server: ${host}\nDatabase: ${databaseName}`)
    console.log('Forbindelsen kan oprette manglende databaseindekser.')
    if ((await question('Er dette den rigtige database? Skriv ja for at fortsætte: ')).trim().toLowerCase() !== 'ja') {
      console.log('Oprettelsen blev annulleret.')
      return
    }

    await connectToDatabase()
    const associations = await findAssociations()
    if (!associations.length) throw new Error('Databasen indeholder ingen foreninger.')
    console.log('\nForeninger:')
    associations.forEach((association) => console.log(`${association._id.toHexString()}  ${association.name}`))
    const associationId = (await question('\nIndtast foreningens id: ')).trim()
    const association = associations.find((item) => item._id.toHexString() === associationId.toLowerCase())
    if (!association) throw new Error('Forenings-id findes ikke på listen.')

    const firstName = await question('Fornavn: ')
    const lastName = await question('Efternavn: ')
    const userName = await question('Brugernavn: ')
    const email = await question('E-mail: ')
    const password = await secret('Adgangskode (12-72 UTF-8 bytes, vises ikke): ')
    const repeatedPassword = await secret('Gentag adgangskoden: ')
    if (password !== repeatedPassword) throw new Error('Adgangskoderne er ikke ens.')

    console.log(`\nOpret foreningsansvarlig "${userName.trim().toLowerCase()}" for "${association.name}" (${association._id.toHexString()}) i "${databaseName}".`)
    if ((await question('Skriv ja for at oprette brugeren: ')).trim().toLowerCase() !== 'ja') {
      console.log('Oprettelsen blev annulleret.')
      return
    }
    await createExistingAssociationAdmin({ associationId, firstName, lastName, userName, email, password })
    console.log('Foreningsansvarlig blev oprettet. E-mailadressen er ikke bekræftet.')
  } finally {
    rl.close()
    await closeDatabase()
  }
}

main().catch((error: unknown) => {
  if (error instanceof Error && error.name === 'AbortError') {
    console.error('\nOprettelsen blev annulleret.')
  } else {
    console.error('Kunne ikke oprette foreningsansvarlig:', error instanceof Error ? error.message : 'Ukendt fejl')
  }
  process.exitCode = 1
})
