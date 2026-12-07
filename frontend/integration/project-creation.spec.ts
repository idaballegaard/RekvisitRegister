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
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  })
}
