import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { environment } from '../environments/environment';

export interface Resource {
  id: number;
  branch_id: number;
  name: string;
  capacity: number;
}

export interface Availability {
  resource_id: number;
  date: string;
  booked_slots: string[];
}

export interface Booking {
  id: number;
  resource_id: number;
  branch_id: number;
  customer_name: string;
  slot_start: string;
  slot_end: string;
  status: string;
}

export interface NewBooking {
  resource_id: number;
  branch_id: number;
  customer_name: string;
  slot_start: string;
  slot_end: string;
}

export interface Company {
  id: number;
  name: string;
}

export interface LoginResponse {
  token: string;
  company?: Company;
}

const TOKEN_KEY = 'mtb.token';
const COMPANY_KEY = 'mtb.company';

/**
 * Thin wrapper over the booking API. Holds the tenant token from /login and
 * attaches it to every later call.
 */
@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiUrl;
  readonly token = signal<string | null>(this.read(TOKEN_KEY));
  /** The signed-in company's name, shown in the header. */
  readonly companyName = signal<string | null>(this.read(COMPANY_KEY));

  isAuthenticated(): boolean {
    return this.token() !== null;
  }

  login(email: string, password: string): Observable<LoginResponse> {
    return this.http.post<LoginResponse>(`${this.base}/login`, { email, password }).pipe(
      tap((res) => {
        this.store(TOKEN_KEY, this.token, res.token);
        this.store(COMPANY_KEY, this.companyName, res.company?.name ?? null);
      }),
    );
  }

  logout(): void {
    this.store(TOKEN_KEY, this.token, null);
    this.store(COMPANY_KEY, this.companyName, null);
  }

  resources(): Observable<{ data: Resource[] }> {
    return this.http.get<{ data: Resource[] }>(`${this.base}/resources`, {
      headers: this.authHeaders(),
    });
  }

  availability(resourceId: number, date: string): Observable<Availability> {
    return this.http.get<Availability>(
      `${this.base}/resources/${resourceId}/availability?date=${date}`,
      { headers: this.authHeaders() },
    );
  }

  /** Every booking of the signed-in company, newest slot first. */
  bookings(): Observable<{ data: Booking[] }> {
    return this.http.get<{ data: Booking[] }>(`${this.base}/bookings`, {
      headers: this.authHeaders(),
    });
  }

  book(payload: NewBooking): Observable<{ data: Booking }> {
    return this.http.post<{ data: Booking }>(`${this.base}/bookings`, payload, {
      headers: this.authHeaders(),
    });
  }

  private authHeaders(): HttpHeaders {
    return new HttpHeaders({ Authorization: `Bearer ${this.token() ?? ''}` });
  }

  private store(
    key: string,
    target: ReturnType<typeof signal<string | null>>,
    value: string | null,
  ): void {
    target.set(value);
    if (typeof localStorage === 'undefined') {
      return;
    }
    if (value) {
      localStorage.setItem(key, value);
    } else {
      localStorage.removeItem(key);
    }
  }

  private read(key: string): string | null {
    return typeof localStorage === 'undefined' ? null : localStorage.getItem(key);
  }
}
