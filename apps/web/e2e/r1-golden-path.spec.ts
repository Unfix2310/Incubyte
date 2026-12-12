import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

async function assertCleanAccessibility(page: Page, label: string) {
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations, `Axe violations on ${label}`).toEqual([]);
}

async function assertNoHorizontalOverflow(page: Page, label: string) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow, `Horizontal overflow detected on ${label}`).toBe(false);
}

test('Full-stack R1 golden path, themes, responsiveness, and axe checks', async ({ page }) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const server5xx: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });
  page.on('response', (res) => {
    if (res.status() >= 500) {
      server5xx.push(`${res.status()} ${res.url()}`);
    }
  });

  // 1. Mobile viewport Discovery check + Light/Dark theme toggle + fallback image load
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Discover events' })).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Featured event' }).getByRole('heading', {
      name: 'Monsoon Acoustic Gala',
    }),
  ).toBeVisible();
  await assertNoHorizontalOverflow(page, 'mobile discovery');

  // Toggle theme Light -> Dark -> verify dark class & accessibility
  const themeButton = page.getByRole('button', { name: /theme:/i });
  await themeButton.click(); // System -> Light
  await themeButton.click(); // Light -> Dark
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.waitForTimeout(250);
  await assertCleanAccessibility(page, 'discovery dark mobile');

  // Switch back to Light and Desktop viewport
  await themeButton.click(); // Dark -> System
  await themeButton.click(); // System -> Light
  await expect(page.locator('html')).not.toHaveClass(/dark/);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(250);
  await assertNoHorizontalOverflow(page, 'desktop discovery');
  await assertCleanAccessibility(page, 'discovery light desktop');

  // 2. Register real user -> navigate to event detail -> book 2 tickets -> reload confirmation
  await page.getByRole('link', { name: /sign in/i }).click();
  await page.getByRole('link', { name: /create an account/i }).click();

  await page.getByLabel(/full name/i).fill('Asha Verma');
  await page.getByLabel(/email address/i).fill('asha.e2e@example.com');
  await page.getByLabel(/^password$/i).fill('Password123!');
  await page.getByLabel(/confirm password/i).fill('Password123!');
  await page.getByRole('button', { name: /create account/i }).click();

  await expect(page.getByRole('button', { name: 'Asha Verma' })).toBeVisible();
  await page.getByRole('link', { name: /book tickets/i }).click();
  await expect(page).toHaveURL(/\/events\/[0-9a-f-]+$/);
  await expect(
    page.getByRole('heading', { name: 'Monsoon Acoustic Gala', level: 1 }),
  ).toBeVisible();
  await assertCleanAccessibility(page, 'event detail');

  await page.getByRole('button', { name: /increase tickets/i }).click();
  await page.getByRole('button', { name: /proceed to checkout/i }).click();
  await expect(page).toHaveURL(/\/checkout\/[0-9a-f-]+$/);
  await expect(page.getByRole('heading', { name: /complete your booking/i })).toBeVisible();
  await assertCleanAccessibility(page, 'checkout');
  await page.getByRole('button', { name: /confirm booking/i }).click();

  await expect(page).toHaveURL(/\/bookings\/[0-9a-f-]+$/);
  await expect(page.getByText(/booking confirmed/i)).toBeVisible();
  await expect(page.getByText(/₹3,000/)).toBeVisible();

  // Reload persistence check against real PostgreSQL
  await page.reload();
  await expect(page.getByText(/booking confirmed/i)).toBeVisible();
  await expect(page.getByText('Monsoon Acoustic Gala')).toBeVisible();

  // 3. My Bookings -> verify Upcoming (1) -> cancel -> verify Cancelled (1) & seats restored
  await page.getByRole('link', { name: /view my bookings/i }).click();
  await expect(page).toHaveURL(/\/my-bookings/);
  await expect(page.getByRole('tab', { name: /upcoming/i })).toContainText('1');
  await assertCleanAccessibility(page, 'my bookings');

  await page.getByRole('button', { name: /cancel booking/i }).click();
  await page.getByRole('button', { name: /confirm cancellation/i }).click();

  await expect(page.getByRole('tab', { name: /upcoming/i })).toContainText('0');
  await expect(page.getByRole('tab', { name: /cancelled/i })).toContainText('1');

  await page
    .getByRole('link', { name: /discover/i })
    .first()
    .click();
  await expect(page.getByText(/40 seats left/i).first()).toBeVisible();

  // 4. Sign out and sign in as Admin -> Admin dashboard + create, edit, add seats, delete
  await page.getByRole('button', { name: 'Asha Verma' }).click();
  await page.getByRole('menuitem', { name: /sign out/i }).click();

  await page.getByRole('link', { name: /sign in/i }).click();
  await page.getByLabel(/email address/i).fill('admin@ticketcraft.local');
  await page.getByLabel(/^password$/i).fill('AdminPass123!');
  await page.getByRole('button', { name: /sign in/i }).click();

  await page.getByRole('link', { name: /^admin$/i }).click();
  await expect(page.getByRole('heading', { name: /operations & inventory/i })).toBeVisible();

  await page.getByRole('link', { name: /new event/i }).click();
  await page.getByLabel(/event code/i).fill('TC-E2E-NEW');
  await page.getByLabel(/event name/i).fill('Late Night Synth');
  await page.getByLabel(/venue/i).fill('AntiSOCIAL');
  await page.getByLabel(/^city$/i).fill('Bengaluru');
  await page.getByLabel(/^date/i).fill('2099-11-20');
  await page.getByLabel(/^time/i).fill('20:00');
  await page.getByLabel(/price/i).fill('900');
  await page.getByLabel(/capacity/i).fill('80');
  await page.getByRole('button', { name: /create event/i }).click();

  await expect(page).toHaveURL(/\/admin\/events$/);
  await expect(page.getByText('Late Night Synth')).toBeVisible();
  await assertCleanAccessibility(page, 'admin events');

  // Edit event
  await page.getByRole('link', { name: /edit late night synth/i }).click();
  await page.getByLabel(/event name/i).fill('Late Night Synth Deluxe');
  await page.getByRole('button', { name: /save changes/i }).click();
  await expect(page.getByText('Late Night Synth Deluxe')).toBeVisible();

  // Add seats
  await page.getByRole('button', { name: /add seats to late night synth deluxe/i }).click();
  await page.getByLabel(/seats to add/i).fill('20');
  await page.getByRole('button', { name: /^add seats$/i }).click();
  await expect(page.getByText('0 / 100')).toBeVisible();

  // Delete unbooked event succeeds
  await page.getByRole('button', { name: /delete late night synth deluxe/i }).click();
  await page.getByRole('button', { name: /confirm delete/i }).click();
  await expect(
    page.getByRole('button', { name: /delete late night synth deluxe/i }),
  ).not.toBeVisible();

  // Delete event with booking history is rejected cleanly (409 Conflict)
  await page.getByRole('button', { name: /delete monsoon acoustic gala/i }).click();
  await page.getByRole('button', { name: /confirm delete/i }).click();
  await expect(page.getByRole('alert')).toContainText(/existing bookings/i);

  // Chromium logs expected 401 on initial anonymous /api/auth/me bootstrap and 409 on the guarded delete test.
  const unexpectedConsoleErrors = consoleErrors.filter(
    (msg) =>
      !msg.includes('status of 401 (Unauthorized)') && !msg.includes('status of 409 (Conflict)'),
  );
  expect(unexpectedConsoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
  expect(server5xx).toEqual([]);
});
