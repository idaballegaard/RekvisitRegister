import { expect, test } from '@playwright/test'

function propDetail(pendingLoanPeriods: { startDate: string; endDate: string }[] = []) {
  return { prop: {
    id: '0123456789abcdef01234567',
    name: 'Stol',
    description: '',
    imageIds: [],
    dimensions: { height: 1, width: 1, depth: 1, unit: 'cm' },
    quantity: 1,
    colour: '',
    historicalPeriod: '',
    condition: '',
    tags: [],
    placement: '',
    storageLocation: { address: 'Teatergade 2', postalCode: '6700', city: 'Esbjerg' },
    association: { id: 'abcdef0123456789abcdef01', name: 'Teater', contactPerson: null },
    occupiedPeriods: [],
    pendingLoanPeriods,
  } }
}

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-01T12:00:00Z') })
  await page.addInitScript(() => {
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
  })
  await page.route('**/api/auth/me', (route) => route.fulfill({
    json: { user: {
      userId: '0123456789abcdef01234567',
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
  await page.route('**/api/props/0123456789abcdef01234567', (route) => route.fulfill({
    json: propDetail(),
  }))
  await page.route('**/api/associations/current/projects', (route) => route.fulfill({
    json: { projects: [] },
  }))
  await page.goto('/props/0123456789abcdef01234567')
  await expect(page.getByRole('heading', { name: 'Stol', exact: true })).toBeVisible()
})

test('pending requests remain blocked after reload and other periods are available', async ({ page }) => {
  const pending: { startDate: string; endDate: string }[] = []
  await page.unroute('**/api/props/0123456789abcdef01234567')
  await page.route('**/api/props/0123456789abcdef01234567', (route) => route.fulfill({
    json: propDetail(pending),
  }))
  let requests = 0
  await page.route('**/api/props/0123456789abcdef01234567/loans', (route) => {
    requests++
    const body = route.request().postDataJSON() as { startDate: string; endDate: string }
    pending.push({ startDate: body.startDate, endDate: body.endDate })
    return route.fulfill({
      status: 201,
      json: { message: 'Låneanmodningen er sendt.', loan: {
        id: 'abcdef0123456789abcdef01', ...body, status: 'Afventer svar',
      } },
    })
  })
  const from = page.getByLabel('Fra dato', { exact: true })
  const to = page.getByLabel('Til dato', { exact: true })
  await from.fill('10.12.2026')
  await from.press('Tab')
  await to.fill('12.12.2026')
  await to.press('Tab')
  await page.getByRole('button', { name: 'Anmod om lån' }).click()
  await expect(page.getByText('Din låneanmodning er sendt til foreningen.')).toBeVisible()
  await page.getByRole('button', { name: 'Send en ny låneanmodning' }).click()
  await expect(from).toHaveValue('')
  await expect(page.getByText('Din forenings ventende låneanmodninger')).toBeVisible()
  await page.reload()
  await expect(page.getByText('Din forenings ventende låneanmodninger')).toBeVisible()
  await from.fill('12.12.2026')
  await from.press('Tab')
  await to.fill('13.12.2026')
  await to.press('Tab')
  await expect(page.getByText('Din forening har allerede en ventende låneanmodning, der overlapper den valgte periode.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Anmod om lån' })).toBeDisabled()
  expect(requests).toBe(1)
  await from.fill('13.12.2026')
  await from.press('Tab')
  await to.fill('14.12.2026')
  await to.press('Tab')
  await expect(page.getByRole('button', { name: 'Anmod om lån' })).toBeEnabled()
  await page.getByRole('button', { name: 'Anmod om lån' }).click()
  await expect(page.getByText('Din låneanmodning er sendt til foreningen.')).toBeVisible()
  expect(requests).toBe(2)
  expect(pending).toEqual([
    { startDate: '2026-12-10', endDate: '2026-12-12' },
    { startDate: '2026-12-13', endDate: '2026-12-14' },
  ])
})

test('refreshes changed availability after a conflicting loan request', async ({ page }) => {
  await page.unroute('**/api/props/0123456789abcdef01234567')
  let detailRequests = 0
  await page.route('**/api/props/0123456789abcdef01234567', (route) => {
    detailRequests++
    return route.fulfill({ json: { prop: {
      ...propDetail().prop,
      occupiedPeriods: [{
        id: 'aaaaaaaaaaaaaaaaaaaaaaaa',
        type: 'reservation',
        startDate: '2026-12-11',
        endDate: '2026-12-12',
      }],
    } } })
  })
  await page.route('**/api/props/0123456789abcdef01234567/loans', (route) => route.fulfill({
    status: 409, json: { error: 'Rekvisitten er allerede reserveret i den valgte periode.' },
  }))
  const from = page.getByLabel('Fra dato', { exact: true })
  const to = page.getByLabel('Til dato', { exact: true })
  await from.fill('10.12.2026')
  await from.press('Tab')
  await to.fill('12.12.2026')
  await to.press('Tab')
  await page.getByLabel('Besked til ejerforeningen').fill('Min besked')
  await page.getByRole('button', { name: 'Anmod om lån' }).click()
  await expect(page.getByRole('alert')).toContainText('Perioderne er opdateret')
  expect(detailRequests).toBe(1)
  await expect(page.getByText('11. december 2026 – 12. december 2026')).toBeVisible()
  await expect(page.getByLabel('Besked til ejerforeningen')).toHaveValue('Min besked')
  await expect(from).toHaveValue('10.12.2026')
  await expect(to).toHaveValue('12.12.2026')
  await expect(page.getByRole('button', { name: 'Anmod om lån' })).toBeDisabled()
  await to.fill('10.12.2026')
  await to.press('Tab')
  await expect(page.getByRole('button', { name: 'Anmod om lån' })).toBeEnabled()
})

test.describe('Danish midnight in a different browser timezone', () => {
  test.use({ timezoneId: 'America/Los_Angeles' })

  test('updates date limits while the page remains open and preserves entered dates', async ({ page }) => {
    await page.clock.setSystemTime(new Date('2026-12-01T22:59:50Z'))
    await page.reload()
    const from = page.getByLabel('Fra dato', { exact: true })
    const to = page.getByLabel('Til dato', { exact: true })
    await from.fill('01.12.2026')
    await from.press('Tab')
    await to.fill('01.12.2026')
    await to.press('Tab')
    await page.getByLabel('Besked til ejerforeningen').fill('Min besked')
    await expect(page.getByRole('button', { name: 'Anmod om lån' })).toBeEnabled()

    await page.clock.fastForward('00:20')
    await expect(page.getByRole('button', { name: 'Anmod om lån' })).toBeDisabled()
    await expect(from).toHaveValue('01.12.2026')
    await expect(to).toHaveValue('01.12.2026')
    await expect(from).toHaveAttribute('aria-invalid', 'true')
    await expect(page.getByLabel('Besked til ejerforeningen')).toHaveValue('Min besked')
    await from.fill('02.12.2026')
    await from.press('Tab')
    await to.fill('02.12.2026')
    await to.press('Tab')
    await expect(page.getByRole('button', { name: 'Anmod om lån' })).toBeEnabled()
    await page.getByRole('button', { name: 'Åbn kalender for fra dato' }).click()
    const calendar = page.getByRole('group', { name: 'Vælg fra dato' })
    await expect(calendar.locator('[aria-label="1. december 2026"]')).toHaveClass(/flatpickr-disabled/)
    await expect(calendar.locator('[aria-label="2. december 2026"]')).not.toHaveClass(/flatpickr-disabled/)
    await expect(calendar.locator('[aria-label="2. december 2026"]')).toHaveAttribute('aria-current', 'date')
    await expect(calendar.locator('[aria-label="1. december 2026"]')).not.toHaveAttribute('aria-current')
  })

  test('updates the date limit when a background tab regains focus', async ({ page }) => {
    await page.clock.setSystemTime(new Date('2026-12-01T22:59:00Z'))
    await page.reload()
    const from = page.getByLabel('Fra dato', { exact: true })
    await from.fill('01.12.2026')
    await from.press('Tab')
    await page.clock.setSystemTime(new Date('2026-12-01T23:01:00Z'))
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await expect(from).toHaveAttribute('aria-invalid', 'true')
  })
})

for (const width of [1440, 390, 320]) {
  test(`calendar selects dates and respects the minimum at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    const from = page.getByLabel('Fra dato', { exact: true })
    const to = page.getByLabel('Til dato', { exact: true })
    await page.getByRole('button', { name: 'Åbn kalender for fra dato' }).click()
    const calendar = page.getByRole('group', { name: 'Vælg fra dato' })
    await expect(calendar).toBeVisible()
    const box = await calendar.boundingBox()
    expect(box).not.toBeNull()
    expect(box!.width).toBe(220)
    expect(box!.x).toBeGreaterThanOrEqual(0)
    expect(box!.x + box!.width).toBeLessThanOrEqual(width)
    const dayBox = await calendar.locator('[aria-label="10. december 2026"]').boundingBox()
    expect(dayBox).not.toBeNull()
    expect(dayBox!.height).toBe(28)
    await calendar.locator('[aria-label="10. december 2026"]').click()
    await expect(from).toHaveValue('10.12.2026')

    await page.getByRole('button', { name: 'Åbn kalender for til dato' }).click()
    const endCalendar = page.getByRole('group', { name: 'Vælg til dato' })
    const endBox = await endCalendar.boundingBox()
    expect(endBox).not.toBeNull()
    expect(endBox!.width).toBe(220)
    expect(endBox!.x).toBeGreaterThanOrEqual(0)
    expect(endBox!.x + endBox!.width).toBeLessThanOrEqual(width)
    await expect(endCalendar.locator('[aria-label="9. december 2026"]'))
      .toHaveClass(/flatpickr-disabled/)
    await endCalendar.locator('[aria-label="12. december 2026"]').click()
    await expect(to).toHaveValue('12.12.2026')
    await expect(page.getByRole('button', { name: 'Anmod om lån' })).toBeEnabled()

    await from.fill('15.12.2026')
    await from.press('Tab')
    await expect(to).toHaveValue('')
    await expect(page.getByRole('alert')).toContainText('Vælg en dato')
    await expect(page.getByRole('button', { name: 'Anmod om lån' })).toBeDisabled()
  })
}

test('calendar supports keyboard selection and Escape', async ({ page }) => {
  const from = page.getByLabel('Fra dato', { exact: true })
  await page.getByRole('button', { name: 'Åbn kalender for fra dato' }).click()
  const calendar = page.getByRole('group', { name: 'Vælg fra dato' })
  await expect(calendar).toBeVisible()
  await calendar.locator('[aria-label="10. december 2026"]').focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await expect(from).toHaveValue('11.12.2026')
  await from.focus()
  await page.keyboard.press('Escape')
  await expect(calendar).toBeHidden()
})

test('invalid manual dates remain visible with an error and cannot be submitted', async ({ page }) => {
  const from = page.getByLabel('Fra dato', { exact: true })
  const to = page.getByLabel('Til dato', { exact: true })
  await from.fill('31.02.2027')
  await from.press('Tab')
  await expect(from).toHaveValue('31.02.2027')
  await expect(from).toHaveAttribute('aria-invalid', 'true')
  await expect(page.getByRole('alert')).toHaveText('Indtast en gyldig dato som dd.mm.åååå.')

  await from.fill('30.11.2026')
  await from.press('Enter')
  await expect(from).toHaveValue('30.11.2026')
  await expect(page.getByRole('alert')).toHaveText('Datoen ligger før den tidligst mulige dato.')

  await from.fill('10.12.2026')
  await from.press('Tab')
  await expect(from).not.toHaveAttribute('aria-invalid')
  await to.fill('09.12.2026')
  await to.press('Tab')
  await expect(to).toHaveValue('09.12.2026')
  await expect(page.getByRole('alert')).toHaveText('Datoen ligger før den tidligst mulige dato.')
  await expect(page.getByRole('button', { name: 'Anmod om lån' })).toBeDisabled()
  await to.fill('12.12.2026')
  await to.press('Tab')
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Anmod om lån' })).toBeEnabled()
  await from.fill('10.12.202')
  await expect(page.getByRole('button', { name: 'Anmod om lån' })).toBeDisabled()
  await from.fill('10.12.2026')
  await from.press('Tab')
  await expect(page.getByRole('button', { name: 'Anmod om lån' })).toBeEnabled()
  await from.fill('')
  await from.press('Tab')
  await expect(page.getByRole('button', { name: 'Anmod om lån' })).toBeDisabled()
})
