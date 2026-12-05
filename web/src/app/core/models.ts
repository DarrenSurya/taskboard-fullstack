export type Role = 'ADMIN' | 'MEMBER';
export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'DONE';
export type Priority = 'LOW' | 'MEDIUM' | 'HIGH';

export interface User {
  id: number;
  email: string;
  name: string;
  role: Role;
}
export interface AuthResponse {
  token: string;
  user: User;
}
export interface Project {
  id: number;
  name: string;
  description: string | null;
  ownerId: number;
  _count?: { tasks: number; members: number };
}
export interface Member {
  id: number;
  name: string;
  email: string;
}
export interface ProjectDetail extends Omit<Project, '_count'> {
  members: Member[];
}
export interface Task {
  id: number;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: Priority;
  dueDate: string | null;
  projectId: number;
  assigneeId: number | null;
  assignee: { id: number; name: string } | null;
}
export interface TaskComment {
  id: number;
  body: string;
  createdAt: string;
  author: { id: number; name: string };
}
export interface TaskDetail extends Task {
  comments: TaskComment[];
}
export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export const STATUS_LABEL: Record<TaskStatus, string> = {
  TODO: 'To do',
  IN_PROGRESS: 'In progress',
  DONE: 'Done',
};
