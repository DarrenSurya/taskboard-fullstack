import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Page, Project, ProjectDetail, Task, TaskComment, TaskDetail, TaskStatus } from './models';

declare global {
  interface Window {
    __API_URL__?: string;
  }
}
export const API_URL = window.__API_URL__ ?? 'http://localhost:3000/api';

/** Turn any HTTP failure into a message safe to show the user. */
export function errorMessage(e: unknown): string {
  if (e instanceof HttpErrorResponse) {
    if (e.status === 0) return 'Cannot reach the server. Please try again.';
    const body = e.error as { error?: string; details?: { path: string; message: string }[] } | null;
    if (body?.details?.length) return body.details.map((d) => `${d.path}: ${d.message}`).join(', ');
    return body?.error ?? `Request failed (${e.status})`;
  }
  return 'Something went wrong';
}

export interface TaskFilter {
  status?: TaskStatus;
  q?: string;
  page: number;
  pageSize: number;
}

@Injectable({ providedIn: 'root' })
export class Api {
  private http = inject(HttpClient);

  projects = () => this.http.get<Project[]>(`${API_URL}/projects`);
  createProject = (b: { name: string; description?: string }) => this.http.post<Project>(`${API_URL}/projects`, b);
  project = (id: number) => this.http.get<ProjectDetail>(`${API_URL}/projects/${id}`);
  addMember = (id: number, email: string) => this.http.post(`${API_URL}/projects/${id}/members`, { email });

  tasks(projectId: number, f: TaskFilter) {
    let params = new HttpParams().set('page', f.page).set('pageSize', f.pageSize);
    if (f.status) params = params.set('status', f.status);
    if (f.q) params = params.set('q', f.q);
    return this.http.get<Page<Task>>(`${API_URL}/projects/${projectId}/tasks`, { params });
  }
  createTask = (projectId: number, b: Partial<Task> & { title: string }) =>
    this.http.post<Task>(`${API_URL}/projects/${projectId}/tasks`, b);
  task = (id: number) => this.http.get<TaskDetail>(`${API_URL}/tasks/${id}`);
  updateTask = (id: number, b: Partial<Task>) => this.http.patch<Task>(`${API_URL}/tasks/${id}`, b);
  deleteTask = (id: number) => this.http.delete<void>(`${API_URL}/tasks/${id}`);
  addComment = (id: number, body: string) => this.http.post<TaskComment>(`${API_URL}/tasks/${id}/comments`, { body });
}
