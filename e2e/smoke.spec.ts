import { test, expect, type Page } from '@playwright/test'

/**
 * Every static route, with a heading that must render. Pages that read from
 * the contract still render their heading while loading, so these tests do
 * not depend on testnet availability.
 */
const ROUTES: { path: string; heading: RegExp }[] = [
  { path: '/', heading: /On-Chain Compliance/ },
  { path: '/vasps/', heading: /VASP Directory/ },
  { path: '/thresholds/', heading: /Threshold Configuration/ },
  { path: '/payments/', heading: /Payment Queue/ },
  { path: '/payments/new/', heading: /Submit Payment/ },
  { path: '/payments/view/?id=1', heading: /Payment #1|Loading from contract/ },
  { path: '/audit/', heading: /Audit Log/ },
  { path: '/admin/', heading: /Contract/ },
]

/** Collects uncaught exceptions thrown in the page (not caught network errors). */
function trackPageErrors(page: Page) {
  const errors: string[] = []
  page.on('pageerror', err => errors.push(err.message))
  return errors
}

for (const route of ROUTES) {
  test(`${route.path} renders its heading without page errors`, async ({ page }) => {
    const errors = trackPageErrors(page)
    const response = await page.goto(route.path)
    expect(response?.status(), 'HTTP status').toBe(200)

    await expect(page.getByText(route.heading).first()).toBeVisible()
    expect(errors, 'uncaught page errors').toEqual([])
  })
}

/** Home cards are named by their heading, not by the decorative emoji or blurb. */
const HOME_CARDS: { href: string; name: string }[] = [
  { href: '/vasps', name: 'VASP Directory' },
  { href: '/thresholds', name: 'Thresholds' },
  { href: '/payments', name: 'Payments' },
  { href: '/payments/new', name: 'Submit Payment' },
  { href: '/audit', name: 'Audit Log' },
  { href: '/admin', name: 'Contract' },
]

test('home card links have their heading as the accessible name', async ({ page }) => {
  await page.goto('/')

  const cards = page.locator('a[aria-labelledby^="home-card-"]')
  await expect(cards).toHaveCount(HOME_CARDS.length)

  for (const { href, name } of HOME_CARDS) {
    const card = page.locator(`a[href="${href}"][aria-labelledby^="home-card-"]`)
    await expect(card).toHaveAccessibleName(new RegExp(`^${name}$`))
  }

  for (const icon of await cards.locator(':scope > div').all()) {
    await expect(icon).toHaveAttribute('aria-hidden', 'true')
  }
})

test('skip link moves keyboard users to the main content', async ({ page }) => {
  await page.goto('/')
  await page.keyboard.press('Tab')
  const skipLink = page.getByRole('link', { name: /skip to content/i })
  await expect(skipLink).toBeFocused()
  await expect(skipLink).toHaveAttribute('href', '#main')
  await page.keyboard.press('Enter')
  await expect(page.locator('#main')).toBeFocused()
})

test('each route exposes a page-specific document title', async ({ page }) => {
  for (const route of ROUTES) {
    await page.goto(route.path)
    await expect(page).toHaveTitle(new RegExp(route.heading.source, 'i'))
  }
})

test('timestamps identify the time zone and expiry details show UTC ledger time', async ({ page }) => {
  const payment = ROUTES.find(route => route.path === '/payments/view/?id=1')!
  await page.goto(payment.path)
  await expect(page.getByText(/\b(?:UTC|GMT|[A-Z]{2,5}[+-]?\d*)\b/).first()).toBeVisible()
  await expect(page.getByText(/UTC.*(?:browser|local)|(?:browser|local).*UTC/i).first()).toBeVisible()
})

test('admin proposal requires confirmation and retyping the destination suffix', async ({ page }) => {
  await page.goto('/admin/')
  await page.getByLabel('New admin address').fill('G' + 'A'.repeat(55))
  await page.getByRole('button', { name: /propose/i }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  const confirm = dialog.getByRole('button', { name: /confirm/i })
  await expect(confirm).toBeDisabled()
  await dialog.getByLabel(/last six characters/i).fill('AAAAAA')
  await expect(confirm).toBeEnabled()
  await dialog.getByRole('button', { name: /cancel/i }).click()
  await expect(dialog).toBeHidden()
})
