import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib';

const app = createApp();
const api = () => request(app);

async function register(email: string, name = 'User') {
  const res = await api().post('/api/auth/register').send({ email, name, password: 'password123' });
  expect(res.status).toBe(201);
  return { token: res.body.token as string, id: res.body.user.id as number };
}
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

describe('auth', () => {
  it('registers, logs in and returns /me', async () => {
    await register('a@test.dev', 'Alice');
    const login = await api().post('/api/auth/login').send({ email: 'a@test.dev', password: 'password123' });
    expect(login.status).toBe(200);
    const me = await api().get('/api/auth/me').set(auth(login.body.token));
    expect(me.body).toMatchObject({ email: 'a@test.dev', role: 'MEMBER' });
    expect(me.body.passwordHash).toBeUndefined();
  });

  it('rejects wrong password with a generic message', async () => {
    const bad = await api().post('/api/auth/login').send({ email: 'a@test.dev', password: 'wrongpass1' });
    const unknown = await api().post('/api/auth/login').send({ email: 'nobody@test.dev', password: 'wrongpass1' });
    expect(bad.status).toBe(401);
    expect(unknown.body.error).toBe(bad.body.error);
  });

  it('validates input and rejects duplicates', async () => {
    const invalid = await api().post('/api/auth/register').send({ email: 'nope', password: '1', name: '' });
    expect(invalid.status).toBe(400);
    expect(invalid.body.details.length).toBeGreaterThan(0);
    const dup = await api().post('/api/auth/register').send({ email: 'a@test.dev', name: 'X', password: 'password123' });
    expect(dup.status).toBe(409);
  });

  it('requires a token', async () => {
    expect((await api().get('/api/projects')).status).toBe(401);
    expect((await api().get('/api/projects').set(auth('garbage'))).status).toBe(401);
  });

  it('cannot self-assign ADMIN role at registration', async () => {
    const res = await api().post('/api/auth/register').send({ email: 'evil@test.dev', name: 'E', password: 'password123', role: 'ADMIN' });
    expect(res.body.user.role).toBe('MEMBER');
  });
});

describe('authorization', () => {
  let owner: { token: string; id: number };
  let outsider: { token: string; id: number };
  let projectId: number;

  beforeAll(async () => {
    owner = await register('owner@test.dev', 'Owner');
    outsider = await register('outsider@test.dev', 'Outsider');
    const p = await api().post('/api/projects').set(auth(owner.token)).send({ name: 'Secret' });
    projectId = p.body.id;
  });

  it("hides other users' projects (404, not 403)", async () => {
    expect((await api().get(`/api/projects/${projectId}`).set(auth(outsider.token))).status).toBe(404);
    const list = await api().get('/api/projects').set(auth(outsider.token));
    expect(list.body).toHaveLength(0);
  });

  it('blocks outsiders from reading or writing tasks', async () => {
    expect((await api().get(`/api/projects/${projectId}/tasks`).set(auth(outsider.token))).status).toBe(404);
    const w = await api().post(`/api/projects/${projectId}/tasks`).set(auth(outsider.token)).send({ title: 'hack' });
    expect(w.status).toBe(404);
  });

  it('only owner can add members; members cannot delete project', async () => {
    const add = await api().post(`/api/projects/${projectId}/members`).set(auth(outsider.token)).send({ email: 'outsider@test.dev' });
    expect(add.status).toBe(404);
    const ok = await api().post(`/api/projects/${projectId}/members`).set(auth(owner.token)).send({ email: 'outsider@test.dev' });
    expect(ok.status).toBe(201);
    // now a member: can see, but cannot delete
    expect((await api().get(`/api/projects/${projectId}`).set(auth(outsider.token))).status).toBe(200);
    expect((await api().delete(`/api/projects/${projectId}`).set(auth(outsider.token))).status).toBe(403);
  });

  it('admin can access any project', async () => {
    await prisma.user.update({ where: { id: outsider.id }, data: { role: 'ADMIN' } });
    const login = await api().post('/api/auth/login').send({ email: 'outsider@test.dev', password: 'password123' });
    const res = await api().get(`/api/projects/${projectId}`).set(auth(login.body.token));
    expect(res.status).toBe(200);
  });
});

describe('tasks', () => {
  let t: { token: string; id: number };
  let other: { token: string; id: number };
  let projectId: number;

  beforeAll(async () => {
    t = await register('tasks@test.dev', 'Tasker');
    other = await register('notmember@test.dev', 'Other');
    projectId = (await api().post('/api/projects').set(auth(t.token)).send({ name: 'P' })).body.id;
    for (let i = 1; i <= 25; i++) {
      await api()
        .post(`/api/projects/${projectId}/tasks`)
        .set(auth(t.token))
        .send({ title: `Task ${i}`, status: i % 2 ? 'TODO' : 'DONE' });
    }
  });

  it('paginates and filters on the server', async () => {
    const p1 = await api().get(`/api/projects/${projectId}/tasks?pageSize=10`).set(auth(t.token));
    expect(p1.body.total).toBe(25);
    expect(p1.body.items).toHaveLength(10);
    const p3 = await api().get(`/api/projects/${projectId}/tasks?pageSize=10&page=3`).set(auth(t.token));
    expect(p3.body.items).toHaveLength(5);
    const done = await api().get(`/api/projects/${projectId}/tasks?status=DONE`).set(auth(t.token));
    expect(done.body.total).toBe(12);
    const q = await api().get(`/api/projects/${projectId}/tasks?q=task 2`).set(auth(t.token));
    expect(q.body.total).toBe(7); // Task 2, 20..25
  });

  it('rejects invalid query params', async () => {
    expect((await api().get(`/api/projects/${projectId}/tasks?pageSize=1000`).set(auth(t.token))).status).toBe(400);
    expect((await api().get(`/api/projects/abc/tasks`).set(auth(t.token))).status).toBe(400);
  });

  it('rejects assigning a non-member', async () => {
    const res = await api().post(`/api/projects/${projectId}/tasks`).set(auth(t.token)).send({ title: 'x', assigneeId: other.id });
    expect(res.status).toBe(400);
  });

  it('updates status, comments and deletes', async () => {
    const created = await api().post(`/api/projects/${projectId}/tasks`).set(auth(t.token)).send({ title: 'Flow' });
    const id = created.body.id;
    const upd = await api().patch(`/api/tasks/${id}`).set(auth(t.token)).send({ status: 'IN_PROGRESS' });
    expect(upd.body.status).toBe('IN_PROGRESS');
    const bad = await api().patch(`/api/tasks/${id}`).set(auth(t.token)).send({ status: 'NOPE' });
    expect(bad.status).toBe(400);
    const c = await api().post(`/api/tasks/${id}/comments`).set(auth(t.token)).send({ body: 'looks good' });
    expect(c.status).toBe(201);
    const get = await api().get(`/api/tasks/${id}`).set(auth(t.token));
    expect(get.body.comments).toHaveLength(1);
    expect((await api().get(`/api/tasks/${id}`).set(auth(other.token))).status).toBe(404);
    expect((await api().delete(`/api/tasks/${id}`).set(auth(t.token))).status).toBe(204);
    expect((await api().get(`/api/tasks/${id}`).set(auth(t.token))).status).toBe(404);
  });
});

describe('platform', () => {
  it('health check hits the database', async () => {
    const res = await api().get('/health');
    expect(res.body).toEqual({ status: 'ok' });
  });
  it('unknown route returns JSON 404', async () => {
    const res = await api().get('/nope');
    expect(res.status).toBe(404);
    expect(res.body.error).toBeDefined();
  });
});
