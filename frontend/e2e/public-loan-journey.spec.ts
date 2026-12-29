import { expect, test, type Page } from '@playwright/test'

const propId = '0123456789abcdef01234567'
const association = { id: 'abcdef0123456789abcdef01', name: 'Skarntyden' }
const prop = {
  id: propId,
  name: 'Træstol',
  description: 'En stol til scenen.',
  imageIds: [],
  dimensions: { height: 90, width: 45, depth: 45, unit: 'cm' },
  quantity: 1,
  colour: 'Brun',
  historicalPeriod: '',
  condition: '',
  tags: [],
  placement: 'Ved reolen',
  storageLocation: { address: 'Teatergade 2', postalCode: '6700', city: 'Esbjerg' },
  association: {
    ...association,
    contactPerson: { name: 'Signe', email: 'signe@example.dk', phone: '+4512345678' },
  },
  occupiedPeriods: [] as { id: string; type: 'reservation' | 'loan'; startDate: string; endDate: string }[],
  pendingLoanPeriods: [] as { startDate: string; endDate: string }[],
}

async function setupSearch(page: Page): Promise<void> {
  await page.clock.install({ time: new Date('2026-12-01T12:00:00Z') })
  await page.addInitScript(() => {
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
  })
  await page.route('**/api/auth/me', (route) => route.fulfill({
    json: { user: {
      userId: '0123456789abcdef01234568',
      firstName: 'Ada',
      lastName: 'Lovelace',
      userName: 'ada',
      email: 'ada@example.dk',
      emailVerified: true,
      role: 'associationAdmin',
      associationId: 'fedcba9876543210fedcba98',
      associationName: 'Låner',
    } },
  }))
  await page.route('**/api/associations', (route) => route.fulfill({ json: { associations: [association] } }))
  await page.route('**/api/associations/current/projects', (route) => route.fulfill({ json: { projects: [] } }))
  await page.route('**/api/props/recent', (route) => route.fulfill({ json: { results: [] } }))
  await page.route('**/api/props/search?*', (route) => route.fulfill({
    json: { results: [{
      id: propId, name: prop.name, description: prop.description, imageIds: [], association,
    }] },
  }))
}

async function searchAndOpen(page: Page): Promise<void> {
  await page.goto('/')
  await page.getByLabel('Hvad leder du efter?').fill('stol')
  await page.getByRole('button', { name: 'Søg', exact: true }).click()
  await expect(page.getByText('1 rekvisit fundet')).toBeVisible()
  await page.getByRole('button', { name: 'Åbn rekvisit Træstol' }).click()
  await expect(page).toHaveURL(new RegExp(`/props/${propId}$`))
}

async function fillLoan(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Åbn kalender for fra dato' }).click()
  await page.getByRole('group', { name: 'Vælg fra dato' })
    .locator('[aria-label="10. december 2026"]').click()
  await page.getByRole('button', { name: 'Åbn kalender for til dato' }).click()
  await page.getByRole('group', { name: 'Vælg til dato' })
    .locator('[aria-label="12. december 2026"]').click()
  await page.getByLabel('Besked til ejerforeningen').fill('Til vores forestilling')
}

async function loginForNavigationTest(page: Page): Promise<void> {
  await setupSearch(page)
  await page.route('**/api/auth/login', (route) => route.fulfill({
    json: {
      tokenType: 'Bearer', expiresIn: 3600, accessToken: 'login-token',
      user: {
        userId: '0123456789abcdef01234568', firstName: 'Ada', lastName: 'Lovelace',
        userName: 'ada', role: 'associationAdmin', associationId: 'fedcba9876543210fedcba98',
      },
    },
  }))
  await page.route('**/api/associations/overview', (route) => route.fulfill({
    json: { associations: [], currentAssociationId: 'fedcba9876543210fedcba98' },
  }))
  await page.route('**/api/associations/current', (route) => route.fulfill({
    json: { association: { name: 'Låner', contactPerson: null, storageLocations: [] } },
  }))
  await page.route('**/api/messages/unread-count', (route) => route.fulfill({ json: { count: 0 } }))
  await page.route(`**/api/props/${propId}`, (route) => route.fulfill({ json: { prop } }))
  await page.goto('/login')
  await page.getByLabel('Brugernavn').fill('ada')
  await page.getByLabel('Adgangskode', { exact: true }).fill('test-password')
  await page.getByRole('button', { name: 'Log ind', exact: true }).click()
  await expect(page.getByLabel('Hvad leder du efter?')).toBeVisible()
}

async function searchWithFilters(page: Page): Promise<void> {
  await page.getByLabel('Hvad leder du efter?').fill('stol')
  await page.getByRole('combobox', { name: 'Forening' }).click()
  await page.getByRole('option', { name: 'Skarntyden' }).click()
  await page.locator('#from-date').fill('10.12.2026')
  await page.locator('#from-date').press('Tab')
  await page.locator('#to-date').fill('12.12.2026')
  await page.locator('#to-date').press('Tab')
  await page.getByRole('button', { name: 'Søg', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Åbn rekvisit Træstol' })).toBeVisible()
}

async function expectSearchCleared(page: Page): Promise<void> {
  await expect(page.getByLabel('Hvad leder du efter?')).toHaveValue('')
  await expect(page.getByRole('combobox', { name: 'Forening' })).toContainText('Alle foreninger')
  await expect(page.locator('#from-date')).toHaveValue('')
  await expect(page.locator('#to-date')).toHaveValue('')
  await expect(page.getByRole('heading', { name: 'Udforsk rekvisitter' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Åbn rekvisit Træstol' })).toHaveCount(0)
}

test('preserves search filters and results only when returning directly from a prop', async ({ page }) => {
  await loginForNavigationTest(page)
  await searchWithFilters(page)
  await page.getByRole('button', { name: 'Åbn rekvisit Træstol' }).click()
  await expect(page.getByRole('heading', { name: 'Træstol' })).toBeVisible()
  await page.getByRole('button', { name: 'Tilbage til forsiden' }).click()
  await expect(page.getByLabel('Hvad leder du efter?')).toHaveValue('stol')
  await expect(page.getByRole('combobox', { name: 'Forening' })).toContainText('Skarntyden')
  await expect(page.locator('#from-date')).toHaveValue('10.12.2026')
  await expect(page.locator('#to-date')).toHaveValue('12.12.2026')
  await expect(page.getByRole('button', { name: 'Åbn rekvisit Træstol' })).toBeVisible()

  await page.getByRole('button', { name: 'Åbn rekvisit Træstol' }).click()
  await page.getByRole('link', { name: 'Teaterforeninger' }).click()
  await expect(page.getByRole('heading', { name: 'Teaterforeninger' })).toBeVisible()
  await page.getByRole('link', { name: 'Rekvisitter', exact: true }).click()
  await expectSearchCleared(page)
})

for (const destination of ['Teaterforeninger', 'Adminpanel']) {
  test(`clears search after visiting ${destination} and going back`, async ({ page }) => {
    await loginForNavigationTest(page)
    await searchWithFilters(page)
    await page.getByRole('link', { name: destination, exact: true }).click()
    await expect(page.getByRole('heading', { name: destination, exact: true })).toBeVisible()
    await page.goBack()
    await expectSearchCleared(page)
  })
}

test('cancels a scheduled search when leaving the homepage', async ({ page }) => {
  await loginForNavigationTest(page)
  let searchRequests = 0
  await page.route('**/api/props/search?*', (route) => {
    searchRequests++
    return route.fulfill({ json: { results: [] } })
  })
  await page.getByLabel('Hvad leder du efter?').fill('stol')
  await page.getByRole('link', { name: 'Teaterforeninger' }).click()
  await expect(page.getByRole('heading', { name: 'Teaterforeninger' })).toBeVisible()
  await page.clock.runFor(1000)
  expect(searchRequests).toBe(0)
  await page.getByRole('link', { name: 'Rekvisitter', exact: true }).click()
  await expectSearchCleared(page)
  await page.clock.runFor(1000)
  expect(searchRequests).toBe(0)
})

for (const fromDetail of [false, true]) {
  test(`clears search after logout ${fromDetail ? 'from a prop' : 'from the homepage'}`, async ({ page }) => {
    await loginForNavigationTest(page)
    await searchWithFilters(page)
    if (fromDetail) {
      await page.getByRole('button', { name: 'Åbn rekvisit Træstol' }).click()
      await expect(page.getByRole('heading', { name: 'Træstol' })).toBeVisible()
    }
    await page.getByRole('button', { name: 'Profil', exact: true }).click()
    await page.getByRole('button', { name: 'Log ud' }).click()
    await expect(page.getByRole('heading', { name: 'Velkommen tilbage' })).toBeVisible()
    await page.getByLabel('Brugernavn').fill('ada')
    await page.getByLabel('Adgangskode', { exact: true }).fill('test-password')
    await page.getByRole('button', { name: 'Log ind', exact: true }).click()
    await expectSearchCleared(page)
  })
}

for (const width of [1440, 390]) {
  test(`opens and navigates full-size images at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await setupSearch(page)
    const imageIds = ['aaaaaaaaaaaaaaaaaaaaaaaa', 'bbbbbbbbbbbbbbbbbbbbbbbb']
    await page.route(`**/api/props/${propId}`, (route) => route.fulfill({ json: { prop: { ...prop, imageIds } } }))
    await page.route(`**/api/props/${propId}/images/*`, (route) => route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900"><rect width="600" height="900" fill="blue"/></svg>',
    }))
    await page.goto(`/props/${propId}`)
    const opener = page.getByRole('button', { name: 'Åbn billede 1 af Træstol i fuld visning' })
    await expect(opener.getByText('Vis billede')).toBeVisible()
    const imageButtonBox = await opener.boundingBox()
    const labelBox = await opener.getByText('Vis billede').boundingBox()
    expect(imageButtonBox).not.toBeNull()
    expect(labelBox).not.toBeNull()
    if (!imageButtonBox || !labelBox) throw new Error('Billedknappen er ikke synlig')
    expect(labelBox.y - imageButtonBox.y).toBeLessThan(imageButtonBox.height / 2)
    expect(labelBox.x + labelBox.width).toBeGreaterThan(imageButtonBox.x + imageButtonBox.width / 2)
    await opener.focus()
    await page.keyboard.press('Enter')
    const dialog = page.getByRole('dialog', { name: 'Fuld billedvisning af Træstol' })
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Luk billedvisning' })).toBeFocused()
    const firstImage = dialog.getByRole('img', { name: 'Billede 1 af Træstol' })
    await expect(firstImage).toBeVisible()
    await expect(firstImage).toHaveJSProperty('complete', true)
    const imageBox = await firstImage.boundingBox()
    expect(imageBox).not.toBeNull()
    if (!imageBox) throw new Error('Billedet er ikke synligt')
    expect(imageBox.x).toBeGreaterThanOrEqual(0)
    expect(imageBox.y).toBeGreaterThanOrEqual(0)
    expect(imageBox.x + imageBox.width).toBeLessThanOrEqual(width)
    expect(imageBox.y + imageBox.height).toBeLessThanOrEqual(800)
    await expect(dialog.getByText('Billede 1 af 2')).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Forrige billede' })).toBeDisabled()
    await page.keyboard.press('ArrowRight')
    await expect(dialog.getByRole('img', { name: 'Billede 2 af Træstol' })).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Næste billede' })).toBeDisabled()
    await dialog.getByRole('button', { name: 'Forrige billede' }).click()
    await expect(dialog.getByText('Billede 1 af 2')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(opener).toBeFocused()
    await opener.getByText('Vis billede').click()
    await dialog.getByRole('button', { name: 'Luk billedvisning' }).click()
    await expect(dialog).toBeHidden()
  })
}

test('does not offer full view without an image', async ({ page }) => {
  await setupSearch(page)
  await page.route(`**/api/props/${propId}`, (route) => route.fulfill({ json: { prop } }))
  await page.goto(`/props/${propId}`)
  await expect(page.getByRole('img', { name: 'Intet billede af Træstol' })).toBeVisible()
  await expect(page.getByRole('button', { name: /i fuld visning/ })).toHaveCount(0)
  await expect(page.getByText('Vis billede')).toHaveCount(0)
})

test('shows image errors and allows closing the full view for a single image', async ({ page }) => {
  await setupSearch(page)
  await page.route(`**/api/props/${propId}`, (route) => route.fulfill({
    json: { prop: { ...prop, imageIds: ['aaaaaaaaaaaaaaaaaaaaaaaa'] } },
  }))
  await page.route(`**/api/props/${propId}/images/*`, (route) => route.fulfill({
    status: 500, json: { error: 'Billedet kunne ikke hentes.' },
  }))
  await page.goto(`/props/${propId}`)
  await page.getByRole('button', { name: /Åbn billede 1/ }).click()
  const dialog = page.getByRole('dialog', { name: 'Fuld billedvisning af Træstol' })
  await expect(dialog.getByRole('alert')).toContainText('Billedet kunne ikke hentes.')
  await expect(dialog.getByRole('button', { name: 'Næste billede' })).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Luk billedvisning' }).click()
  await expect(dialog).toBeHidden()
})

for (const width of [1440, 390]) {
  test(`search to loan request works at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await setupSearch(page)
    await page.route(`**/api/props/${propId}`, (route) => route.fulfill({ json: { prop } }))
    const requests: unknown[] = []
    await page.route(`**/api/props/${propId}/loans`, (route) => {
      const body = route.request().postDataJSON()
      requests.push(body)
      return route.fulfill({ status: 201, json: {
        message: 'Låneanmodningen er sendt.',
        loan: { id: 'aaaaaaaaaaaaaaaaaaaaaaaa', startDate: body.startDate, endDate: body.endDate, status: 'Afventer svar' },
      } })
    })

    await searchAndOpen(page)
    await expect(page.getByRole('heading', { name: 'Træstol' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Ejerforening' })).toBeVisible()
    await expect(page.getByText('Teatergade 2, 6700 Esbjerg')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    if (width < 500) {
      const fromBox = await page.getByLabel('Fra dato', { exact: true }).boundingBox()
      const toBox = await page.getByLabel('Til dato', { exact: true }).boundingBox()
      expect(fromBox).not.toBeNull()
      expect(toBox).not.toBeNull()
      if (!fromBox || !toBox) throw new Error('Lånedatoerne er ikke synlige')
      expect(toBox.y).toBeGreaterThanOrEqual(fromBox.y + fromBox.height)
      expect(toBox.x + toBox.width).toBeLessThanOrEqual(width)
    }
    await fillLoan(page)
    await page.getByRole('button', { name: 'Anmod om lån' }).click()
    await expect(page.getByText('Din låneanmodning er sendt til foreningen.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Anmod om lån', exact: true })).toHaveCount(0)
    await expect(page.getByText('Ejerforeningen skal nu behandle anmodningen. Lånet er først aftalt, når foreningen har godkendt det.')).toBeVisible()
    await expect(page.getByText('Har du også brug for rekvisitten i en anden periode?')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Send en ny låneanmodning' })).toBeVisible()
    expect(requests).toEqual([{
      startDate: '2026-12-10', endDate: '2026-12-12', borrowerMessage: 'Til vores forestilling',
    }])

    await page.getByRole('button', { name: 'Tilbage til forsiden' }).click()
    await expect(page.getByLabel('Hvad leder du efter?')).toHaveValue('stol')
    await expect(page.getByRole('button', { name: 'Åbn rekvisit Træstol' })).toBeVisible()
  })
}

test('a detail loading error can be retried from search results', async ({ page }) => {
  await setupSearch(page)
  let detailCalls = 0
  await page.route(`**/api/props/${propId}`, (route) => {
    detailCalls++
    return detailCalls === 1
      ? route.fulfill({ status: 500, json: { error: 'Rekvisitten kunne ikke hentes.' } })
      : route.fulfill({ json: { prop } })
  })
  await searchAndOpen(page)
  await expect(page.getByRole('alert')).toContainText('Rekvisitten kunne ikke hentes.')
  await page.getByRole('button', { name: 'Prøv igen' }).click()
  await expect(page.getByRole('heading', { name: 'Træstol' })).toBeVisible()
  expect(detailCalls).toBe(2)
})

test('a rejected loan request preserves the form and can be retried', async ({ page }) => {
  await setupSearch(page)
  await page.route(`**/api/props/${propId}`, (route) => route.fulfill({ json: { prop } }))
  const requests: unknown[] = []
  await page.route(`**/api/props/${propId}/loans`, (route) => {
    const body = route.request().postDataJSON()
    requests.push(body)
    return requests.length === 1
      ? route.fulfill({ status: 500, json: { error: 'Låneanmodningen kunne ikke sendes.' } })
      : route.fulfill({ status: 201, json: {
        message: 'Låneanmodningen er sendt.',
        loan: { id: 'aaaaaaaaaaaaaaaaaaaaaaaa', startDate: body.startDate, endDate: body.endDate, status: 'Afventer svar' },
      } })
  })
  await searchAndOpen(page)
  await fillLoan(page)
  await page.getByRole('button', { name: 'Anmod om lån' }).click()
  await expect(page.getByRole('alert')).toContainText('Låneanmodningen kunne ikke sendes.')
  await expect(page.getByLabel('Fra dato', { exact: true })).toHaveValue('10.12.2026')
  await expect(page.getByLabel('Til dato', { exact: true })).toHaveValue('12.12.2026')
  await expect(page.getByLabel('Besked til ejerforeningen')).toHaveValue('Til vores forestilling')
  await page.getByRole('button', { name: 'Anmod om lån' }).click()
  await expect(page.getByText('Din låneanmodning er sendt til foreningen.')).toBeVisible()
  expect(requests).toHaveLength(2)
  expect(requests[1]).toEqual(requests[0])
})

test('a newly occupied period is refreshed and another period can be requested', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 })
  await setupSearch(page)
  let detailCalls = 0
  await page.route(`**/api/props/${propId}`, (route) => {
    detailCalls++
    return route.fulfill({ json: { prop: {
      ...prop,
      occupiedPeriods: detailCalls === 1 ? [] : [{
        id: 'bbbbbbbbbbbbbbbbbbbbbbbb', type: 'reservation',
        startDate: '2026-12-11', endDate: '2026-12-13',
      }],
    } } })
  })
  const requests: { startDate: string; endDate: string; borrowerMessage: string }[] = []
  await page.route(`**/api/props/${propId}/loans`, (route) => {
    const body = route.request().postDataJSON()
    requests.push(body)
    return requests.length === 1
      ? route.fulfill({ status: 409, json: { error: 'Rekvisitten er allerede reserveret i den valgte periode.' } })
      : route.fulfill({ status: 201, json: {
        message: 'Låneanmodningen er sendt.',
        loan: { id: 'aaaaaaaaaaaaaaaaaaaaaaaa', startDate: body.startDate, endDate: body.endDate, status: 'Afventer svar' },
      } })
  })
  await searchAndOpen(page)
  await fillLoan(page)
  await page.getByRole('button', { name: 'Anmod om lån' }).click()
  await expect(page.getByRole('alert')).toContainText('Perioderne er opdateret')
  await expect(page.getByText('11. december 2026 – 13. december 2026')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Anmod om lån' })).toBeDisabled()
  await expect(page.getByLabel('Besked til ejerforeningen')).toHaveValue('Til vores forestilling')
  const to = page.getByLabel('Til dato', { exact: true })
  await to.fill('10.12.2026')
  await to.press('Tab')
  await page.getByRole('button', { name: 'Anmod om lån' }).click()
  await expect(page.getByText('Din låneanmodning er sendt til foreningen.')).toBeVisible()
  expect(detailCalls).toBe(2)
  expect(requests).toEqual([
    { startDate: '2026-12-10', endDate: '2026-12-12', borrowerMessage: 'Til vores forestilling' },
    { startDate: '2026-12-10', endDate: '2026-12-10', borrowerMessage: 'Til vores forestilling' },
  ])
})
