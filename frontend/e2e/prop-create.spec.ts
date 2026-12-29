import { expect, test } from '@playwright/test'

test('creates a prop and opens its detail page', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-01T12:00:00Z') })
  await page.addInitScript(() => {
    sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
  })
  const locationId = '6afebf6344bf850bfc30a250'
  const propId = '6b002a5c3c49f74ff7188de8'
  const imageIds = ['1234567890abcdef12345678', 'abcdef123456789012345678']
  let created: Record<string, unknown> | undefined
  const uploads: Buffer[] = []
  await page.route('**/api/auth/me', (route) => route.fulfill({
    json: {
      user: {
        userId: '0123456789abcdef01234567', firstName: 'Ada', lastName: 'Lovelace',
        userName: 'ada', email: 'ada@example.dk', emailVerified: true,
        role: 'associationAdmin', associationId: 'fedcba9876543210fedcba98',
        associationName: 'Teater',
      },
    },
  }))
  await page.route('**/api/messages/unread-count', (route) => route.fulfill({ json: { count: 0 } }))
  await page.route('**/api/associations/current/projects', (route) => route.fulfill({ json: { projects: [] } }))
  await page.route('**/api/associations/current', (route) => route.fulfill({
    json: {
      association: {
        name: 'Teater', contactPerson: null,
        storageLocations: [{ id: locationId, address: 'Teatervej 1', postalCode: '6700', city: 'Esbjerg' }],
      },
    },
  }))
  await page.route('**/api/associations/current/props', async (route) => {
    if (route.request().method() === 'POST') {
      created = { ...route.request().postDataJSON(), id: propId }
      await route.fulfill({ status: 201, json: { prop: created } })
    } else {
      await route.fulfill({ json: { props: created ? [created] : [] } })
    }
  })
  await page.route(`**/api/associations/current/props/${propId}/images`, async (route) => {
    const body = route.request().postDataBuffer()
    if (!body) throw new Error('Billedindhold mangler')
    uploads.push(body)
    const imageId = imageIds[uploads.length - 1]
    if (!imageId) throw new Error('For mange billeduploads')
    if (created) created.imageIds = imageIds.slice(0, uploads.length)
    await route.fulfill({ status: 201, json: { imageId } })
  })
  await page.route(`**/api/associations/current/props/${propId}/images/*`, (route) => route.fulfill({
    contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>',
  }))
  await page.route(`**/api/associations/current/props/${propId}/reservations`, (route) => route.fulfill({
    json: { reservations: [] },
  }))

  await page.goto('/admin?tab=props')
  await page.getByRole('button', { name: 'Tilføj rekvisit' }).click()
  await expect(page).toHaveURL(/\/admin\/props\/new$/)
  const availability = page.getByRole('checkbox', { name: 'Tilgængelig' })
  await expect(availability).toBeChecked()
  await expect(availability).toHaveAccessibleDescription(
    'Gør rekvisitten synlig for andre foreninger, så de kan anmode om lån. Reservationer og godkendte lån afgør, om den er ledig i en bestemt periode.',
  )
  await page.getByLabel('Navn', { exact: true }).fill('En ny rekvisit')
  await page.getByLabel('Beskrivelse').fill('En beskrivelse')
  await page.getByLabel('Højde').fill('20')
  await page.getByLabel('Bredde').fill('30')
  await page.getByLabel('Dybde').fill('40')
  await page.getByRole('combobox', { name: 'Lageradresse' }).click()
  await page.getByRole('option', { name: 'Teatervej 1, 6700 Esbjerg' }).click()
  const from = page.locator('#reservation-start-date')
  const to = page.locator('#reservation-end-date')
  await page.getByRole('button', { name: 'Åbn kalender for fra dato' }).click()
  const calendar = page.getByRole('group', { name: 'Vælg fra dato' })
  await expect(calendar).toBeVisible()
  expect((await calendar.boundingBox())?.width).toBe(220)
  await calendar.locator('[aria-label="10. december 2026"]').click()
  await to.fill('12.12.2026')
  await to.press('Tab')
  await from.fill('15.12.2026')
  await from.press('Tab')
  await expect(to).toHaveValue('12.12.2026')
  await expect(to).toHaveAttribute('aria-invalid', 'true')
  await from.fill('10.12.2026')
  await from.press('Tab')
  await expect(to).not.toHaveAttribute('aria-invalid')
  await from.fill('')
  await from.press('Tab')
  await to.fill('')
  await to.press('Tab')
  const imageInput = page.getByLabel('Tilføj billeder')
  await expect(imageInput).toHaveAttribute('multiple', '')
  await expect(page.getByText('Vælg flere billeder ad gangen', { exact: false })).toBeVisible()
  await imageInput.setInputFiles([
    { name: 'rekvisit.png', mimeType: 'image/png', buffer: Buffer.from('first image') },
    { name: 'rekvisit-2.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('second image') },
  ])
  await expect(page.getByLabel('Valgte billeder')).toContainText('rekvisit.png')
  await expect(page.getByLabel('Valgte billeder')).toContainText('rekvisit-2.jpg')
  expect(uploads).toHaveLength(0)
  await page.getByRole('button', { name: 'Opret rekvisit' }).click()
  await expect(page).toHaveURL(new RegExp(`/admin/props/${propId}$`))
  await expect(page.getByRole('heading', { name: 'En ny rekvisit' })).toBeVisible()
  expect(uploads.map((file) => file.toString())).toEqual(['first image', 'second image'])
  await expect(page.getByRole('img', { name: 'Billede af En ny rekvisit' })).toBeVisible()
  await expect(page.getByText('1 / 2', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Næste' }).click()
  await expect(page.getByText('2 / 2', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Redigér' }).click()
  await expect(page.getByRole('checkbox', { name: 'Tilgængelig' })).toHaveAccessibleDescription(
    'Gør rekvisitten synlig for andre foreninger, så de kan anmode om lån. Reservationer og godkendte lån afgør, om den er ledig i en bestemt periode.',
  )
  await expect(page.getByLabel('Tilføj billede')).toBeAttached()
})
