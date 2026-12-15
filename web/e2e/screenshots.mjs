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
const API_URL = process.env.API_URL ?? 'http://127.0.0.1:8000/api';
const OUT_DIR = process.env.OUT_DIR ?? 'e2e/screenshots';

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

function slot(page, time) {
  return page.locator('.slot-grid').getByRole('button', { name: new RegExp(`^${time} `) });
}

// Signs in with the demo owner the API's DatabaseSeeder creates.
async function signIn(page) {
  await page.goto(BASE_URL);
  await page.getByRole('heading', { name: 'Sign in' }).waitFor();
  await page.getByRole('button', { name: 'Fill in the demo account' }).click();
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('heading', { name: 'Table 1 availability' }).waitFor();
  // The seeder books Table 1 today at 19:00.
  await slot(page, '19:00').and(page.locator('.is-booked')).waitFor();
}

async function bookAt(page, time, guest) {
  await slot(page, time).click();
  await page.locator('input[name="customerName"]').fill(guest);
  await page.getByRole('button', { name: `Book ${time}` }).click();
}

// A second host, signed in on another device, books a slot through the API.
async function otherHostBooks(page, time, guest) {
  const token = await page.evaluate(() => localStorage.getItem('mtb.token'));
  const date = await page.locator('input[name="date"]').inputValue();
  const tables = await fetch(`${API_URL}/resources`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
  });
  const table = (await tables.json()).data[0];
  const hour = Number(time.slice(0, 2));
  const res = await fetch(`${API_URL}/bookings`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      resource_id: table.id,
      branch_id: table.branch_id,
      customer_name: guest,
      slot_start: `${date}T${time}:00`,
      slot_end: `${date}T${String(hour + 1).padStart(2, '0')}:00:00`,
    }),
  });
  if (res.status !== 201) problems.push(`other host's booking returned ${res.status}`);
}

async function desktopFlow(browser) {
  const { context, page } = await openPage(browser, VIEWPORTS.desktop);

  await page.goto(BASE_URL);
  await page.getByRole('heading', { name: 'Sign in' }).waitFor();
  await shot(page, '01-sign-in');

  await signIn(page);
  await shot(page, '02-floor');

  await slot(page, '20:00').click();
  await page.locator('input[name="customerName"]').fill('Nour Salem');
  await shot(page, '03-pick-a-time');

  await page.getByRole('button', { name: 'Book 20:00' }).click();
  await page.locator('.notice-ok').waitFor();
  await slot(page, '20:00').and(page.locator('.is-booked')).waitFor();
  await page.locator('.booking-row', { hasText: 'Nour Salem' }).waitFor();
  await shot(page, '04-booked');

  // Two hosts, one table: this page still shows 21:00 as free while another
  // host takes it. The API answers 409 and the page says so.
  await slot(page, '21:00').click();
  await otherHostBooks(page, '21:00', 'Yusuf Demir');
  const conflict = page.waitForResponse(
    (res) => res.url().endsWith('/api/bookings') && res.request().method() === 'POST',
  );
  await page.locator('input[name="customerName"]').fill('Mina Gerges');
  await page.getByRole('button', { name: 'Book 21:00' }).click();
  const res = await conflict;
  if (res.status() !== 409) problems.push(`expected 409 for a taken slot, got ${res.status()}`);
  await page.locator('.notice-error').waitFor();
  await slot(page, '21:00').and(page.locator('.is-booked')).waitFor();
  await shot(page, '05-slot-taken');

  await context.close();
}

async function mobileFlow(browser) {
  const { context, page } = await openPage(browser, VIEWPORTS.mobile);
  await page.goto(BASE_URL);
  await page.getByRole('heading', { name: 'Sign in' }).waitFor();
  await shot(page, 'mobile-01-sign-in');
  await signIn(page);
  await shot(page, 'mobile-02-floor');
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
const unexpected = problems.filter((p) => !(p.includes('409') && p.includes('Conflict')));
if (unexpected.length > 0) {
  console.error(unexpected.join('\n'));
  process.exit(1);
}
console.log('page flow OK');
