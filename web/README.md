# web: the slotlock front desk

Angular standalone client for the booking API, built for the host at the
front of a restaurant: pick a table, see the day's free and booked hours, hold
one for a guest, and see right away when another host took it first (the API's
`409`).

What is on the page:

- **Sign in** to your own company. A "Fill in the demo account" button fills
  the seeded demo owner, so nothing is pre-filled for a real user.
- **Tables** with their seats and how many hours are booked on the day shown.
- **The day view** of the chosen table, 12:00 to 22:00 in one-hour slots,
  free or booked. Times are shown in the venue's clock as the API stores them.
- **Bookings this day** across every table, with guest and booking number.

Identity: IBM Plex Sans and Plex Mono (bundled through `@fontsource`, so the
page makes no font requests), ink navy with a signal green for a confirmed
hold. The mark is a padlock whose body is a booking slot
(`src/app/brand.ts`, `public/favicon.svg`).

```bash
npm ci
npm start          # http://localhost:4200, expects the API on :8000
npm run lint
npm run build
npm test           # Karma/Jasmine, needs Chrome (CHROME_BIN)
```

The API base URL is in `src/environments/environment.ts`. Day-view helpers
(slot hours, dates without time-zone drift) are in `src/app/slots.ts`.
