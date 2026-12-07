import { expect, test } from '@playwright/test'

for (const width of [1440, 390]) {
  test(`association overview displays linked data at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.addInitScript(() => sessionStorage.setItem('rekvisit-register.access-token', 'test-token'))
    await page.route('**/api/auth/me', (route) => route.fulfill({ json: { user: {
      userId: '0123456789abcdef01234567', firstName: 'Ada', lastName: 'Test',
      userName: 'ada', email: 'ada@example.dk', emailVerified: true, role: 'searchUser',
      associationId: 'abcdef0123456789abcdef01', associationName: 'Teater',
    } } }))
    await page.route('**/api/associations/overview', (route) => route.fulfill({ json: { associations: [
      { id: 'abcdef0123456789abcdef01', name: 'Teater', contactPerson: {
        name: 'Ada', email: '', phone: '+45 12345678',
      }, storageLocations: [{ id: 'aaaaaaaaaaaaaaaaaaaaaaaa', address: 'Industrivej 7', postalCode: '6740', city: 'Bramming' }], hasUnavailableContactInformation: true, hasUnavailableStorageLocations: true },
      { id: 'fedcba9876543210fedcba98', name: null, contactPerson: null, storageLocations: [], hasUnavailableContactInformation: false, hasUnavailableStorageLocations: false },
    ], currentAssociationId: 'abcdef0123456789abcdef01' } }))
    await page.goto('/associations')
    await expect(page.getByRole('heading', { name: 'Teaterforeninger' })).toBeVisible()
    await expect(page.getByText('2 foreninger')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Foreningens navn er ikke tilgængeligt' })).toBeVisible()
    await expect(page.getByText('Din forening', { exact: true })).toBeVisible()
    await expect(page.getByRole('link', { name: '+45 12345678' })).toHaveAttribute('href', 'tel:+45 12345678')
    await expect(page.getByText('Ikke tilgængelig', { exact: true })).toBeVisible()
    await expect(page.getByText('En eller flere kontaktoplysninger kunne ikke vises.')).toBeVisible()
    await expect(page.getByText('Industrivej 7')).toBeHidden()
    await expect(page.getByText('En eller flere lageradresser kunne ikke vises.')).toBeVisible()
    await page.getByText('Lageradresser', { exact: true }).click()
    await expect(page.getByText('Industrivej 7')).toBeVisible()
    await page.getByText('Lageradresser (0)').click()
    await expect(page.getByText('Ingen lageradresser oplyst.')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    if (width < 700) await page.getByRole('button', { name: 'Åbn menu' }).click()
    await expect(page.getByRole('link', { name: 'Teaterforeninger' })).toHaveAttribute('aria-current', 'page')
    await expect(page.getByRole('link', { name: 'Find din forening' })).toHaveAttribute('href', '/associations')
  })
}
