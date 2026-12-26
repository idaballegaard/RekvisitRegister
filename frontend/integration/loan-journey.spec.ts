import { expect, test, type Page } from '@playwright/test'
import { createServer, type ViteDevServer } from 'vite'
import { startLoanJourneyBackend, testPassword } from '../../backend/test-support/loan-journey.ts'
import { danishDate } from '../../backend/src/services/danish-date.ts'

let backend: Awaited<ReturnType<typeof startLoanJourneyBackend>>
let vite: ViteDevServer
let baseUrl: string
const startDate = new Date(`${danishDate()}T00:00:00.000Z`)
startDate.setUTCDate(startDate.getUTCDate() + 60)
const endDate = new Date(startDate)
endDate.setUTCDate(endDate.getUTCDate() + 2)
const inputFormat = new Intl.DateTimeFormat('da-DK', {
  day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC',
})
const displayFormat = new Intl.DateTimeFormat('da-DK', {
  day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
})

test.beforeAll(async () => {
  backend = await startLoanJourneyBackend()
  try {
    vite = await createServer({
      server: {
        host: '127.0.0.1', port: 0,
        proxy: { '/api': { target: backend.url, changeOrigin: true, rewrite: (path) => path.replace(/^\/api/, '') } },
      },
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
  try {
    await vite?.close()
  } finally {
    await backend?.stop()
  }
})

test.beforeEach(async () => {
  await backend.clearLoans()
})

async function submitLogin(page: Page, userName: string) {
  await page.getByLabel('Brugernavn').fill(userName)
  await page.getByLabel('Adgangskode', { exact: true }).fill(testPassword)
  await page.getByRole('button', { name: 'Log ind', exact: true }).click()
  await expect(page).toHaveURL(`${baseUrl}/`)
  await expect(page.getByRole('heading', { name: 'Find rekvisitter til din næste forestilling' })).toBeVisible()
}

async function login(page: Page, userName: string) {
  await page.goto(`${baseUrl}/login`)
  await submitLogin(page, userName)
}

test('home restores scroll only when returning directly from a prop', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 600 })
  await login(page, 'journey.owner')
  await page.addStyleTag({ content: 'main:has(#results-heading) #results-heading { margin-top: 1000px; }' })
  const prop = page.getByRole('list', { name: 'Udforsk rekvisitter' }).getByRole('button', { name: 'Åbn rekvisit Rejsens træstol' })
  await prop.scrollIntoViewIfNeeded()
  const originalScroll = await page.evaluate(() => window.scrollY)
  expect(originalScroll).toBeGreaterThan(300)
  await prop.click()
  await expect(page).toHaveURL(`${baseUrl}/props/${backend.propId}`)
  await page.getByRole('button', { name: 'Tilbage til forsiden' }).click()
  await expect(page).toHaveURL(`${baseUrl}/`)
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeCloseTo(originalScroll, 0)

  await page.getByRole('link', { name: 'Adminpanel' }).evaluate((link: HTMLElement) => link.click())
  await expect(page).toHaveURL(`${baseUrl}/admin`)
  await page.goBack()
  await expect(page).toHaveURL(`${baseUrl}/`)
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)

  await prop.scrollIntoViewIfNeeded()
  await prop.click()
  await expect(page).toHaveURL(`${baseUrl}/props/${backend.propId}`)
  await page.getByRole('link', { name: 'Rekvisitter', exact: true }).click()
  await expect(page).toHaveURL(`${baseUrl}/`)
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)

  await page.evaluate(() => window.scrollTo(0, 700))
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(700)
  await page.getByRole('link', { name: 'Adminpanel' }).evaluate((link: HTMLElement) => link.click())
  await expect(page).toHaveURL(`${baseUrl}/admin`)
  await page.getByRole('button', { name: 'Log ud' }).click()
  await expect(page).toHaveURL(`${baseUrl}/login`)
  await submitLogin(page, 'journey.owner')
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
})

test('association overview loads real association and storage data', async ({ page }) => {
  await login(page, 'journey.borrower')
  await page.getByRole('link', { name: 'Teaterforeninger' }).click()
  await expect(page).toHaveURL(`${baseUrl}/associations`)
  await expect(page.getByText('2 foreninger')).toBeVisible()
  const owner = page.locator('article').filter({ has: page.getByRole('heading', { name: 'Ejerforeningen' }) })
  await owner.getByText('Lageradresser (1)').click()
  await expect(owner.getByText('Teatergade 2')).toBeVisible()
  const borrower = page.locator('article').filter({ has: page.getByRole('heading', { name: 'Lånerforeningen' }) })
  await expect(borrower.getByText('Din forening')).toBeVisible()
})

test('association overview remains available when own association has no valid name', async ({ page }) => {
  await login(page, 'journey.borrower')
  await backend.setBorrowerName(null)
  try {
    await page.getByRole('link', { name: 'Teaterforeninger' }).click()
    await expect(page.getByText('2 foreninger')).toBeVisible()
    const ownAssociation = page.locator('article').filter({
      has: page.getByRole('heading', { name: 'Foreningens navn er ikke tilgængeligt' }),
    })
    await expect(ownAssociation.getByText('Din forening')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Ejerforeningen' })).toBeVisible()
  } finally {
    await backend.setBorrowerName('Lånerforeningen')
  }
})

for (const width of [1440, 390]) {
  test(`real backend: search, request and approval at ${width}px`, async ({ browser }) => {
    const borrowerContext = await browser.newContext({ viewport: { width, height: 900 } })
    const ownerContext = await browser.newContext({ viewport: { width, height: 900 } })
    try {
      const borrower = await borrowerContext.newPage()
      const owner = await ownerContext.newPage()
      await login(borrower, 'journey.borrower')
      await expect(borrower.getByRole('list', { name: 'Udforsk rekvisitter' }).getByRole('button', { name: 'Åbn rekvisit Rejsens træstol' })).toBeVisible()
      await borrower.getByLabel('Hvad leder du efter?').fill('træstol')
      await borrower.getByRole('button', { name: 'Søg', exact: true }).click()
      await borrower.getByRole('button', { name: 'Åbn rekvisit Rejsens træstol' }).click()
      await expect(borrower).toHaveURL(`${baseUrl}/props/${backend.propId}`)
      await expect(borrower.getByRole('heading', { name: 'Rejsens træstol' })).toBeVisible()
      expect(await borrower.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)

      const from = borrower.getByLabel('Fra dato', { exact: true })
      const to = borrower.getByLabel('Til dato', { exact: true })
      await from.fill(inputFormat.format(startDate))
      await from.press('Tab')
      await to.fill(inputFormat.format(endDate))
      await to.press('Tab')
      await borrower.getByLabel('Besked til ejerforeningen').fill('Til vores forestilling')
      await borrower.getByRole('button', { name: 'Anmod om lån' }).click()
      await expect(borrower.getByText('Din låneanmodning er sendt til foreningen.')).toBeVisible()
      await expect(borrower.getByText('Din forening har allerede en ventende låneanmodning, der overlapper den valgte periode.')).toBeHidden()
      await expect(borrower.getByRole('button', { name: 'Anmod om lån', exact: true })).toHaveCount(0)
      await expect(borrower.getByRole('button', { name: 'Send en ny låneanmodning' })).toBeVisible()
      await borrower.reload()
      await expect(borrower.getByText('Din forenings ventende låneanmodninger')).toBeVisible()
      await from.fill(inputFormat.format(startDate))
      await from.press('Tab')
      await to.fill(inputFormat.format(endDate))
      await to.press('Tab')
      await expect(borrower.getByText('Din forening har allerede en ventende låneanmodning, der overlapper den valgte periode.')).toBeVisible()
      await expect(borrower.getByRole('button', { name: 'Anmod om lån' })).toBeDisabled()

      await login(owner, 'journey.owner')
      await owner.goto(`${baseUrl}/admin?tab=loans`)
      await owner.getByRole('button', { name: 'Udlån', exact: true }).click()
      await expect(owner.getByRole('listitem').filter({ hasText: 'Rejsens træstol' })).toContainText('Afventer svar')
      const ownerCard = owner.getByRole('button', { name: 'Åbn rekvisit Rejsens træstol' })
      if (width >= 768) {
        await ownerCard.hover()
        await expect(ownerCard.getByText('Rejsens træstol')).toHaveCSS('color', 'rgb(153, 3, 3)')
      }
      await ownerCard.click()
      await expect(owner).toHaveURL(`${baseUrl}/admin/props/${backend.propId}`)
      await expect(owner.getByRole('heading', { name: 'Rejsens træstol' })).toBeVisible()
      await owner.goto(`${baseUrl}/admin?tab=loans`)
      await owner.getByRole('button', { name: 'Udlån', exact: true }).click()
      await owner.getByRole('button', { name: 'Se lån for Rejsens træstol' }).click()
      await expect(owner.getByText('Til vores forestilling')).toBeVisible()
      await owner.getByRole('button', { name: 'Godkend', exact: true }).click()
      await expect(owner.getByText('Lånet er godkendt.')).toBeVisible()

      await borrower.goto(`${baseUrl}/admin?tab=loans`)
      await expect(borrower.getByRole('listitem').filter({ hasText: 'Rejsens træstol' })).toContainText('Godkendt')
      await borrower.getByRole('button', { name: 'Åbn rekvisit Rejsens træstol' }).focus()
      await borrower.keyboard.press('Enter')
      await expect(borrower).toHaveURL(`${baseUrl}/props/${backend.propId}`)
      await borrower.goto(`${baseUrl}/admin?tab=loans`)
      await borrower.getByRole('button', { name: 'Se lån for Rejsens træstol' }).click()
      await expect(borrower.getByText('Til vores forestilling')).toBeVisible()
      await borrower.goto(`${baseUrl}/props/${backend.propId}`)
      await expect(borrower.getByText(`${displayFormat.format(startDate)} – ${displayFormat.format(endDate)}`)).toBeVisible()
      await expect(borrower.getByText('Udlånt', { exact: true })).toBeVisible()
      await from.fill(inputFormat.format(startDate))
      await from.press('Tab')
      await to.fill(inputFormat.format(endDate))
      await to.press('Tab')
      await expect(borrower.getByText('Rekvisitten er optaget i en del af den valgte periode.')).toBeVisible()
      await expect(borrower.getByRole('button', { name: 'Anmod om lån' })).toBeDisabled()
    } finally {
      await ownerContext.close()
      await borrowerContext.close()
    }

  })
}

test('real backend: stale page refreshes after a conflicting request', async ({ browser }) => {
  const firstContext = await browser.newContext({ viewport: { width: 390, height: 900 } })
  const secondContext = await browser.newContext({ viewport: { width: 390, height: 900 } })
  try {
    const first = await firstContext.newPage()
    const second = await secondContext.newPage()
    for (const page of [first, second]) {
      await login(page, 'journey.borrower')
      await page.goto(`${baseUrl}/props/${backend.propId}`)
      await expect(page.getByRole('heading', { name: 'Rejsens træstol' })).toBeVisible()
      await page.getByLabel('Fra dato', { exact: true }).fill(inputFormat.format(startDate))
      await page.getByLabel('Fra dato', { exact: true }).press('Tab')
      await page.getByLabel('Til dato', { exact: true }).fill(inputFormat.format(endDate))
      await page.getByLabel('Til dato', { exact: true }).press('Tab')
      await page.getByLabel('Besked til ejerforeningen').fill('Min besked')
      await expect(page.getByRole('button', { name: 'Anmod om lån' })).toBeEnabled()
    }

    await first.getByRole('button', { name: 'Anmod om lån' }).click()
    await expect(first.getByText('Din låneanmodning er sendt til foreningen.')).toBeVisible()
    await second.getByRole('button', { name: 'Anmod om lån' }).click()
    await expect(second.getByRole('alert')).toContainText('Perioderne er opdateret')
    await expect(second.getByText('Din forenings ventende låneanmodninger')).toBeVisible()
    await expect(second.getByLabel('Besked til ejerforeningen')).toHaveValue('Min besked')
    await expect(second.getByRole('button', { name: 'Anmod om lån' })).toBeDisabled()
  } finally {
    await secondContext.close()
    await firstContext.close()
  }
})

test('real backend: optionally link a loan request to an active project', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 })
  await login(page, 'journey.borrower')
  await page.goto(`${baseUrl}/admin?tab=projects`)
  await page.getByRole('button', { name: '+ Opret projekt' }).click()
  await page.getByLabel('Navn', { exact: true }).fill('Projekt til låneanmodning')
  await page.getByLabel('Startdato', { exact: true }).fill('01.01.2098')
  await page.getByLabel('Startdato', { exact: true }).press('Tab')
  await page.getByLabel('Slutdato', { exact: true }).fill('15.01.2098')
  await page.getByLabel('Slutdato', { exact: true }).press('Tab')
  await page.getByRole('button', { name: 'Opret projekt', exact: true }).click()
  await expect(page.getByText('Projektet er oprettet.')).toBeVisible()
  await page.goto(`${baseUrl}/props/${backend.propId}`)
  const project = page.getByRole('combobox', { name: 'Tilknyt projekt' })
  await expect(project).toBeEnabled()
  await expect(project).toContainText('Intet projekt')
  await project.click()
  await page.getByRole('option', { name: 'Projekt til låneanmodning (1.1.2098 – 15.1.2098)' }).click()
  await expect(project).toContainText('Projekt til låneanmodning')
  await page.getByLabel('Fra dato', { exact: true }).fill(inputFormat.format(startDate))
  await page.getByLabel('Fra dato', { exact: true }).press('Tab')
  await page.getByLabel('Til dato', { exact: true }).fill(inputFormat.format(endDate))
  await page.getByLabel('Til dato', { exact: true }).press('Tab')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await page.getByRole('button', { name: 'Anmod om lån' }).click()
  await expect(page.getByText('Din låneanmodning er sendt til foreningen.')).toBeVisible()
  await page.goto(`${baseUrl}/admin?tab=loans`)
  await expect(page.getByRole('listitem').filter({ hasText: 'Rejsens træstol' })).toContainText('Projekt: Projekt til låneanmodning')
  const filter = page.getByRole('combobox', { name: 'Filtrér efter projekt' })
  await filter.click()
  await page.getByRole('option', { name: 'Lån uden projekt' }).click()
  await expect(page.getByText('Der er ingen lån for det valgte filter.')).toBeVisible()
  await filter.click()
  await page.getByRole('option', { name: 'Projekt til låneanmodning (1.1.2098 – 15.1.2098, aktivt)' }).click()
  await expect(page.getByRole('listitem').filter({ hasText: 'Rejsens træstol' })).toBeVisible()
  await page.getByRole('button', { name: 'Se lån for Rejsens træstol' }).click()
  await expect(page.locator('dl')).toContainText('Projekt til låneanmodning')
  await page.getByRole('button', { name: 'Tilbage til lån' }).click()
  await expect(filter).toContainText('Projekt til låneanmodning')
  await page.goto(`${baseUrl}/admin?tab=projects`)
  await page.getByRole('button', { name: 'Se projekt Projekt til låneanmodning' }).click()
  const row = page.getByRole('list', { name: 'Projektets rekvisitter' }).getByRole('listitem')
  await expect(row).toContainText('Rejsens træstol')
  await expect(row).toContainText('Ejerforeningen')
  await expect(row).toContainText('Lån anmodet')
  await expect(row).toContainText('Låneperiode')
  const ownerContext = await page.context().browser()!.newContext()
  try {
    const owner = await ownerContext.newPage()
    await login(owner, 'journey.owner')
    await owner.goto(`${baseUrl}/admin?tab=loans`)
    await owner.getByRole('button', { name: 'Udlån', exact: true }).click()
    await expect(owner.getByRole('combobox', { name: 'Filtrér efter projekt' })).toHaveCount(0)
    await expect(owner.getByRole('listitem').filter({ hasText: 'Rejsens træstol' })).not.toContainText('Projekt til låneanmodning')
    await owner.getByRole('button', { name: 'Se lån for Rejsens træstol' }).click()
    await expect(owner.locator('dl')).not.toContainText('Projekt til låneanmodning')
    await owner.getByRole('button', { name: 'Godkend', exact: true }).click()
    await expect(owner.getByText('Lånet er godkendt.')).toBeVisible()
    await page.reload()
    await page.getByRole('button', { name: 'Se projekt Projekt til låneanmodning' }).click()
    await expect(page.getByRole('list', { name: 'Projektets rekvisitter' })).toContainText('Lånt')
    await page.getByRole('button', { name: 'Fjern Rejsens træstol fra rekvisitlisten' }).click()
    await page.getByRole('dialog', { name: 'Fjern fra rekvisitlisten?' }).getByRole('button', { name: 'Fjern fra listen' }).click()
    await page.goto(`${baseUrl}/admin?tab=loans`)
    await expect(page.getByRole('listitem').filter({ hasText: 'Rejsens træstol' })).not.toContainText('Projekt:')
    await expect(page.getByRole('listitem').filter({ hasText: 'Rejsens træstol' })).toContainText('Godkendt')
    await page.getByRole('combobox', { name: 'Filtrér efter projekt' }).click()
    await page.getByRole('option', { name: 'Lån uden projekt' }).click()
    await expect(page.getByRole('listitem').filter({ hasText: 'Rejsens træstol' })).toBeVisible()
    await page.getByRole('button', { name: 'Se lån for Rejsens træstol' }).click()
    await expect(page.locator('dl')).not.toContainText('Projekt til låneanmodning')
  } finally {
    await ownerContext.close()
  }
})

test('login after an expired session returns to the home page', async ({ page }) => {
  await login(page, 'journey.borrower')
  await page.goto(`${baseUrl}/props/${backend.propId}`)
  await expect(page.getByRole('heading', { name: 'Rejsens træstol' })).toBeVisible()
  await page.evaluate(() => sessionStorage.setItem('rekvisit-register.access-token', 'expired-token'))
  await page.reload()
  await expect(page).toHaveURL(new RegExp('/login\\?redirect='))
  await submitLogin(page, 'journey.borrower')
  await page.goBack()
  await expect(page).not.toHaveURL(/\/login/)
})
