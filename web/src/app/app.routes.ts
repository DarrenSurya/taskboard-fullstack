import { Routes } from '@angular/router';
import { authGuard } from './core/auth';

export const routes: Routes = [
  { path: 'login', loadComponent: () => import('./pages/login').then((m) => m.Login) },
  { path: '', pathMatch: 'full', canActivate: [authGuard], loadComponent: () => import('./pages/projects').then((m) => m.Projects) },
  { path: 'projects/:id', canActivate: [authGuard], loadComponent: () => import('./pages/board').then((m) => m.Board) },
  { path: '**', redirectTo: '' },
];
