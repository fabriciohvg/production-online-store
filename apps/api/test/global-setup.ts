import pg from 'pg';
import { createDb, createPool } from '../src/db/client.ts';
import { migrateToLatest } from '../src/db/migrate.ts';

/** Recreates the test database, so every run starts from the migrations alone. */
export default async function setup() {
  const url = new URL(process.env.DATABASE_URL ?? '');
  const name = url.pathname.slice(1);
  if (!name.endsWith('_test'))
    throw new Error(`Refusing to recreate "${name}": not a test database`);

  const adminUrl = new URL(url);
  adminUrl.pathname = '/postgres';
  const admin = new pg.Client({ connectionString: adminUrl.href });
  await admin.connect();
  await admin.query(`drop database if exists "${name}" with (force)`);
  await admin.query(`create database "${name}"`);
  await admin.end();

  const db = createDb(createPool(url.href, 1));
  await migrateToLatest(db);
  await db.destroy();
}
