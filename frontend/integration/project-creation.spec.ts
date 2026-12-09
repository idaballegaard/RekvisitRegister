import { expect, test, type Page } from '@playwright/test'
import { createServer, type ViteDevServer } from 'vite'
import { startLoanJourneyBackend, testPassword } from '../../backend/test-support/loan-journey.ts'

let backend: Awaited<ReturnType<typeof startLoanJourneyBackend>>
let vite: ViteDevServer
let baseUrl: string

async function selectProject(page: Page, label: string) {
  const dropdown = page.getByRole('combobox', { name: 'Vælg aktivt projekt' })
  await dropdown.click()
  await page.getByRole('option', { name: label, exact: true }).click()
  await expect(dropdown).toContainText(label)
}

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

for (const width of [1440, 824, 390, 320]) {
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
    await expect(page.getByRole('listitem').filter({ hasText: `Forestilling ${width}` }).getByRole('button')).toHaveCount(2)
    const projectNameButton = page.getByRole('heading', { name: `Forestilling ${width}` }).getByRole('button')
    if (width >= 768) {
      await projectNameButton.hover()
      await expect(projectNameButton).toHaveCSS('color', 'rgb(153, 3, 3)')
    }
    await projectNameButton.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { name: 'Rekvisitliste' })).toBeVisible()
    await expect(page.getByRole('heading', { name: `Forestilling ${width}` })).toBeVisible()
    await expect(page.getByText('En forestilling', { exact: true })).toBeVisible()
    await expect(page.getByText('1.3.2027 – 15.4.2027')).toBeVisible()
    await expect(page.getByText('Der er endnu ingen rekvisitter på projektlisten.')).toBeVisible()
    await expect(page.getByText('Rekvisitter på listen er ikke reserveret, før du reserverer dem til projektet.', { exact: false })).toBeVisible()
    await expect(page.getByText('Gå til Egne rekvisitter', { exact: false })).toBeVisible()
    await expect(page.getByRole('button', { name: '+ Tilføj rekvisit' })).toHaveCount(0)
    const section = await page.locator('section[aria-label="Projektoplysninger"]').boundingBox()
    const edit = await page.getByRole('button', { name: 'Redigér projekt' }).boundingBox()
    const complete = await page.getByRole('button', { name: 'Afslut projekt', exact: true }).boundingBox()
    const projectName = await page.getByRole('heading', { name: `Forestilling ${width}` }).boundingBox()
    expect(section && edit && complete && projectName).toBeTruthy()
    expect(Math.abs((complete!.x + complete!.width) - (section!.x + section!.width))).toBeLessThan(2)
    if (width >= 768) {
      expect(Math.abs((edit!.y + edit!.height / 2) - (projectName!.y + projectName!.height / 2))).toBeLessThan(2)
      expect(Math.abs((complete!.y + complete!.height / 2) - (projectName!.y + projectName!.height / 2))).toBeLessThan(2)
    } else {
      expect(edit!.y).toBeGreaterThanOrEqual(projectName!.y + projectName!.height)
    }
    const projectInfo = page.locator('section[aria-label="Projektoplysninger"] dl')
    const listSection = page.locator('section[aria-labelledby="project-list-heading"]')
    const infoBox = (await projectInfo.boundingBox())!
    const listSectionBox = (await listSection.boundingBox())!
    const listHeadingBox = (await page.getByRole('heading', { name: 'Rekvisitliste' }).boundingBox())!
    expect(listSectionBox.y - infoBox.y - infoBox.height).toBe(32)
    expect(listHeadingBox.y - listSectionBox.y).toBe(33)
    const labels = projectInfo.locator('dt')
    const values = projectInfo.locator('dd')
    for (let index = 0; index < 3; index++) {
      expect(await labels.nth(index).evaluate((element) => getComputedStyle(element).fontSize)).toBe('16px')
      expect(await values.nth(index).evaluate((element) => getComputedStyle(element).fontSize)).toBe('16px')
      const label = (await labels.nth(index).boundingBox())!
      const value = (await values.nth(index).boundingBox())!
      expect(value.y - label.y - label.height).toBe(4)
    }
    const periodLabel = (await labels.nth(0).boundingBox())!
    const statusLabel = (await labels.nth(1).boundingBox())!
    const descriptionLabel = (await labels.nth(2).boundingBox())!
    const description = (await values.nth(2).boundingBox())!
    expect(await labels.allTextContents()).toEqual(['Projektperiode', 'Status', 'Beskrivelse'])
    expect(Math.abs(periodLabel.y - statusLabel.y)).toBeLessThan(2)
    expect(statusLabel.x).toBeGreaterThan(periodLabel.x)
    expect(descriptionLabel.y).toBeGreaterThan(periodLabel.y + periodLabel.height)
    expect(Math.abs(description.width - infoBox.width)).toBeLessThan(2)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await page.getByRole('button', { name: 'Egne rekvisitter', exact: true }).click()
    await page.getByRole('button', { name: 'Åbn rekvisit Rejsens træstol' }).click()
    await expect(page.getByRole('heading', { name: 'Rejsens træstol' })).toBeVisible()
    await selectProject(page, `Forestilling ${width} (1.3.2027 – 15.4.2027)`)
    await expect(page.getByRole('button', { name: 'Tilføj til rekvisitliste' })).toBeEnabled()
    await page.getByRole('button', { name: 'Tilføj til rekvisitliste' }).click()
    await expect(page.getByText('Rekvisitten er tilføjet til projektets rekvisitliste.')).toBeVisible()
    await page.getByRole('button', { name: 'Reservér til projektet' }).click()
    await expect(page.getByText('Reserveret til projektet: 1.3.2027 – 15.4.2027')).toBeVisible()
    await page.reload()
    await selectProject(page, `Forestilling ${width} (1.3.2027 – 15.4.2027)`)
    await expect(page.getByText('Rekvisitten er allerede på projektlisten.')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await page.getByRole('button', { name: 'Projekter', exact: true }).click()
    await page.getByRole('button', { name: `Se projekt Forestilling ${width}` }).click()
    await expect(page.getByText('Reserveret til projektet', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Fjern reservation for Rejsens træstol' })).toHaveCSS('padding', '6px 16px')
    await expect(page.getByRole('button', { name: 'Fjern Rejsens træstol fra rekvisitlisten' })).toHaveCSS('min-height', '40px')
    const card = page.getByRole('list', { name: 'Projektets rekvisitter' }).getByRole('button', { name: 'Åbn rekvisit Rejsens træstol' })
    await expect(card).toContainText('En stol til scenen.')
    await expect(card).toContainText('Ejerforeningen')
    await expect(card.getByText('Ejerforeningen', { exact: true })).toHaveCSS('font-style', 'italic')
    await expect(card.getByRole('heading', { name: 'Rejsens træstol' })).toHaveCSS('font-size', '15px')
    await expect(card.getByText('En stol til scenen.')).toHaveCSS('font-size', '14px')
    await expect(page.getByText('Reserveret til projektet', { exact: true })).toHaveCSS('font-size', '14px')
    await expect(card.getByRole('img', { name: 'Intet billede af Rejsens træstol' })).toBeVisible()
    const cardWidth = (await card.boundingBox())!.width
    const listWidth = (await page.getByRole('list', { name: 'Projektets rekvisitter' }).boundingBox())!.width
    if (width >= 768) expect(cardWidth).toBeLessThan(listWidth / 2)
    else expect(Math.abs(cardWidth - listWidth)).toBeLessThan(2)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await page.getByRole('button', { name: 'Fjern reservation for Rejsens træstol' }).click()
    const reservationDialog = page.getByRole('dialog', { name: 'Fjern reservation?' })
    await expect(reservationDialog).toContainText('Rekvisitten bliver på projektlisten')
    await reservationDialog.getByRole('button', { name: 'Annuller' }).click()
    await expect(page.getByText('Reserveret til projektet', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Fjern reservation for Rejsens træstol' }).click()
    await reservationDialog.getByRole('button', { name: 'Fjern reservation' }).click()
    await expect(page.getByText('Gemt til planlægning')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Rekvisitliste' })).toBeFocused()
    await expect(card).toBeVisible()
    await page.reload()
    await page.getByRole('button', { name: `Se projekt Forestilling ${width}` }).click()
    await expect(page.getByText('Gemt til planlægning')).toBeVisible()
    await page.getByRole('button', { name: 'Reservér til projektet' }).click()
    await expect(page.getByText('Reserveret til projektet', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Fjern Rejsens træstol fra rekvisitlisten' }).click()
    const removeDialog = page.getByRole('dialog', { name: 'Fjern fra rekvisitlisten?' })
    await expect(removeDialog).toContainText('En reservation knyttet til dette projekt fjernes også')
    await removeDialog.getByRole('button', { name: 'Annuller' }).click()
    await expect(card).toBeVisible()
    await page.getByRole('button', { name: 'Fjern Rejsens træstol fra rekvisitlisten' }).click()
    await removeDialog.getByRole('button', { name: 'Fjern fra listen' }).click()
    await expect(page.getByText('Der er endnu ingen rekvisitter på projektlisten.')).toBeVisible()
    await page.getByRole('button', { name: 'Egne rekvisitter', exact: true }).click()
    await page.getByRole('button', { name: 'Åbn rekvisit Rejsens træstol' }).click()
    await selectProject(page, `Forestilling ${width} (1.3.2027 – 15.4.2027)`)
    await expect(page.getByRole('button', { name: 'Tilføj til rekvisitliste' })).toBeEnabled()
    await page.getByRole('button', { name: 'Tilføj til rekvisitliste' }).click()
    await expect(page.getByText('Rekvisitten er tilføjet til projektets rekvisitliste.')).toBeVisible()
    await page.getByRole('button', { name: 'Projekter', exact: true }).click()
    await page.getByRole('button', { name: `Se projekt Forestilling ${width}` }).click()
    await expect(page.getByRole('button', { name: 'Fjern Rejsens træstol fra rekvisitlisten' })).toBeVisible()
    const row = page.getByRole('list', { name: 'Projektets rekvisitter' }).getByRole('listitem')
    await expect(row.getByText('Gemt til planlægning')).toBeVisible()
    const period = await row.getByText('1. mar. – 15. apr. 2027').boundingBox()
    const reserveButton = await row.getByRole('button', { name: 'Reservér til projektet' }).boundingBox()
    const status = await row.getByText('Gemt til planlægning').boundingBox()
    const removeButton = await row.getByRole('button', { name: 'Fjern Rejsens træstol fra rekvisitlisten' }).boundingBox()
    expect(period && reserveButton && status && removeButton).toBeTruthy()
    expect(reserveButton!.x).toBeGreaterThan(period!.x)
    expect(removeButton!.x).toBeGreaterThan(status!.x)
    if (width >= 768) {
      const prop = (await row.getByRole('button', { name: 'Åbn rekvisit Rejsens træstol' }).boundingBox())!
      expect(period!.x).toBeGreaterThanOrEqual(prop.x + prop.width)
      expect(status!.x).toBeGreaterThanOrEqual(period!.x + period!.width)
      expect(reserveButton!.x).toBeGreaterThanOrEqual(status!.x + status!.width)
      expect(period!.y).toBeLessThan(prop.y + prop.height)
      const guide = listSection.getByText('Gå til Egne rekvisitter', { exact: false })
      const header = listSection.locator('[aria-hidden="true"]').first()
      const guideBox = (await guide.boundingBox())!
      const headerBox = (await header.boundingBox())!
      expect(headerBox.y - guideBox.y - guideBox.height).toBe(32)
      expect(guideBox.width).toBeLessThanOrEqual(700)
    } else {
      await expect(row.getByText('Projektperiode')).toBeVisible()
      expect(status!.y).toBeGreaterThan(period!.y)
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    expect(removeButton!.y).toBeGreaterThan(reserveButton!.y)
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
    await page.getByRole('heading', { name: `Rettet forestilling ${width}` }).getByRole('button').click()
    await expect(page.getByText('Rejsens træstol', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Redigér projekt' }).click()
    await expect(page.getByLabel('Beskrivelse')).toHaveValue('Opdateret beskrivelse')
    await page.getByRole('button', { name: 'Annuller', exact: true }).click()
    await page.getByRole('button', { name: 'Reservér til projektet' }).click()
    await expect(page.getByText('Reserveret til projektet', { exact: true })).toBeVisible()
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
    await page.getByRole('button', { name: 'Fjern reservation for Rejsens træstol' }).click()
    await reservationDialog.getByRole('button', { name: 'Fjern reservation' }).click()
    await expect(page.getByText('Gemt til planlægning')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Reservér til projektet' })).toHaveCount(0)
    await page.getByRole('button', { name: 'Tilbage til projekter' }).click()
    await expect(page.getByRole('button', { name: 'Afsluttede projekter' })).toHaveAttribute('aria-pressed', 'true')
    await page.reload()
    await page.getByRole('button', { name: 'Afsluttede projekter' }).click()
    await expect(page.getByRole('heading', { name: `Rettet forestilling ${width}` })).toBeVisible()
    await page.getByRole('button', { name: `Se projekt Rettet forestilling ${width}` }).click()
    await expect(page.getByRole('heading', { name: `Rettet forestilling ${width}` })).toBeVisible()
    await page.getByRole('button', { name: 'Genaktivér projekt' }).click()
    const reactivateDialog = page.getByRole('dialog', { name: 'Genaktivér projekt?' })
    await expect(reactivateDialog).toContainText('Projektperioden ændres ikke')
    await reactivateDialog.getByRole('button', { name: 'Annuller' }).click()
    await page.getByRole('button', { name: 'Genaktivér projekt' }).click()
    await reactivateDialog.getByRole('button', { name: 'Genaktivér projekt' }).click()
    await expect(page.getByText('Projektet er genaktiveret.')).toBeVisible()
    await expect(page.getByText('Gemt til planlægning')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Reservér til projektet' })).toBeVisible()
    await page.getByRole('button', { name: 'Redigér projekt' }).click()
    await expect(page.getByLabel('Beskrivelse')).toHaveValue('Opdateret beskrivelse')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await page.getByRole('button', { name: 'Annuller', exact: true }).click()
    await page.getByRole('button', { name: 'Tilbage til projekter' }).click()
    await expect(page.getByRole('button', { name: 'Aktive projekter' })).toHaveAttribute('aria-pressed', 'true')
    await page.reload()
    await expect(page.getByRole('heading', { name: `Rettet forestilling ${width}` })).toBeVisible()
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
  await selectProject(page, 'Managerprojekt (1.3.2027 – 15.4.2027)')
  await expect(page.getByRole('button', { name: 'Tilføj til rekvisitliste' })).toBeEnabled()
  await page.getByRole('button', { name: 'Tilføj til rekvisitliste' }).click()
  await expect(page.getByText('Rekvisitten er tilføjet til projektets rekvisitliste.')).toBeVisible()
  await page.getByRole('button', { name: 'Projekter', exact: true }).click()
  await page.getByRole('button', { name: 'Se projekt Managerprojekt' }).click()
  await page.getByRole('button', { name: 'Reservér til projektet' }).click()
  await expect(page.getByText('Reserveret til projektet', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Fjern Rejsens træstol fra rekvisitlisten' }).click()
  await page.getByRole('dialog', { name: 'Fjern fra rekvisitlisten?' }).getByRole('button', { name: 'Fjern fra listen' }).click()
  await expect(page.getByText('Der er endnu ingen rekvisitter på projektlisten.')).toBeVisible()
  await page.getByRole('button', { name: 'Egne rekvisitter', exact: true }).click()
  await page.getByRole('button', { name: 'Åbn rekvisit Rejsens træstol' }).click()
  await selectProject(page, 'Managerprojekt (1.3.2027 – 15.4.2027)')
  await expect(page.getByRole('button', { name: 'Tilføj til rekvisitliste' })).toBeEnabled()
  await page.getByRole('button', { name: 'Tilføj til rekvisitliste' }).click()
  await expect(page.getByText('Rekvisitten er tilføjet til projektets rekvisitliste.')).toBeVisible()
  await page.getByRole('button', { name: 'Projekter', exact: true }).click()
  await page.getByRole('button', { name: 'Se projekt Managerprojekt' }).click()
  await page.getByRole('list', { name: 'Projektets rekvisitter' }).getByRole('button', { name: 'Åbn rekvisit Rejsens træstol' }).click()
  await expect(page.getByRole('heading', { name: 'Rejsens træstol' })).toBeVisible()
})

test('a project-linked loan is shown as an external prop and survives removal', async ({ page }) => {
  await page.goto(`${baseUrl}/login`)
  await page.getByLabel('Brugernavn').fill('journey.borrower')
  await page.getByLabel('Adgangskode', { exact: true }).fill(testPassword)
  await page.getByRole('button', { name: 'Log ind', exact: true }).click()
  await expect(page).toHaveURL(`${baseUrl}/`)
  const result = await page.evaluate(async (propId) => {
    const token = sessionStorage.getItem('rekvisit-register.access-token')
    if (!token) throw new Error('Testbrugeren mangler login.')
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
    const projectResponse = await fetch('/api/associations/current/projects', {
      method: 'POST', headers, body: JSON.stringify({ name: 'Låneprojekt', description: '', startDate: '2098-01-01', endDate: '2098-01-02' }),
    })
    if (!projectResponse.ok) throw new Error(`Projektet kunne ikke oprettes: ${projectResponse.status}`)
    const { project } = await projectResponse.json() as { project: { id: string } }
    const loanResponse = await fetch(`/api/props/${propId}/loans`, {
      method: 'POST', headers, body: JSON.stringify({ projectId: project.id, startDate: '2099-01-01', endDate: '2099-01-02' }),
    })
    if (!loanResponse.ok) throw new Error(`Lånet kunne ikke oprettes: ${loanResponse.status}`)
    return await loanResponse.json() as { loan: { id: string } }
  }, backend.propId)
  await page.goto(`${baseUrl}/admin?tab=projects`)
  await page.getByRole('button', { name: 'Se projekt Låneprojekt' }).click()
  const row = page.getByRole('list', { name: 'Projektets rekvisitter' }).getByRole('listitem')
  await expect(row).toContainText('Ejerforeningen')
  await expect(row).toContainText('Lån anmodet')
  await expect(row.getByRole('button', { name: 'Reservér til projektet' })).toHaveCount(0)
  await row.getByRole('button', { name: 'Fjern Rejsens træstol fra rekvisitlisten' }).click()
  const dialog = page.getByRole('dialog', { name: 'Fjern fra rekvisitlisten?' })
  await expect(dialog).toContainText('låneanmodningen eller lånet fortsætter')
  await dialog.getByRole('button', { name: 'Fjern fra listen' }).click()
  await expect(page.getByText('Der er endnu ingen rekvisitter på projektlisten.')).toBeVisible()
  const loan = await page.evaluate(async (loanId) => {
    const token = sessionStorage.getItem('rekvisit-register.access-token')
    const response = await fetch(`/api/associations/current/loans/${loanId}`, { headers: { Authorization: `Bearer ${token}` } })
    if (!response.ok) throw new Error(`Lånet kunne ikke hentes: ${response.status}`)
    return await response.json() as { loan: { status: string } }
  }, result.loan.id)
  expect(loan.loan.status).toBe('Afventer svar')
})
