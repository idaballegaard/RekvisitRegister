import { expect, test } from '@playwright/test'

const associationId = 'fedcba9876543210fedcba98'
const names = ['Bordlampe', 'Kuffert', 'Skrivemaskine', 'Kommode', 'Træstol']
const props = names.map((name, index) => ({
  id: `6b002a5c3c49f74ff7188de${index}`,
  name,
  description: index === 0
    ? 'En længere beskrivelse, som fylder mere end én linje på kortet.'
    : 'Kort beskrivelse.',
  imageIds: [],
}))

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
  })
  await page.route('**/api/auth/me', (route) => route.fulfill({
    json: {
      user: {
        userId: '0123456789abcdef01234567',
        firstName: 'Ada',
        lastName: 'Lovelace',
        userName: 'ada',
        email: 'ada@example.dk',
        emailVerified: true,
        role: 'associationAdmin',
        associationId,
        associationName: 'Teater',
      },
    },
  }))
  await page.route('**/api/associations/current', (route) => route.fulfill({
    json: { association: { name: 'Teater', contactPerson: null, storageLocations: [] } },
  }))
  await page.route('**/api/associations/current/props', (route) => route.fulfill({
    json: {
      props: props.map((prop) => ({
        ...prop,
        storageLocationId: '6afebf6344bf850bfc30a250',
        availability: true,
        dimensions: { height: 1, width: 1, depth: 1, unit: 'cm' },
        quantity: 1,
        colour: '',
        placement: '',
        tags: [],
        condition: '',
        historicalPeriod: '',
      })),
    },
  }))
  await page.route('**/api/associations', (route) => route.fulfill({
    json: { associations: [{ id: associationId, name: 'Teater' }] },
  }))
  await page.route('**/api/props/search**', (route) => route.fulfill({
    json: {
      results: props.map((prop) => ({
        ...prop,
        association: { id: associationId, name: 'Teater' },
      })),
    },
  }))
})

for (const width of [1440, 390]) {
  test(`prop cards have equal dimensions in both lists at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/')
    await page.getByLabel('Hvad leder du efter?').fill('rekvisit')
    await page.getByRole('button', { name: 'Søg', exact: true }).click()

    const searchCards = page.getByRole('list', { name: 'Søgeresultater' }).getByRole('button')
    await expect(searchCards).toHaveCount(names.length)
    const searchSizes = await searchCards.evaluateAll((cards) => cards.map((card) => ({
      width: card.getBoundingClientRect().width,
      height: card.getBoundingClientRect().height,
    })))
    for (const size of searchSizes) expect(size).toEqual(searchSizes[0])

    await page.goto('/admin?tab=props')
    const adminCards = page.getByRole('list', { name: 'Foreningens rekvisitter' }).getByRole('button')
    await expect(adminCards).toHaveCount(names.length)
    const adminSizes = await adminCards.evaluateAll((cards) => cards.map((card) => ({
      width: card.getBoundingClientRect().width,
      height: card.getBoundingClientRect().height,
    })))
    for (const size of adminSizes) expect(size).toEqual(adminSizes[0])
    expect(adminSizes[0]).toEqual(searchSizes[0])
  })
}
