import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from './test-database.js';

// ADR-002, teste obrigatório "papéis": o papel da API não contorna o RLS de nenhuma forma.
describe('o papel app', () => {
  let db: TestDatabase;

  beforeAll(async () => {
    db = await createTestDatabase();
  });

  afterAll(async () => {
    await db?.drop();
  });

  it('não é superutilizador nem tem BYPASSRLS', async () => {
    expect(
      await db.queryAsSuperuser(
        `SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = 'app'`,
      ),
    ).toEqual(['f|f']);
  });

  it('não é dono de nenhum objeto', async () => {
    const owned = await db.queryAsSuperuser(`
      SELECT 'relação ' || oid::regclass FROM pg_class WHERE relowner = 'app'::regrole
      UNION ALL SELECT 'função ' || oid::regprocedure FROM pg_proc WHERE proowner = 'app'::regrole
      UNION ALL SELECT 'schema ' || nspname FROM pg_namespace WHERE nspowner = 'app'::regrole
      UNION ALL SELECT 'tipo ' || oid::regtype FROM pg_type WHERE typowner = 'app'::regrole
      UNION ALL SELECT 'base ' || datname FROM pg_database WHERE datdba = 'app'::regrole`);
    expect(owned).toEqual([]);
  });

  it('não pertence a nenhum outro papel', async () => {
    expect(
      await db.queryAsSuperuser(
        `SELECT roleid::regrole FROM pg_auth_members WHERE member = 'app'::regrole`,
      ),
    ).toEqual([]);
  });

  it('não pode criar objetos em nenhum schema', async () => {
    expect(
      await db.queryAsSuperuser(`
        SELECT nspname FROM pg_namespace
         WHERE nspname <> 'information_schema' AND nspname NOT LIKE 'pg\\_%'
           AND has_schema_privilege('app', oid, 'CREATE')`),
    ).toEqual([]);
    await expect(db.queryAsApp('CREATE TABLE intrusa (x int)')).rejects.toThrow(
      /permission denied/,
    );
  });

  it('não pode criar tabelas temporárias', async () => {
    expect(
      await db.queryAsSuperuser(`SELECT has_database_privilege('app', current_database(), 'TEMP')`),
    ).toEqual(['f']);
    await expect(db.queryAsApp('CREATE TEMP TABLE t (x int)')).rejects.toThrow(/permission denied/);
  });
});
