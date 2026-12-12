import { spawn, type ChildProcess } from 'node:child_process';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const R2_PORT = 4174;
const R2_BASE_URL = `http://127.0.0.1:${R2_PORT}`;

async function startShortTtlServer(): Promise<ChildProcess> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['e2e/test-server.mjs'], {
      env: {
        ...process.env,
        E2E_PORT: String(R2_PORT),
        RESERVATION_TTL_SECONDS: '3',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    const timeout = setTimeout(() => {
      child.kill('SIGTERM');
      reject(new Error('Timed out waiting for R2 short-TTL E2E server'));
    }, 15_000);

    let stderr = '';
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });

    child.stdout.on('data', (chunk: Buffer) => {
      if (chunk.toString().includes('E2E_SERVER_READY')) {
        clearTimeout(timeout);
        resolve(child);
      }
    });

    child.once('exit', (code) => {
      clearTimeout(timeout);
      reject(new Error(`R2 E2E server exited prematurely (${code}): ${stderr}`));
    });
  });
}

async function assertCleanAccessibility(page: Page, label: string) {
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations, `Axe violations on ${label}`).toEqual([]);
}

async function registerUser(page: Page, name: string, email: string) {
  await page.goto(`${R2_BASE_URL}/register`);
  await page.getByLabel(/full name/i).fill(name);
  await page.getByLabel(/email address/i).fill(email);
  await page.getByLabel(/^password$/i).fill('Password123!');
  await page.getByLabel(/confirm password/i).fill('Password123!');
  await page.getByRole('button', { name: /create account/i }).click();
  await expect(page.getByRole('button', { name })).toBeVisible();
}

test.describe('R2 reservation checkout and last-seat concurrency', () => {
  let serverProcess: ChildProcess | null = null;

  test.beforeAll(async () => {
    serverProcess = await startShortTtlServer();
  });

  test.afterAll(async () => {
    if (serverProcess && serverProcess.exitCode === null) {
      serverProcess.kill('SIGTERM');
      await new Promise((resolve) => {
        serverProcess?.once('exit', resolve);
        setTimeout(resolve, 2000);
      });
    }
  });

  test('Reserve -> expire -> reserve again -> confirm with axe verification', async ({ page }) => {
    const server5xx: string[] = [];
    page.on('response', (res) => {
      if (res.status() >= 500) {
        server5xx.push(`${res.status()} ${res.url()}`);
      }
    });

    await registerUser(page, 'Riya Kapoor', 'riya.r2@example.com');

    await page.getByRole('link', { name: /book tickets/i }).click();
    await expect(page).toHaveURL(/\/events\/[0-9a-f-]+$/);
    await page.getByRole('button', { name: /increase tickets/i }).click();
    await page.getByRole('button', { name: /proceed to checkout/i }).click();

    await expect(page).toHaveURL(/\/checkout\/[0-9a-f-]+$/);
    const firstCheckoutUrl = page.url();
    await expect(page.getByRole('heading', { name: /complete your booking/i })).toBeVisible();
    await assertCleanAccessibility(page, 'checkout active');

    // Wait for the 3-second server TTL to expire in live browser countdown
    await expect(page.getByText('Your reservation has expired', { exact: true })).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.getByRole('button', { name: /confirm booking/i })).toBeDisabled();
    await expect(page.getByRole('button', { name: /reserve again/i })).toBeVisible();
    await assertCleanAccessibility(page, 'checkout expired');

    // Re-reserve and complete checkout
    await page.getByRole('button', { name: /reserve again/i }).click();
    await expect(page).toHaveURL(/\/checkout\/[0-9a-f-]+$/);
    await expect.poll(() => page.url()).not.toBe(firstCheckoutUrl);

    await page.getByRole('button', { name: /confirm booking/i }).click();
    await expect(page).toHaveURL(/\/bookings\/[0-9a-f-]+$/);
    await page.reload();
    await expect(page.getByText(/booking confirmed/i)).toBeVisible();
    await expect(page.getByText('Monsoon Acoustic Gala')).toBeVisible();
    expect(server5xx).toEqual([]);
  });

  test('Two browsers race for the last remaining seat', async ({ browser }) => {
    const adminContext = await browser.newContext();
    const contextA = await browser.newContext();
    const contextB = await browser.newContext();

    try {
      const adminPage = await adminContext.newPage();
      await adminPage.goto(`${R2_BASE_URL}/login`);
      await adminPage.getByLabel(/email address/i).fill('admin@ticketcraft.local');
      await adminPage.getByLabel(/^password$/i).fill('AdminPass123!');
      await adminPage.getByRole('button', { name: /sign in/i }).click();
      await expect(adminPage.getByRole('link', { name: /^admin$/i })).toBeVisible();

      const createResponse = await adminContext.request.post(`${R2_BASE_URL}/api/events`, {
        headers: { Origin: R2_BASE_URL, 'X-Requested-With': 'ticketcraft' },
        data: {
          code: 'TC-RACE-1',
          name: 'Midnight Vinyl Session',
          description: 'Single-seat showcase event for two-browser concurrency testing.',
          venue: 'Studio 9',
          city: 'Mumbai',
          category: 'concert',
          startsAt: '2099-12-20T19:00:00.000Z',
          pricePaise: 120_000,
          capacity: 1,
          isFeatured: false,
        },
      });
      expect(createResponse.status()).toBe(201);
      const created = (await createResponse.json()) as { id: string };
      const raceUrl = `${R2_BASE_URL}/events/${created.id}`;

      const pageA = await contextA.newPage();
      const pageB = await contextB.newPage();

      await registerUser(pageA, 'Race User A', 'race.a@example.com');
      await registerUser(pageB, 'Race User B', 'race.b@example.com');

      await Promise.all([pageA.goto(raceUrl), pageB.goto(raceUrl)]);
      await Promise.all([
        expect(pageA.getByRole('button', { name: /proceed to checkout/i })).toBeEnabled(),
        expect(pageB.getByRole('button', { name: /proceed to checkout/i })).toBeEnabled(),
      ]);

      await Promise.all([
        pageA.getByRole('button', { name: /proceed to checkout/i }).click(),
        pageB.getByRole('button', { name: /proceed to checkout/i }).click(),
      ]);

      // Wait until both requests finish: one reaches /checkout/:id and one displays the conflict alert
      await expect
        .poll(() => [pageA.url().includes('/checkout/'), pageB.url().includes('/checkout/')], {
          timeout: 10_000,
        })
        .toContain(true);

      const aWon = pageA.url().includes('/checkout/');
      const winner = aWon ? pageA : pageB;
      const loser = aWon ? pageB : pageA;

      expect(winner.url()).toMatch(/\/checkout\/[0-9a-f-]+$/);
      expect(loser.url()).toMatch(/\/events\/[0-9a-f-]+$/);
      await expect(loser.getByRole('alert')).toContainText(/0 seats are available/i);
    } finally {
      await Promise.all([adminContext.close(), contextA.close(), contextB.close()]);
    }
  });
});
