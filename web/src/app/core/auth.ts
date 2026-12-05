import { HttpClient, HttpInterceptorFn } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, tap, throwError } from 'rxjs';
import { API_URL } from './api';
import { AuthResponse, User } from './models';

const KEY = 'taskboard.session';

function load(): { token: string; user: User } | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null');
  } catch {
    return null;
  }
}

@Injectable({ providedIn: 'root' })
export class Auth {
  private http = inject(HttpClient);
  private router = inject(Router);
  private session = signal(load());

  readonly user = computed(() => this.session()?.user ?? null);
  readonly token = computed(() => this.session()?.token ?? null);
  readonly loggedIn = computed(() => !!this.session());

  login = (b: { email: string; password: string }) =>
    this.http.post<AuthResponse>(`${API_URL}/auth/login`, b).pipe(tap((r) => this.start(r)));
  register = (b: { name: string; email: string; password: string }) =>
    this.http.post<AuthResponse>(`${API_URL}/auth/register`, b).pipe(tap((r) => this.start(r)));

  logout() {
    this.session.set(null);
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* storage unavailable */
    }
    this.router.navigate(['/login']);
  }

  private start(r: AuthResponse) {
    this.session.set(r);
    try {
      localStorage.setItem(KEY, JSON.stringify(r));
    } catch {
      /* storage unavailable: session lasts until reload */
    }
  }
}

/** Attach the bearer token to API calls; on 401 the session is dead, so sign out. */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(Auth);
  const token = auth.token();
  const authed = token && req.url.startsWith(API_URL) ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;
  return next(authed).pipe(
    catchError((e) => {
      if (e.status === 401 && auth.loggedIn() && !req.url.includes('/auth/')) auth.logout();
      return throwError(() => e);
    }),
  );
};

export const authGuard: CanActivateFn = () => (inject(Auth).loggedIn() ? true : inject(Router).createUrlTree(['/login']));
