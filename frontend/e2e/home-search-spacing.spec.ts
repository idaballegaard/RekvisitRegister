import { expect, test } from '@playwright/test'

const associationName = 'Esbjerg Amatør Teater Skarntyden'

for (const width of [1440, 800, 390, 320]) {
  test(`search filters keep their spacing with a long association name at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.addInitScript(() => {
      sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
    })
    await page.route('**/api/associations', (route) => route.fulfill({
      json: { associations: [{ id: 'fedcba9876543210fedcba98', name: associationName }] },
    }))
    await page.route('**/api/props/recent', (route) => route.fulfill({ json: { results: [] } }))
    await page.goto('/')

    await expect(page.getByRole('heading', { name: 'Find rekvisitter til din næste forestilling' }))
      .toHaveCSS('font-size', width > 540 ? '40px' : '32px')
    await expect(page.locator('label[for="prop-search"]')).toHaveCSS('font-size', '24px')
    await expect(page.getByRole('heading', { name: 'Udforsk rekvisitter' })).toHaveCSS('font-size', '24px')
    const header = await page.locator('main > header').boundingBox()
    const form = await page.locator('main > form').boundingBox()
    const results = await page.locator('section[aria-labelledby="results-heading"]').boundingBox()
    if (!header || !form || !results) throw new Error('Homepage sections are not visible')
    expect(form.y - (header.y + header.height)).toBe(width >= 640 ? 40 : 32)
    expect(results.y - (form.y + form.height)).toBe(width >= 640 ? 48 : 40)
    const searchField = await page.getByLabel('Hvad leder du efter?').boundingBox()
    const searchButton = await page.getByRole('button', { name: 'Søg', exact: true }).boundingBox()
    if (!searchField || !searchButton) throw new Error('Search controls are not visible')
    expect(searchButton.height).toBe(searchField.height)
    if (width > 540) {
      expect(searchButton.y).toBe(searchField.y)
    } else {
      expect(searchButton.y).toBeGreaterThanOrEqual(searchField.y + searchField.height)
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)

    const association = page.getByRole('combobox', { name: 'Forening' })
    await expect(association).toBeEnabled()
    await association.click()
    await page.getByRole('option', { name: associationName }).click()
    await expect(association).toContainText(associationName)

    const from = page.locator('#from-date')
    const to = page.locator('#to-date')
    const boxes = await Promise.all([association.boundingBox(), from.boundingBox(), to.boundingBox()])
    expect(boxes[0]).not.toBeNull()
    expect(boxes[1]).not.toBeNull()
    expect(boxes[2]).not.toBeNull()
    const [associationBox, fromBox, toBox] = boxes
    if (!associationBox || !fromBox || !toBox) throw new Error('Search filter is not visible')

    if (width > 700) {
      expect(fromBox.x - (associationBox.x + associationBox.width)).toBeGreaterThanOrEqual(11)
      expect(toBox.x - (fromBox.x + fromBox.width)).toBeGreaterThanOrEqual(11)
    } else {
      expect(fromBox.y - (associationBox.y + associationBox.height)).toBeGreaterThanOrEqual(11)
      expect(toBox.y - (fromBox.y + fromBox.height)).toBeGreaterThanOrEqual(11)
      expect(associationBox.x + associationBox.width).toBeLessThanOrEqual(width)
    }

    await association.click()
    await expect(page.getByRole('listbox', { name: 'Forening' })).toBeVisible()
    await association.press('Escape')
    await expect(page.getByRole('listbox', { name: 'Forening' })).toHaveCount(0)
  })
}

test('search dates use the shared calendar and reset invalid edits', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-01T12:00:00Z') })
  await page.addInitScript(() => {
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
  })
  await page.route('**/api/associations', (route) => route.fulfill({ json: { associations: [] } }))
  await page.route('**/api/props/recent', (route) => route.fulfill({ json: { results: [] } }))
  const searches: string[] = []
  await page.route('**/api/props/search?*', (route) => {
    searches.push(route.request().url())
    return route.fulfill({ json: { results: [] } })
  })

  await page.goto('/')
  await page.getByLabel('Hvad leder du efter?').fill('stol')
  const from = page.locator('#from-date')
  const to = page.locator('#to-date')
  await page.getByRole('button', { name: 'Åbn kalender for fra dato' }).click()
  const calendar = page.getByRole('group', { name: 'Vælg fra dato' })
  await expect(calendar).toBeVisible()
  expect((await calendar.boundingBox())?.width).toBe(220)
  await calendar.locator('[aria-label="10. december 2026"]').click()
  await to.fill('12.12.2026')
  await to.press('Tab')
  await page.getByRole('button', { name: 'Søg', exact: true }).click()
  await expect.poll(() => searches.length).toBe(1)
  const query = new URL(searches[0]!).searchParams
  expect(query.get('fromDate')).toBe('2026-12-10')
  expect(query.get('toDate')).toBe('2026-12-12')

  await from.fill('31.02.2027')
  await page.getByRole('button', { name: 'Søg', exact: true }).click()
  await expect(from).toHaveAttribute('aria-invalid', 'true')
  expect(searches).toHaveLength(1)
  await page.getByRole('button', { name: 'Nulstil' }).click()
  await expect(from).toHaveValue('')
  await expect(to).toHaveValue('')
  await page.getByLabel('Hvad leder du efter?').fill('stol')
  await page.getByRole('button', { name: 'Søg', exact: true }).click()
  await expect.poll(() => searches.length).toBe(2)
  expect(new URL(searches[1]!).searchParams.has('fromDate')).toBe(false)
})

test('automatically searches after a pause and waits for valid date inputs', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-01T12:00:00Z') })
  await page.addInitScript(() => sessionStorage.setItem('rekvisit-register.access-token', 'test-token'))
  await page.route('**/api/associations', (route) => route.fulfill({ json: { associations: [] } }))
  await page.route('**/api/props/recent', (route) => route.fulfill({ json: { results: [] } }))
  const searches: string[] = []
  await page.route('**/api/props/search?*', (route) => {
    searches.push(route.request().url())
    return route.fulfill({ json: { results: [] } })
  })

  await page.goto('/')
  const search = page.getByLabel('Hvad leder du efter?')
  const from = page.locator('#from-date')
  const to = page.locator('#to-date')
  await search.fill('sto')
  await page.clock.runFor(400)
  await search.fill('stol')
  await page.clock.runFor(499)
  expect(searches).toHaveLength(0)
  await page.clock.runFor(1)
  await expect.poll(() => searches.length).toBe(1)
  expect(new URL(searches[0]!).searchParams.get('q')).toBe('stol')

  await from.fill('10.')
  await page.clock.runFor(600)
  expect(searches).toHaveLength(1)
  await expect(page.getByText('Søgningen afventer. Indtast gyldige fra- og til-datoer.')).toBeVisible()
  await page.getByRole('button', { name: 'Åbn kalender for fra dato' }).click()
  await page.getByRole('group', { name: 'Vælg fra dato' })
    .locator('[aria-label="10. december 2026"]').click()
  await expect(page.getByText('Søgningen afventer. Vælg både fra- og til-dato for at søge på ledighed.')).toBeVisible()
  await to.fill('01.12.2026')
  await to.press('Tab')
  await expect(page.getByText('Søgningen afventer. Til-datoen skal være samme dag som eller efter fra-datoen.')).toBeVisible()
  await page.clock.runFor(600)
  expect(searches).toHaveLength(1)
  await to.fill('12.12.2026')
  await to.press('Tab')
  await expect(page.getByText('Søgningen afventer.', { exact: false })).toHaveCount(0)
  await page.clock.runFor(500)
  await expect.poll(() => searches.length).toBe(2)
  const dates = new URL(searches[1]!).searchParams
  expect(dates.get('fromDate')).toBe('2026-12-10')
  expect(dates.get('toDate')).toBe('2026-12-12')

  await from.fill('')
  await from.press('Tab')
  await to.fill('')
  await to.press('Tab')
  await page.clock.runFor(500)
  await expect.poll(() => searches.length).toBe(3)
  expect(new URL(searches[2]!).searchParams.has('fromDate')).toBe(false)
})

test('limits search terms to 100 characters and searches at the limit', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-01T12:00:00Z') })
  await page.addInitScript(() => sessionStorage.setItem('rekvisit-register.access-token', 'test-token'))
  await page.route('**/api/associations', (route) => route.fulfill({ json: { associations: [] } }))
  await page.route('**/api/props/recent', (route) => route.fulfill({ json: { results: [] } }))
  const searches: string[] = []
  await page.route('**/api/props/search?*', (route) => {
    searches.push(route.request().url())
    return route.fulfill({ json: { results: [] } })
  })

  await page.goto('/')
  const search = page.getByRole('searchbox', { name: 'Hvad leder du efter?' })
  await expect(search).toHaveAttribute('maxlength', '100')
  await expect(search).toHaveAccessibleDescription('Søgeordet må højst være 100 tegn.')
  await expect(page.getByText('Søgeordet må højst være 100 tegn.')).toBeVisible()

  await search.fill('a'.repeat(101))
  await expect(search).toHaveValue('a'.repeat(100))
  await page.clock.runFor(500)
  await expect.poll(() => searches.length).toBe(1)
  expect(new URL(searches[0]!).searchParams.get('q')).toBe('a'.repeat(100))
})

test('recent props are shown before search and restored when reset', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('rekvisit-register.access-token', 'test-token'))
  await page.route('**/api/associations', (route) => route.fulfill({ json: { associations: [] } }))
  const recent = { id: '0123456789abcdef01234567', name: 'Ny stol', description: 'En stol', imageIds: [], association: { id: 'fedcba9876543210fedcba98', name: 'Teater' } }
  await page.route('**/api/props/recent', (route) => route.fulfill({ json: { results: [recent] } }))
  await page.route('**/api/props/search?*', (route) => route.fulfill({ json: { results: [{ ...recent, id: '1'.repeat(24), name: 'Fundet stol' }] } }))
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Udforsk rekvisitter' })).toBeVisible()
  await expect(page.getByRole('list', { name: 'Udforsk rekvisitter' }).getByRole('button', { name: 'Åbn rekvisit Ny stol' })).toBeVisible()
  await page.getByLabel('Hvad leder du efter?').fill('stol')
  await page.getByRole('button', { name: 'Søg', exact: true }).click()
  await expect(page.getByRole('list', { name: 'Søgeresultater' })).toContainText('Fundet stol')
  await expect(page.getByRole('heading', { name: 'Udforsk rekvisitter' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Nulstil' }).click()
  await expect(page.getByRole('list', { name: 'Udforsk rekvisitter' })).toContainText('Ny stol')
})
