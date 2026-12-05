import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subject, debounceTime, distinctUntilChanged } from 'rxjs';
import { Api, errorMessage } from '../core/api';
import { Priority, ProjectDetail, STATUS_LABEL, Task, TaskDetail, TaskStatus } from '../core/models';

const PAGE_SIZE = 10;

@Component({
  selector: 'app-board',
  imports: [ReactiveFormsModule, RouterLink, DatePipe],
  template: `
    <p><a routerLink="/">← Projects</a></p>
    @if (project(); as p) {
      <h1>{{ p.name }}</h1>
      <p class="muted">{{ p.description }}</p>
      <p class="members">
        Members:
        @for (m of p.members; track m.id) { <span class="chip">{{ m.name }}</span> }
      </p>
      <form class="row" (submit)="invite($event, inviteEmail)">
        <input #inviteEmail type="email" placeholder="Invite by email" aria-label="Invite by email" />
        <button class="ghost">Add member</button>
      </form>
    }
    @if (error()) { <p class="err" role="alert">{{ error() }}</p> }

    <div class="layout">
      <section>
        <form class="row" [formGroup]="newTask" (ngSubmit)="addTask()">
          <input formControlName="title" placeholder="New task title" aria-label="New task title" />
          <select formControlName="priority" aria-label="Priority">
            <option value="LOW">Low</option><option value="MEDIUM">Medium</option><option value="HIGH">High</option>
          </select>
          <button class="primary" [disabled]="newTask.invalid">Add task</button>
        </form>

        <div class="row filters">
          <div class="tabs" role="tablist">
            @for (t of tabs; track t.value) {
              <button role="tab" [class.active]="status() === t.value" (click)="setStatus(t.value)">{{ t.label }}</button>
            }
          </div>
          <input type="search" placeholder="Search tasks…" aria-label="Search tasks" (input)="search$.next($any($event.target).value)" />
        </div>

        @if (loading()) {
          <p class="muted">Loading…</p>
        } @else if (tasks().length === 0) {
          <p class="muted">No tasks match.</p>
        } @else {
          <ul class="tasks">
            @for (t of tasks(); track t.id) {
              <li [class.selected]="selectedId() === t.id">
                <button class="task-main" (click)="select(t.id)">
                  <span class="prio prio-{{ t.priority }}">{{ t.priority }}</span>
                  <span class="title" [class.done]="t.status === 'DONE'">{{ t.title }}</span>
                  <small class="muted">{{ t.assignee?.name ?? 'Unassigned' }}</small>
                </button>
                <select [value]="t.status" (change)="changeStatus(t, $any($event.target).value)" [attr.aria-label]="'Status of ' + t.title">
                  @for (s of statuses; track s) { <option [value]="s">{{ labels[s] }}</option> }
                </select>
              </li>
            }
          </ul>
          <div class="pager">
            <button class="ghost" [disabled]="page() === 1" (click)="go(page() - 1)">Previous</button>
            <span>Page {{ page() }} of {{ pages() }} · {{ total() }} tasks</span>
            <button class="ghost" [disabled]="page() >= pages()" (click)="go(page() + 1)">Next</button>
          </div>
        }
      </section>

      @if (detail(); as d) {
        <aside class="card detail">
          <div class="row between">
            <h3>{{ d.title }}</h3>
            <button class="ghost" (click)="selectedId.set(null)" aria-label="Close">✕</button>
          </div>
          <label>Assignee
            <select [value]="d.assigneeId ?? ''" (change)="assign(d, $any($event.target).value)">
              <option value="">Unassigned</option>
              @for (m of project()?.members ?? []; track m.id) { <option [value]="m.id">{{ m.name }}</option> }
            </select>
          </label>
          <label>Description
            <textarea rows="3" [value]="d.description ?? ''" (change)="saveDescription(d, $any($event.target).value)"></textarea>
          </label>
          <h4>Comments</h4>
          @for (c of d.comments; track c.id) {
            <div class="comment"><b>{{ c.author.name }}</b> <small class="muted">{{ c.createdAt | date: 'short' }}</small><p>{{ c.body }}</p></div>
          } @empty { <p class="muted">No comments yet.</p> }
          <form class="row" [formGroup]="commentForm" (ngSubmit)="comment(d)">
            <input formControlName="body" placeholder="Write a comment" aria-label="Comment" />
            <button class="primary" [disabled]="commentForm.invalid">Send</button>
          </form>
          <button class="danger" (click)="remove(d)">Delete task</button>
        </aside>
      }
    </div>
  `,
})
export class Board {
  id = input.required<string>(); // route param, bound via withComponentInputBinding

  private api = inject(Api);
  private fb = inject(FormBuilder).nonNullable;

  readonly statuses: TaskStatus[] = ['TODO', 'IN_PROGRESS', 'DONE'];
  readonly labels = STATUS_LABEL;
  readonly tabs: { label: string; value: TaskStatus | undefined }[] = [
    { label: 'All', value: undefined },
    ...this.statuses.map((s) => ({ label: STATUS_LABEL[s], value: s })),
  ];

  project = signal<ProjectDetail | null>(null);
  tasks = signal<Task[]>([]);
  total = signal(0);
  page = signal(1);
  status = signal<TaskStatus | undefined>(undefined);
  query = signal('');
  loading = signal(true);
  error = signal('');
  selectedId = signal<number | null>(null);
  detail = signal<TaskDetail | null>(null);
  pages = computed(() => Math.max(1, Math.ceil(this.total() / PAGE_SIZE)));
  search$ = new Subject<string>();

  newTask = this.fb.group({ title: ['', [Validators.required, Validators.maxLength(200)]], priority: ['MEDIUM' as Priority] });
  commentForm = this.fb.group({ body: ['', [Validators.required, Validators.maxLength(1000)]] });

  constructor() {
    effect(() => {
      const pid = Number(this.id());
      this.api.project(pid).subscribe({ next: (p) => this.project.set(p), error: (e) => this.fail(e) });
      this.reload();
    });
    effect(() => {
      const id = this.selectedId();
      if (id === null) return this.detail.set(null);
      this.api.task(id).subscribe({ next: (d) => this.detail.set(d), error: (e) => this.fail(e) });
    });
    this.search$.pipe(debounceTime(300), distinctUntilChanged()).subscribe((q) => {
      this.query.set(q.trim());
      this.page.set(1);
      this.reload();
    });
  }

  private pid = () => Number(this.id());
  private fail(e: unknown) {
    this.error.set(errorMessage(e));
    this.loading.set(false);
  }

  reload() {
    this.loading.set(true);
    this.api.tasks(this.pid(), { status: this.status(), q: this.query() || undefined, page: this.page(), pageSize: PAGE_SIZE }).subscribe({
      next: (r) => {
        this.tasks.set(r.items);
        this.total.set(r.total);
        this.loading.set(false);
        this.error.set('');
      },
      error: (e) => this.fail(e),
    });
  }

  setStatus(s: TaskStatus | undefined) {
    this.status.set(s);
    this.page.set(1);
    this.reload();
  }
  go(p: number) {
    this.page.set(p);
    this.reload();
  }
  select(id: number) {
    this.selectedId.set(id);
  }

  addTask() {
    if (this.newTask.invalid) return;
    const { title, priority } = this.newTask.getRawValue();
    this.api.createTask(this.pid(), { title, priority }).subscribe({
      next: () => {
        this.newTask.patchValue({ title: '' });
        this.page.set(1);
        this.reload();
      },
      error: (e) => this.fail(e),
    });
  }

  changeStatus(t: Task, status: TaskStatus) {
    this.api.updateTask(t.id, { status }).subscribe({ next: () => this.reload(), error: (e) => this.fail(e) });
  }
  assign(d: TaskDetail, value: string) {
    this.api.updateTask(d.id, { assigneeId: value ? Number(value) : null }).subscribe({
      next: () => {
        this.reload();
        this.refreshDetail(d.id);
      },
      error: (e) => this.fail(e),
    });
  }
  saveDescription(d: TaskDetail, description: string) {
    this.api.updateTask(d.id, { description }).subscribe({ error: (e) => this.fail(e) });
  }
  comment(d: TaskDetail) {
    if (this.commentForm.invalid) return;
    this.api.addComment(d.id, this.commentForm.getRawValue().body).subscribe({
      next: () => {
        this.commentForm.reset();
        this.refreshDetail(d.id);
      },
      error: (e) => this.fail(e),
    });
  }
  remove(d: TaskDetail) {
    if (!confirm(`Delete "${d.title}"?`)) return;
    this.api.deleteTask(d.id).subscribe({
      next: () => {
        this.selectedId.set(null);
        this.reload();
      },
      error: (e) => this.fail(e),
    });
  }
  invite(ev: Event, input: HTMLInputElement) {
    ev.preventDefault();
    if (!input.value) return;
    this.api.addMember(this.pid(), input.value).subscribe({
      next: () => {
        input.value = '';
        this.api.project(this.pid()).subscribe((p) => this.project.set(p));
        this.error.set('');
      },
      error: (e) => this.fail(e),
    });
  }
  private refreshDetail(id: number) {
    this.api.task(id).subscribe((d) => this.detail.set(d));
  }
}
