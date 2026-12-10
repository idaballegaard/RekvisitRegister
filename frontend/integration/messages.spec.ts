import { expect, test, type Page } from '@playwright/test'
import { createServer, type ViteDevServer } from 'vite'
import { startLoanJourneyBackend, testPassword } from '../../backend/test-support/loan-journey.ts'

let backend: Awaited<ReturnType<typeof startLoanJourneyBackend>>
let vite: ViteDevServer
let baseUrl: string

test.beforeAll(async () => {
  backend = await startLoanJourneyBackend()
  try {
    vite = await createServer({
      server: { host: '127.0.0.1', port: 0, proxy: { '/api': { target: backend.url, changeOrigin: true, rewrite: (path) => path.replace(/^\/api/, '') } } },
    })
    await vite.listen()
    const address = vite.httpServer?.address()
    if (!address || typeof address === 'string') throw new Error('Frontendens testserver startede ikke.')
    baseUrl = `http://127.0.0.1:${address.port}`
  } catch (error) {
    await vite?.close()
    await backend.stop()
    throw error
  }
})

test.afterAll(async () => {
  try { await vite?.close() } finally { await backend?.stop() }
})

async function login(page: Page, userName: string): Promise<void> {
  await page.goto(`${baseUrl}/login`)
  await page.getByLabel('Brugernavn').fill(userName)
  await page.getByLabel('Adgangskode', { exact: true }).fill(testPassword)
  await page.getByRole('button', { name: 'Log ind', exact: true }).click()
  await expect(page).toHaveURL(`${baseUrl}/`)
  await page.goto(`${baseUrl}/admin?tab=messages`)
  await expect(page.getByRole('heading', { name: 'Beskeder' })).toBeVisible()
}

test('sends and reads private messages between two users', async ({ browser }) => {
  const senderContext = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const recipientContext = await browser.newContext({ viewport: { width: 320, height: 812 } })
  const outsiderContext = await browser.newContext()
  try {
    const sender = await senderContext.newPage()
    const recipient = await recipientContext.newPage()
    const outsider = await outsiderContext.newPage()
    await login(sender, 'journey.owner')
    await sender.getByRole('button', { name: '+ Ny besked' }).click()
    await sender.getByRole('combobox', { name: 'Modtager' }).click()
    await sender.getByRole('option', { name: /Låner Test/ }).click()
    await sender.getByLabel('Emne').fill('Privat besked')
    await sender.getByLabel('Besked', { exact: true }).fill('Hej fra ejerforeningen.')
    await sender.getByRole('button', { name: 'Send besked' }).click()
    await expect(sender.getByText('Beskeden er sendt.')).toBeVisible()
    await expect(sender.getByRole('list', { name: 'Sendte beskeder' })).toContainText('Privat besked')

    await login(outsider, 'journey.manager')
    await expect(outsider.getByText('Ingen beskeder i denne mappe.')).toBeVisible()
    await login(recipient, 'journey.borrower')
    const inbox = recipient.getByRole('list', { name: 'Beskeder i indbakken' })
    await expect(inbox).toContainText('Ulæst')
    await inbox.getByRole('button', { name: /Privat besked/ }).click()
    await expect(recipient.getByRole('paragraph').filter({ hasText: 'Hej fra ejerforeningen.' })).toBeVisible()
    await recipient.reload()
    await expect(recipient.getByRole('list', { name: 'Beskeder i indbakken' })).toContainText('Privat besked')
    await expect(recipient.getByText('Ulæst')).toHaveCount(0)
    await recipient.getByRole('list', { name: 'Beskeder i indbakken' }).getByRole('button', { name: /Privat besked/ }).click()
    await recipient.getByRole('button', { name: 'Svar på besked' }).click()
    await recipient.getByLabel('Besked', { exact: true }).fill('Tak for beskeden.')
    await recipient.getByRole('button', { name: 'Send besked' }).click()
    await expect(recipient.getByRole('list', { name: 'Sendte beskeder' })).toContainText('Sv: Privat besked')
    expect(await recipient.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)

    await sender.getByRole('button', { name: 'Indbakke', exact: true }).click()
    await expect(sender.getByRole('list', { name: 'Beskeder i indbakken' })).toContainText('Sv: Privat besked')
  } finally {
    await senderContext.close()
    await recipientContext.close()
    await outsiderContext.close()
  }
})
