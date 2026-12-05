// Starts a throwaway local PostgreSQL (no Docker needed) for development.
// Usage: npm run db:local   -> then set DATABASE_URL=postgresql://postgres:postgres@localhost:54329/taskboard
import EmbeddedPostgres from 'embedded-postgres';

async function main() {
  const pg = new EmbeddedPostgres({
    databaseDir: './.pgdata',
    user: 'postgres',
    password: 'postgres',
    port: 54329,
    persistent: true,
  });
  try {
    await pg.initialise();
  } catch {
    /* already initialised */
  }
  await pg.start();
  try {
    await pg.createDatabase('taskboard');
  } catch {
    /* exists */
  }
  console.log('PostgreSQL ready: postgresql://postgres:postgres@localhost:54329/taskboard');
  process.on('SIGINT', async () => {
    await pg.stop();
    process.exit(0);
  });
}
main();
