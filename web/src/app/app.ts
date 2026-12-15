import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { forkJoin } from 'rxjs';
import { ApiService, Booking, Resource } from './api.service';
import { Brand } from './brand';
import {
  DaySlot,
  buildDaySlots,
  localToday,
  longDate,
  shiftDate,
  slotRange,
  wallClockDate,
  wallClockTime,
} from './slots';

/** The demo owner the API's DatabaseSeeder creates. Demo data only. */
export const DEMO_LOGIN = { email: 'owner@northwind.test', password: 'password' } as const;

interface Notice {
  kind: 'ok' | 'error';
  text: string;
}

@Component({
  selector: 'app-root',
  imports: [FormsModule, Brand],
  templateUrl: './app.html',
})
export class App {
  private readonly api = inject(ApiService);

  readonly authed = signal(this.api.isAuthenticated());
  readonly companyName = this.api.companyName;

  readonly resources = signal<Resource[]>([]);
  readonly selected = signal<Resource | null>(null);
  /** Booked slot starts per table id, for the date on screen. */
  readonly bookedByTable = signal<Record<number, string[]>>({});
  readonly bookings = signal<Booking[]>([]);
  readonly date = signal(localToday());
  readonly chosenTime = signal<string | null>(null);
  readonly notice = signal<Notice | null>(null);
  readonly busy = signal(false);
  readonly signInError = signal<string | null>(null);

  email = '';
  password = '';
  customerName = '';

  readonly dateLabel = computed(() => longDate(this.date()));
  readonly isToday = computed(() => this.date() === localToday());
  readonly todayValue = localToday();

  readonly daySlots = computed<DaySlot[]>(() => {
    const table = this.selected();
    return table ? buildDaySlots(this.bookedByTable()[table.id] ?? []) : [];
  });

  readonly freeCount = computed(() => this.daySlots().filter((s) => !s.booked).length);

  /** Bookings on the date on screen, across every table, earliest first. */
  readonly dayBookings = computed(() => {
    const names = new Map(this.resources().map((r) => [r.id, r.name]));
    return this.bookings()
      .filter((b) => wallClockDate(b.slot_start) === this.date())
      .sort((a, b) => a.slot_start.localeCompare(b.slot_start))
      .map((b) => ({
        id: b.id,
        time: `${wallClockTime(b.slot_start)}–${wallClockTime(b.slot_end)}`,
        table: names.get(b.resource_id) ?? `Table #${b.resource_id}`,
        guest: b.customer_name,
      }));
  });

  constructor() {
    if (this.authed()) {
      this.loadFloor();
    }
  }

  useDemoAccount(): void {
    this.email = DEMO_LOGIN.email;
    this.password = DEMO_LOGIN.password;
  }

  login(): void {
    this.signInError.set(null);
    this.busy.set(true);
    this.api.login(this.email, this.password).subscribe({
      next: () => {
        this.busy.set(false);
        this.authed.set(true);
        this.loadFloor();
      },
      error: () => {
        this.busy.set(false);
        this.signInError.set('That email and password do not match an account.');
      },
    });
  }

  logout(): void {
    this.api.logout();
    this.authed.set(false);
    this.resources.set([]);
    this.selected.set(null);
    this.bookings.set([]);
    this.bookedByTable.set({});
    this.notice.set(null);
  }

  select(resource: Resource): void {
    this.selected.set(resource);
    this.chosenTime.set(null);
    this.notice.set(null);
  }

  changeDate(date: string): void {
    if (!date) {
      return;
    }
    this.date.set(date);
    this.chosenTime.set(null);
    this.notice.set(null);
    this.refreshDay();
  }

  stepDay(days: number): void {
    this.changeDate(shiftDate(this.date(), days));
  }

  choose(slot: DaySlot): void {
    if (slot.booked) {
      return;
    }
    this.chosenTime.set(slot.time);
    this.notice.set(null);
  }

  bookedCount(resource: Resource): number {
    return (this.bookedByTable()[resource.id] ?? []).length;
  }

  book(): void {
    const table = this.selected();
    const time = this.chosenTime();
    if (!table || !time) {
      return;
    }
    const guest = this.customerName.trim() || 'Walk-in guest';
    const { start, end } = slotRange(this.date(), time);
    this.busy.set(true);
    this.notice.set(null);

    this.api
      .book({
        resource_id: table.id,
        branch_id: table.branch_id,
        customer_name: guest,
        slot_start: start,
        slot_end: end,
      })
      .subscribe({
        next: (res) => {
          this.busy.set(false);
          this.notice.set({
            kind: 'ok',
            text: `${table.name} is held for ${res.data.customer_name} at ${time}. Booking #${res.data.id}.`,
          });
          this.customerName = '';
          this.chosenTime.set(null);
          this.refreshDay();
        },
        error: (err: HttpErrorResponse) => {
          this.busy.set(false);
          this.notice.set({
            kind: 'error',
            text:
              err.status === 409
                ? `${time} on ${table.name} is already taken. Pick another time.`
                : 'The booking did not go through. Try again.',
          });
          this.chosenTime.set(null);
          this.refreshDay();
        },
      });
  }

  private loadFloor(): void {
    this.api.resources().subscribe({
      next: (res) => {
        this.resources.set(res.data);
        if (!this.selected() && res.data.length > 0) {
          this.selected.set(res.data[0]);
        }
        this.refreshDay();
      },
      error: () => this.notice.set({ kind: 'error', text: 'Could not load your tables.' }),
    });
  }

  /** Reload availability for every table and the day's booking list. */
  private refreshDay(): void {
    const tables = this.resources();
    if (tables.length === 0) {
      return;
    }
    const date = this.date();
    forkJoin(tables.map((t) => this.api.availability(t.id, date))).subscribe({
      next: (days) => {
        const map: Record<number, string[]> = {};
        days.forEach((day) => (map[day.resource_id] = day.booked_slots));
        this.bookedByTable.set(map);
      },
      error: () => this.notice.set({ kind: 'error', text: 'Could not load availability.' }),
    });
    this.api.bookings().subscribe({
      next: (res) => this.bookings.set(res.data),
      error: () => this.bookings.set([]),
    });
  }
}
