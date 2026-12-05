import { execSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import EmbeddedPostgres from 'embedded-postgres';

// Integration tests run against a real PostgreSQL (not mocks), started on demand.
const PORT = 54330;
const DIR = './.pgdata-test';

let pg: EmbeddedPostgres;

export async function setup() {
  rmSync(DIR, { recursive: true, force: true });
  pg = new EmbeddedPostgres({ databaseDir: DIR, user: 'postgres', password: 'postgres', port: PORT, persistent: false });
  await pg.initialise();
  await pg.start();
  await pg.createDatabase('test');
  const url = `postgresql://postgres:postgres@localhost:${PORT}/test`;
  process.env.DATABASE_URL = url;
  execSync('npx prisma migrate deploy', { env: { ...process.env, DATABASE_URL: url }, stdio: 'inherit' });
}

export async function teardown() {
  await pg?.stop();
  rmSync(DIR, { recursive: true, force: true });
}
