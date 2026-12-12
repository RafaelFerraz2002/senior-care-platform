import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from './test-database.js';

describe('migrações e bases clonadas', () => {
  let db: TestDatabase;

  beforeAll(async () => {
    db = await createTestDatabase();
  });

  afterAll(async () => {
    await db?.drop();
  });

  it('a base clonada tem as migrações aplicadas', async () => {
    expect(
      await db.queryAsSuperuser(`SELECT to_regclass('public.organizacoes') IS NOT NULL`),
    ).toEqual(['t']);
  });

  it('a base clonada pertence ao dono', async () => {
    expect(
      await db.queryAsSuperuser(
        `SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname = current_database()`,
      ),
    ).toEqual(['dono']);
  });

  it('o app liga-se à base clonada', async () => {
    expect(await db.queryAsApp('SELECT current_user')).toEqual(['app']);
  });

  it('o app só pode ler a organizacoes', async () => {
    const privileges = await db.queryAsSuperuser(
      `SELECT p, has_table_privilege('app', 'organizacoes', p)
         FROM unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) AS p`,
    );
    expect(privileges).toEqual(['SELECT|t', 'INSERT|f', 'UPDATE|f', 'DELETE|f', 'TRUNCATE|f']);
  });
});
