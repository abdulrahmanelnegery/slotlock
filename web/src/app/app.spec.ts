import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { App, DEMO_LOGIN } from './app';
import { ApiService } from './api.service';

const TABLE = { id: 1, branch_id: 1, name: 'Table 1', capacity: 2 };

function apiStub(overrides: Partial<ApiService> = {}): Partial<ApiService> {
  return {
    companyName: signal<string | null>(null),
    isAuthenticated: () => false,
    login: () => of({ token: 't', company: { id: 1, name: 'Northwind Hospitality' } }),
    logout: () => undefined,
    resources: () => of({ data: [TABLE] }),
    availability: () => of({ resource_id: 1, date: '2026-01-01', booked_slots: [] }),
    bookings: () => of({ data: [] }),
    book: () => of({ data: {} as never }),
    ...overrides,
  };
}

function setup(overrides: Partial<ApiService> = {}) {
  TestBed.configureTestingModule({
    imports: [App],
    providers: [{ provide: ApiService, useValue: apiStub(overrides) }],
  });
  const fixture = TestBed.createComponent(App);
  fixture.detectChanges();
  return fixture;
}

describe('App', () => {
  it('shows the sign-in form when not authenticated', () => {
    const el = setup().nativeElement as HTMLElement;
    expect(el.querySelector('h2')?.textContent).toContain('Sign in');
  });

  it('fills the demo account only when asked', () => {
    const component = setup().componentInstance;
    expect(component.email).toBe('');
    component.useDemoAccount();
    expect(component.email).toBe(DEMO_LOGIN.email);
  });

  it('loads the tables and opens the first one after a successful login', () => {
    const component = setup().componentInstance;

    component.login();

    expect(component.authed()).toBeTrue();
    expect(component.resources().length).toBe(1);
    expect(component.selected()?.id).toBe(1);
  });

  it('marks a booked hour as taken in the day view', () => {
    const fixture = setup({
      availability: () =>
        of({ resource_id: 1, date: '2026-12-15', booked_slots: ['2026-12-15T19:00:00+00:00'] }),
    });
    const component = fixture.componentInstance;
    component.login();

    const seven = component.daySlots().find((s) => s.time === '19:00');
    const eight = component.daySlots().find((s) => s.time === '20:00');
    expect(seven?.booked).toBeTrue();
    expect(eight?.booked).toBeFalse();
  });

  it('surfaces a 409 as a slot-taken message', () => {
    const fixture = setup({
      book: () => throwError(() => new HttpErrorResponse({ status: 409 })),
    });
    const component = fixture.componentInstance;
    component.selected.set(TABLE);
    component.chosenTime.set('19:00');

    component.book();

    expect(component.notice()?.kind).toBe('error');
    expect(component.notice()?.text).toContain('already taken');
  });
});
