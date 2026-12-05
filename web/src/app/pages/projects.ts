import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { Project } from '../core/models';

@Component({
  selector: 'app-projects',
  imports: [ReactiveFormsModule, RouterLink],
  template: `
    <h1>Projects</h1>

    <form class="row" [formGroup]="form" (ngSubmit)="create()">
      <input formControlName="name" placeholder="New project name" aria-label="Project name" />
      <input formControlName="description" placeholder="Description (optional)" aria-label="Description" />
      <button class="primary" [disabled]="form.invalid || busy()">Add project</button>
    </form>
    @if (error()) { <p class="err" role="alert">{{ error() }}</p> }

    @if (loading()) {
      <p class="muted">Loading…</p>
    } @else if (projects().length === 0) {
      <p class="muted">No projects yet. Create your first one above.</p>
    } @else {
      <div class="grid">
        @for (p of projects(); track p.id) {
          <a class="card link-card" [routerLink]="['/projects', p.id]">
            <h3>{{ p.name }}</h3>
            <p class="muted">{{ p.description || 'No description' }}</p>
            <small>{{ p._count?.tasks }} tasks · {{ p._count?.members }} members</small>
          </a>
        }
      </div>
    }
  `,
})
export class Projects {
  private api = inject(Api);
  private fb = inject(FormBuilder).nonNullable;

  projects = signal<Project[]>([]);
  loading = signal(true);
  busy = signal(false);
  error = signal('');
  form = this.fb.group({ name: ['', [Validators.required, Validators.maxLength(100)]], description: [''] });

  constructor() {
    this.load();
  }

  load() {
    this.api.projects().subscribe({
      next: (p) => {
        this.projects.set(p);
        this.loading.set(false);
      },
      error: (e) => {
        this.error.set(errorMessage(e));
        this.loading.set(false);
      },
    });
  }

  create() {
    if (this.form.invalid) return;
    this.busy.set(true);
    const { name, description } = this.form.getRawValue();
    this.api.createProject({ name, description: description || undefined }).subscribe({
      next: () => {
        this.form.reset();
        this.busy.set(false);
        this.error.set('');
        this.load();
      },
      error: (e) => {
        this.error.set(errorMessage(e));
        this.busy.set(false);
      },
    });
  }
}
