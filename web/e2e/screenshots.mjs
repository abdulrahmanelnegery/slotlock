// Drives the real web app against the real API (seeded demo data) and saves
// page screenshots. It is also a smoke test: any failed step, console error or
// failed API call exits non-zero, so the GitHub job goes red.
//
// Run by .github/workflows/screenshots.yml. Needs the API on API_URL and the
// built app on BASE_URL. Playwright is installed by the workflow, not by
// package.json, so a normal `npm ci` stays small.
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const BASE_URL = process.env.BASE_URL ?? 'http://127.0.0.1:4200';
const OUT_DIR = process.env.OUT_DIR ?? 'e2e/screenshots';
// Demo owner created by api/database/seeders/DatabaseSeeder.php.
const DEMO_EMAIL = 'owner@northwind.test';

const VIEWPORTS = {
  desktop: { width: 1280, height: 800 },
  mobile: { width: 390, height: 844 },
};

const problems = [];

async function openPage(browser, viewport) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 2 });
  const page = await context.newPage();
  page.on('console', (msg) => {
    if (msg.type() === 'error') problems.push(`console error: ${msg.text()}`);
  });
  page.on('pageerror', (err) => problems.push(`page error: ${err.message}`));
  return { context, page };
}

async function shot(page, name) {
  const file = join(OUT_DIR, `${name}.png`);
  await page.screenshot({ path: file, fullPage: true });
  console.log(`saved ${file}`);
}

async function signIn(page) {
  await page.goto(BASE_URL);
  await page.getByRole('heading', { name: 'Sign in' }).waitFor();
  await page.locator('input[name="email"]').fill(DEMO_EMAIL);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('button', { name: /Table 1/ }).waitFor();
}

async function openTable1(page) {
  await page.getByRole('button', { name: /Table 1/ }).click();
  await page.getByRole('heading', { name: 'Table 1 availability' }).waitFor();
  // The seeder books Table 1 today at 19:00, so the list must not be empty.
  await page.locator('ul.slots li:not(.muted)').first().waitFor();
}

async function bookAt(page, time, name) {
  await page.locator('input[name="slotTime"]').fill(time);
  await page.locator('input[name="customerName"]').fill(name);
  await page.getByRole('button', { name: 'Book', exact: true }).click();
}

async function desktopFlow(browser) {
  const { context, page } = await openPage(browser, VIEWPORTS.desktop);

  await page.goto(BASE_URL);
  await page.getByRole('heading', { name: 'Sign in' }).waitFor();
  await shot(page, '01-sign-in');

  await signIn(page);
  await shot(page, '02-resources');

  await openTable1(page);
  await shot(page, '03-availability');

  await bookAt(page, '20:00', 'Demo Guest');
  await page.locator('p.ok').waitFor();
  await page.getByText(/20:00/).first().waitFor();
  await shot(page, '04-booked');

  // 19:00 is the seeded booking: the API answers 409 and the page says so.
  const conflict = page.waitForResponse(
    (res) => res.url().endsWith('/api/bookings') && res.request().method() === 'POST',
  );
  await bookAt(page, '19:00', 'Second Guest');
  const res = await conflict;
  if (res.status() !== 409) problems.push(`expected 409 for a taken slot, got ${res.status()}`);
  await page.locator('p.error').waitFor();
  await shot(page, '05-slot-taken');

  await context.close();
}

async function mobileFlow(browser) {
  const { context, page } = await openPage(browser, VIEWPORTS.mobile);
  await page.goto(BASE_URL);
  await page.getByRole('heading', { name: 'Sign in' }).waitFor();
  await shot(page, 'mobile-01-sign-in');
  await signIn(page);
  await openTable1(page);
  await shot(page, 'mobile-02-availability');
  await context.close();
}

await mkdir(OUT_DIR, { recursive: true });
const browser = await chromium.launch();
try {
  await desktopFlow(browser);
  await mobileFlow(browser);
} finally {
  await browser.close();
}

// The 409 on purpose shows up as a failed request in the console; it is the
// only error allowed.
const unexpected = problems.filter(
  (p) => !(p.includes('409') && p.includes('Conflict')),
);
if (unexpected.length > 0) {
  console.error(unexpected.join('\n'));
  process.exit(1);
}
console.log('page flow OK');
