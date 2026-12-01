import { expect, test } from '@playwright/test'

const associationName = 'Esbjerg Amatør Teater Skarntyden'

for (const width of [1440, 800, 390]) {
  test(`search filters keep their spacing with a long association name at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.addInitScript(() => {
      sessionStorage.setItem('rekvisit-register.access-token', 'test-token')
    })
    await page.route('**/api/associations', (route) => route.fulfill({
      json: { associations: [{ id: 'fedcba9876543210fedcba98', name: associationName }] },
    }))
    await page.goto('/')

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
