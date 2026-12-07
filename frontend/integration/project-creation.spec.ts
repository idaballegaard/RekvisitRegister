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
    await page.getByRole('button', { name: `Redigér projekt Forestilling ${width}` }).click()
    await expect(page.getByLabel('Navn', { exact: true })).toHaveValue(`Forestilling ${width}`)
    await expect(page.getByLabel('Beskrivelse')).toHaveValue('En forestilling')
    await page.getByLabel('Navn', { exact: true }).fill(`Rettet forestilling ${width}`)
    await page.getByLabel('Beskrivelse').fill('Opdateret beskrivelse')
    await page.getByRole('button', { name: 'Gem ændringer' }).click()
    await expect(page.getByText('Projektet er opdateret.')).toBeVisible()
    await page.reload()
    await expect(page.getByRole('heading', { name: `Rettet forestilling ${width}` })).toBeVisible()
    await page.getByRole('button', { name: `Redigér projekt Rettet forestilling ${width}` }).click()
    await expect(page.getByLabel('Beskrivelse')).toHaveValue('Opdateret beskrivelse')
    await page.getByRole('button', { name: 'Annuller', exact: true }).click()
    await page.getByRole('button', { name: `Afslut projekt Rettet forestilling ${width}` }).click()
    const dialog = page.getByRole('dialog', { name: 'Afslut projekt?' })
    await expect(dialog).toContainText('kan stadig redigeres')
    await dialog.getByRole('button', { name: 'Annuller' }).click()
    await expect(page.getByRole('heading', { name: `Rettet forestilling ${width}` })).toBeVisible()
    await page.getByRole('button', { name: `Afslut projekt Rettet forestilling ${width}` }).click()
    await dialog.getByRole('button', { name: 'Afslut projekt' }).click()
    await expect(page.getByText('Projektet er afsluttet.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Afsluttede projekter' })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('heading', { name: `Rettet forestilling ${width}` })).toBeVisible()
    await expect(page.getByRole('button', { name: `Afslut projekt Rettet forestilling ${width}` })).toHaveCount(0)
    await page.reload()
    await page.getByRole('button', { name: 'Afsluttede projekter' }).click()
    await expect(page.getByRole('heading', { name: `Rettet forestilling ${width}` })).toBeVisible()
    await page.getByRole('button', { name: `Redigér projekt Rettet forestilling ${width}` }).click()
    await expect(page.getByLabel('Beskrivelse')).toHaveValue('Opdateret beskrivelse')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  })
}
