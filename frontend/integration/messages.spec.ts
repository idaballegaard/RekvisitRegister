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
    await sender.getByRole('button', { name: 'Indbakke', exact: true }).click()
    await sender.getByLabel('Søg i beskeder').fill('ejerforeningen')
    await expect(sender.getByRole('list', { name: 'Søgeresultater' })).toContainText('Til: Låner Test')
    await sender.getByLabel('Søg i beskeder').fill('')
    await expect(sender.getByText('Ingen beskeder i denne mappe.')).toBeVisible()

    await login(outsider, 'journey.manager')
    await expect(outsider.getByText('Ingen beskeder i denne mappe.')).toBeVisible()
    await outsider.getByLabel('Søg i beskeder').fill('Privat besked')
    await expect(outsider.getByText('Ingen samtaler matcher din søgning.')).toBeVisible()
    await login(recipient, 'journey.borrower')
    await expect(recipient.getByRole('navigation', { name: 'Adminpanel-faner' }).getByRole('button', { name: 'Beskeder, 1 ulæst besked' })).toBeVisible()
    const inbox = recipient.getByRole('list', { name: 'Beskeder i indbakken' })
    await expect(inbox).toContainText('Ulæst')
    await inbox.getByRole('button', { name: /Privat besked/ }).click()
    await expect(recipient.getByRole('navigation', { name: 'Adminpanel-faner' }).getByRole('button', { name: 'Beskeder', exact: true })).toBeVisible()
    await expect(recipient.getByRole('paragraph').filter({ hasText: 'Hej fra ejerforeningen.' })).toBeVisible()
    await recipient.reload()
    await expect(recipient.getByRole('list', { name: 'Beskeder i indbakken' })).toContainText('Privat besked')
    await expect(recipient.getByText('Ulæst')).toHaveCount(0)
    await recipient.getByRole('list', { name: 'Beskeder i indbakken' }).getByRole('button', { name: /Privat besked/ }).click()
    await recipient.getByRole('button', { name: 'Svar på besked' }).click()
    await expect(recipient.getByRole('article').filter({ hasText: 'Hej fra ejerforeningen.' })).toBeVisible()
    await recipient.getByLabel('Besked', { exact: true }).fill('Tak for beskeden.')
    await recipient.getByRole('button', { name: 'Send besked' }).click()
    await expect(recipient.getByRole('list', { name: 'Sendte beskeder' })).toContainText('Sv: Privat besked')
    expect(await recipient.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)

    await sender.getByRole('button', { name: 'Indbakke', exact: true }).click()
    await expect(sender.getByRole('list', { name: 'Beskeder i indbakken' })).toContainText('Sv: Privat besked')
    await sender.getByRole('list', { name: 'Beskeder i indbakken' }).getByRole('button', { name: /Privat besked/ }).click()
    await expect(sender.getByRole('list', { name: 'Beskeder i indbakken' }).getByRole('button', { name: /Privat besked/ })).toHaveCount(1)
    await expect(sender.getByRole('paragraph').filter({ hasText: 'Hej fra ejerforeningen.' })).toBeVisible()
    await expect(sender.getByRole('paragraph').filter({ hasText: 'Tak for beskeden.' })).toBeVisible()
    await sender.getByRole('button', { name: 'Svar på besked' }).click()
    await expect(sender.getByRole('article').filter({ hasText: 'Hej fra ejerforeningen.' })).toBeVisible()
    await expect(sender.getByRole('article').filter({ hasText: 'Tak for beskeden.' })).toBeVisible()
    await sender.getByLabel('Besked', { exact: true }).fill('Velbekomme.')
    await sender.getByRole('button', { name: 'Send besked' }).click()
    await expect(sender.getByText('Beskeden er sendt.')).toBeVisible()
    await recipient.getByRole('button', { name: 'Indbakke', exact: true }).click()
    await expect(recipient.getByRole('list', { name: 'Beskeder i indbakken' })).toContainText('Velbekomme.')
    await recipient.getByRole('list', { name: 'Beskeder i indbakken' }).getByRole('button', { name: /Privat besked/ }).click()
    await expect(recipient.getByRole('paragraph').filter({ hasText: 'Hej fra ejerforeningen.' })).toBeVisible()
    await expect(recipient.getByRole('paragraph').filter({ hasText: 'Tak for beskeden.' })).toBeVisible()
    await expect(recipient.getByRole('paragraph').filter({ hasText: 'Velbekomme.' })).toBeVisible()
    await recipient.getByRole('button', { name: 'Sendte', exact: true }).click()
    await expect(recipient.getByRole('list', { name: 'Sendte beskeder' })).toContainText('Tak for beskeden.')
    await expect(recipient.getByRole('list', { name: 'Sendte beskeder' })).not.toContainText('Velbekomme.')
    await expect(recipient.getByRole('list', { name: 'Sendte beskeder' })).toContainText('Til: Ejer Test')
    await recipient.getByRole('list', { name: 'Sendte beskeder' }).getByRole('button', { name: /Privat besked/ }).click()
    await expect(recipient.getByRole('paragraph').filter({ hasText: 'Velbekomme.' })).toBeVisible()
    await recipient.getByRole('button', { name: 'Tilbage til beskeder' }).click()
    await recipient.getByLabel('Søg i beskeder').fill('Hej fra ejerforeningen')
    await expect(recipient.getByRole('list', { name: 'Søgeresultater' })).toContainText('Velbekomme.')
    await recipient.getByRole('list', { name: 'Søgeresultater' }).getByRole('button', { name: /Privat besked/ }).click()
    await expect(recipient.getByRole('article')).toHaveCount(3)
  } finally {
    await senderContext.close()
    await recipientContext.close()
    await outsiderContext.close()
  }
})

test('rejects a loan and opens the linked loan from a personal message on mobile', async ({ browser }) => {
  const ownerContext = await browser.newContext()
  const borrowerContext = await browser.newContext({ viewport: { width: 320, height: 812 } })
  try {
    const owner = await ownerContext.newPage()
    const borrower = await borrowerContext.newPage()
    await login(borrower, 'journey.borrower')
    const created = await borrower.evaluate(async (propId) => {
      const response = await fetch(`/api/props/${propId}/loans`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${sessionStorage.getItem('rekvisit-register.access-token')}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ startDate: '2099-01-01', endDate: '2099-01-02' }),
      })

      return { status: response.status, body: await response.json() }
    }, backend.propId)
    expect(created.status).toBe(201)

    await login(owner, 'journey.owner')
    await owner.goto(`${baseUrl}/admin?tab=loans`)
    await owner.getByRole('button', { name: 'Udlån', exact: true }).click()
    await owner.getByRole('button', { name: 'Se lån for Rejsens træstol' }).click()
    await expect(owner.locator('dl')).toContainText('Oprettet af')
    await expect(owner.locator('dl')).toContainText('Låner Test')
    await owner.getByRole('button', { name: 'Afvis', exact: true }).click()
    await owner.getByLabel('Forklaring på afvisning').fill('Rekvisitten er ikke tilgængelig.')
    await owner.getByRole('button', { name: 'Bekræft afvisning' }).click()
    await expect(owner.getByRole('status')).toContainText('anmoderen har fået en besked')

    await borrower.reload()
    const inbox = borrower.getByRole('list', { name: 'Beskeder i indbakken' })
    await inbox.getByRole('button', { name: /Låneanmodning afvist/ }).click()
    await expect(borrower.getByRole('paragraph').filter({ hasText: 'Rekvisitten er ikke tilgængelig.' })).toBeVisible()
    await borrower.getByRole('link', { name: 'Se lånet' }).click()
    await expect(borrower.getByRole('heading', { name: 'Lånedetaljer' })).toBeVisible()
    await expect(borrower.getByText('Rekvisitten er ikke tilgængelig.')).toBeVisible()
    await borrower.reload()
    await expect(borrower.getByRole('heading', { name: 'Lånedetaljer' })).toBeVisible()
    await expect(borrower.getByText('Rekvisitten er ikke tilgængelig.')).toBeVisible()
    expect(await borrower.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
    await borrower.goBack()
    await expect(borrower.getByRole('heading', { name: 'Beskeder' })).toBeVisible()
  } finally {
    await ownerContext.close()
    await borrowerContext.close()
  }
})

test('allows sending to an unverified responsible user in another association', async ({ browser }) => {
  const senderContext = await browser.newContext()
  const recipientContext = await browser.newContext({ viewport: { width: 320, height: 812 } })
  try {
    const updated = await backend.clearEmailVerification('journey.borrower')
    expect(updated.matchedCount).toBe(1)
    const sender = await senderContext.newPage()
    const recipient = await recipientContext.newPage()
    await login(sender, 'journey.owner')
    await sender.getByRole('button', { name: '+ Ny besked' }).click()
    await sender.getByRole('combobox', { name: 'Modtager' }).click()
    await sender.getByRole('option', { name: /Låner Test.*Lånerforeningen/ }).click()
    await sender.getByLabel('Emne').fill('Besked uden e-mailbekræftelse')
    await sender.getByLabel('Besked', { exact: true }).fill('Hej fra en anden forening.')
    await sender.getByRole('button', { name: 'Send besked' }).click()
    await expect(sender.getByText('Beskeden er sendt.')).toBeVisible()
    await login(recipient, 'journey.borrower')
    await recipient.getByRole('list', { name: 'Beskeder i indbakken' }).getByRole('button', { name: /Besked uden e-mailbekræftelse/ }).click()
    await expect(recipient.getByRole('paragraph').filter({ hasText: 'Hej fra en anden forening.' })).toBeVisible()
  } finally {
    await senderContext.close()
    await recipientContext.close()
  }
})
