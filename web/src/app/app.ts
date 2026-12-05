import { Component, inject } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { Auth } from './core/auth';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink],
  template: `
    <header class="bar">
      <a routerLink="/" class="brand">Taskboard</a>
      @if (auth.user(); as u) {
        <span class="who">{{ u.name }} <small>({{ u.role }})</small></span>
        <button class="ghost" (click)="auth.logout()">Sign out</button>
      }
    </header>
    <main><router-outlet /></main>
  `,
})
export class App {
  auth = inject(Auth);
}
