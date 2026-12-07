import { expect, test } from '@playwright/test'
import { createServer, type ViteDevServer } from 'vite'
import { startLoanJourneyBackend, testPassword } from '../../backend/test-support/loan-journey.ts'

let backend: Awaited<ReturnType<typeof startLoanJourneyBackend>>
let vite: ViteDevServer
let baseUrl: string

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

for (const width of [1440, 390]) {
  test(`creates and persists a project at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto(`${baseUrl}/login`)
    await page.getByLabel('Brugernavn').fill('journey.owner')
    await page.getByLabel('Adgangskode', { exact: true }).fill(testPassword)
    await page.getByRole('button', { name: 'Log ind', exact: true }).click()
    await expect(page).toHaveURL(`${baseUrl}/`)
    await page.goto(`${baseUrl}/admin?tab=projects`)
    await page.getByRole('button', { name: '+ Opret projekt' }).click()
    await page.getByLabel('Navn', { exact: true }).fill(`Forestilling ${width}`)
    await page.getByLabel('Beskrivelse').fill('En forestilling')
    await page.getByLabel('Startdato', { exact: true }).fill('01.03.2027')
    await page.getByLabel('Startdato', { exact: true }).press('Tab')
    await page.getByLabel('Slutdato', { exact: true }).fill('15.04.2027')
    await page.getByLabel('Slutdato', { exact: true }).press('Tab')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await page.getByRole('button', { name: 'Opret projekt', exact: true }).click()
    await expect(page.getByText('Projektet er oprettet.')).toBeVisible()
    await expect(page.getByRole('heading', { name: `Forestilling ${width}` })).toBeVisible()
    await page.reload()
    await expect(page.getByRole('heading', { name: `Forestilling ${width}` })).toBeVisible()
    await expect(page.getByRole('listitem').filter({ hasText: `Forestilling ${width}` }).getByRole('button')).toHaveCount(1)
    await page.getByRole('button', { name: `Se projekt Forestilling ${width}` }).click()
    await expect(page.getByRole('heading', { name: 'Rekvisitliste' })).toBeVisible()
    await expect(page.getByRole('heading', { name: `Forestilling ${width}` })).toBeVisible()
    await expect(page.getByText('En forestilling', { exact: true })).toBeVisible()
    await expect(page.getByText('1.3.2027 – 15.4.2027')).toBeVisible()
    await expect(page.getByText('Der er endnu ingen rekvisitter på projektlisten.')).toBeVisible()
    await expect(page.getByText('Listen er til planlægning og reserverer ikke rekvisitter.')).toBeVisible()
    await expect(page.getByText('Gå til Egne rekvisitter', { exact: false })).toBeVisible()
    await expect(page.getByRole('button', { name: '+ Tilføj rekvisit' })).toHaveCount(0)
    const section = await page.locator('section[aria-label="Projektoplysninger"]').boundingBox()
    const edit = await page.getByRole('button', { name: 'Redigér projekt' }).boundingBox()
    const complete = await page.getByRole('button', { name: 'Afslut projekt', exact: true }).boundingBox()
    const projectName = await page.getByRole('heading', { name: `Forestilling ${width}` }).boundingBox()
    expect(section && edit && complete && projectName).toBeTruthy()
    expect(Math.abs((complete!.x + complete!.width) - (section!.x + section!.width))).toBeLessThan(2)
    if (width === 1440) {
      expect(Math.abs((edit!.y + edit!.height / 2) - (projectName!.y + projectName!.height / 2))).toBeLessThan(2)
      expect(Math.abs((complete!.y + complete!.height / 2) - (projectName!.y + projectName!.height / 2))).toBeLessThan(2)
    } else {
      expect(edit!.y).toBeGreaterThanOrEqual(projectName!.y + projectName!.height)
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await page.getByRole('button', { name: 'Egne rekvisitter', exact: true }).click()
    await page.getByRole('button', { name: 'Åbn rekvisit Rejsens træstol' }).click()
    await expect(page.getByRole('heading', { name: 'Rejsens træstol' })).toBeVisible()
    await page.getByLabel('Vælg aktivt projekt').selectOption({ label: `Forestilling ${width} (1.3.2027 – 15.4.2027)` })
    await expect(page.getByRole('button', { name: 'Tilføj til rekvisitliste' })).toBeEnabled()
    await page.getByRole('button', { name: 'Tilføj til rekvisitliste' }).click()
    await expect(page.getByText('Rekvisitten er tilføjet til projektets rekvisitliste.')).toBeVisible()
    await page.reload()
    await page.getByLabel('Vælg aktivt projekt').selectOption({ label: `Forestilling ${width} (1.3.2027 – 15.4.2027)` })
    await expect(page.getByText('Rekvisitten er allerede på projektlisten.')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await page.getByRole('button', { name: 'Projekter', exact: true }).click()
    await page.getByRole('button', { name: `Se projekt Forestilling ${width}` }).click()
    const card = page.getByRole('list', { name: 'Projektets rekvisitter' }).getByRole('button', { name: 'Åbn rekvisit Rejsens træstol' })
    await expect(card).toContainText('En stol til scenen.')
    await expect(card).toContainText('Ejerforeningen')
    await expect(card.getByRole('img', { name: 'Intet billede af Rejsens træstol' })).toBeVisible()
    const cardWidth = (await card.boundingBox())!.width
    const listWidth = (await page.getByRole('list', { name: 'Projektets rekvisitter' }).boundingBox())!.width
    if (width === 1440) expect(cardWidth).toBeLessThan(listWidth / 3)
    else expect(Math.abs(cardWidth - listWidth)).toBeLessThan(2)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await page.getByRole('button', { name: 'Redigér projekt' }).click()
    await expect(page.getByLabel('Navn', { exact: true })).toHaveValue(`Forestilling ${width}`)
    await expect(page.getByLabel('Beskrivelse')).toHaveValue('En forestilling')
    await page.getByLabel('Navn', { exact: true }).fill(`Rettet forestilling ${width}`)
    await page.getByLabel('Beskrivelse').fill('Opdateret beskrivelse')
    await page.getByRole('button', { name: 'Gem ændringer' }).click()
    await expect(page.getByText('Projektet er opdateret.')).toBeVisible()
    await expect(page.getByText('Opdateret beskrivelse', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Tilbage til projekter' }).click()
    await page.reload()
    await expect(page.getByRole('heading', { name: `Rettet forestilling ${width}` })).toBeVisible()
    await page.getByRole('button', { name: `Se projekt Rettet forestilling ${width}` }).click()
    await expect(page.getByText('Rejsens træstol', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Redigér projekt' }).click()
    await expect(page.getByLabel('Beskrivelse')).toHaveValue('Opdateret beskrivelse')
    await page.getByRole('button', { name: 'Annuller', exact: true }).click()
    await page.getByRole('button', { name: 'Afslut projekt', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Afslut projekt?' })
    await expect(dialog).toContainText('kan stadig redigeres')
    await dialog.getByRole('button', { name: 'Annuller' }).click()
    await expect(page.getByRole('heading', { name: `Rettet forestilling ${width}` })).toBeVisible()
    await page.getByRole('button', { name: 'Afslut projekt', exact: true }).click()
    await dialog.getByRole('button', { name: 'Afslut projekt' }).click()
    await expect(page.getByText('Projektet er afsluttet.')).toBeVisible()
    await expect(page.getByRole('heading', { name: `Rettet forestilling ${width}` })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Afslut projekt', exact: true })).toHaveCount(0)
    await page.getByRole('button', { name: 'Tilbage til projekter' }).click()
    await expect(page.getByRole('button', { name: 'Afsluttede projekter' })).toHaveAttribute('aria-pressed', 'true')
    await page.reload()
    await page.getByRole('button', { name: 'Afsluttede projekter' }).click()
    await expect(page.getByRole('heading', { name: `Rettet forestilling ${width}` })).toBeVisible()
    await page.getByRole('button', { name: `Se projekt Rettet forestilling ${width}` }).click()
    await expect(page.getByRole('heading', { name: `Rettet forestilling ${width}` })).toBeVisible()
    await page.getByRole('button', { name: 'Redigér projekt' }).click()
    await expect(page.getByLabel('Beskrivelse')).toHaveValue('Opdateret beskrivelse')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  })
}

test('a prop manager adds a prop from its detail page', async ({ page }) => {
  await page.goto(`${baseUrl}/login`)
  await page.getByLabel('Brugernavn').fill('journey.manager')
  await page.getByLabel('Adgangskode', { exact: true }).fill(testPassword)
  await page.getByRole('button', { name: 'Log ind', exact: true }).click()
  await expect(page).toHaveURL(`${baseUrl}/`)
  await page.goto(`${baseUrl}/admin?tab=projects`)
  await page.getByRole('button', { name: '+ Opret projekt' }).click()
  await page.getByLabel('Navn', { exact: true }).fill('Managerprojekt')
  await page.getByLabel('Startdato', { exact: true }).fill('01.03.2027')
  await page.getByLabel('Startdato', { exact: true }).press('Tab')
  await page.getByLabel('Slutdato', { exact: true }).fill('15.04.2027')
  await page.getByLabel('Slutdato', { exact: true }).press('Tab')
  await page.getByRole('button', { name: 'Opret projekt', exact: true }).click()
  await expect(page.getByText('Projektet er oprettet.')).toBeVisible()
  await page.getByRole('button', { name: 'Egne rekvisitter', exact: true }).click()
  await page.getByRole('button', { name: 'Åbn rekvisit Rejsens træstol' }).click()
  await page.getByLabel('Vælg aktivt projekt').selectOption({ label: 'Managerprojekt (1.3.2027 – 15.4.2027)' })
  await expect(page.getByRole('button', { name: 'Tilføj til rekvisitliste' })).toBeEnabled()
  await page.getByRole('button', { name: 'Tilføj til rekvisitliste' }).click()
  await expect(page.getByText('Rekvisitten er tilføjet til projektets rekvisitliste.')).toBeVisible()
  await page.getByRole('button', { name: 'Projekter', exact: true }).click()
  await page.getByRole('button', { name: 'Se projekt Managerprojekt' }).click()
  await page.getByRole('list', { name: 'Projektets rekvisitter' }).getByRole('button', { name: 'Åbn rekvisit Rejsens træstol' }).click()
  await expect(page.getByRole('heading', { name: 'Rejsens træstol' })).toBeVisible()
})
