import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { errorMessage } from '../core/api';
import { Auth } from '../core/auth';

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule],
  template: `
    <section class="card narrow">
      <h1>{{ mode() === 'login' ? 'Sign in' : 'Create account' }}</h1>
      <form [formGroup]="form" (ngSubmit)="submit()">
        @if (mode() === 'register') {
          <label>Name
            <input formControlName="name" autocomplete="name" />
          </label>
          @if (show('name')) { <p class="err">Name is required</p> }
        }
        <label>Email
          <input type="email" formControlName="email" autocomplete="email" />
        </label>
        @if (show('email')) { <p class="err">Enter a valid email</p> }
        <label>Password
          <input type="password" formControlName="password" autocomplete="current-password" />
        </label>
        @if (show('password')) { <p class="err">At least 8 characters</p> }

        @if (error()) { <p class="err" role="alert">{{ error() }}</p> }
        <button class="primary" [disabled]="busy()">{{ mode() === 'login' ? 'Sign in' : 'Register' }}</button>
      </form>
      <p class="muted">
        <button class="link" type="button" (click)="toggle()">
          {{ mode() === 'login' ? 'No account? Register' : 'Have an account? Sign in' }}
        </button>
      </p>
      <p class="hint">Demo: <code>member&#64;demo.dev</code> / <code>password123</code></p>
    </section>
  `,
})
export class Login {
  private fb = inject(FormBuilder).nonNullable;
  private auth = inject(Auth);
  private router = inject(Router);

  mode = signal<'login' | 'register'>('login');
  busy = signal(false);
  error = signal('');

  form = this.fb.group({
    name: [''],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(8)]],
  });

  show(f: 'name' | 'email' | 'password') {
    const c = this.form.controls[f];
    return c.invalid && c.touched;
  }

  toggle() {
    const next = this.mode() === 'login' ? 'register' : 'login';
    this.mode.set(next);
    this.form.controls.name.setValidators(next === 'register' ? [Validators.required] : []);
    this.form.controls.name.updateValueAndValidity();
    this.error.set('');
  }

  submit() {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    const { name, email, password } = this.form.getRawValue();
    const req = this.mode() === 'login' ? this.auth.login({ email, password }) : this.auth.register({ name, email, password });
    req.subscribe({
      next: () => this.router.navigate(['/']),
      error: (e) => {
        this.error.set(errorMessage(e));
        this.busy.set(false);
      },
    });
  }
}
