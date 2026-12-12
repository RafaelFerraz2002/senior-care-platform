import { randomUUID } from 'node:crypto';

import type { INestApplication } from '@nestjs/common';
import { organizacoesDeTeste } from '@scp/fake-data';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  createTestDatabase,
  type TestDatabase,
  testDatabaseName,
  testDatabaseUrl,
} from '../../test/test-database.js';
import { TEST_PASSWORDS } from '../../test/test-constants.js';
import { createApp } from '../create-app.js';
import { PrivilegedRoleError } from './check-role.js';
import { DatabaseService } from './database.service.js';

// A API recusa-se a usar a base de dados com um papel que ignore o RLS: um DATABASE_URL errado
// (por exemplo, o utilizador que o fornecedor cria por omissão) desligaria o isolamento entre organizações.
describe('papel da base de dados usado pela API', () => {
  let db: TestDatabase;
  const temporaryRoles: string[] = [];
  const apps: INestApplication[] = [];

  /** Um papel com um nome único, apagado no fim: os papéis são do servidor e não de cada base. */
  async function createTemporaryRole(attributes: string): Promise<string> {
    const role = `teste_${randomUUID().replaceAll('-', '').slice(0, 16)}`;
    temporaryRoles.push(role);
    await db.queryAsSuperuser(
      `CREATE ROLE ${role} LOGIN PASSWORD '${TEST_PASSWORDS.app}' ${attributes}`.replace(
        'LOGIN PASSWORD',
        attributes.includes('NOLOGIN') ? 'PASSWORD' : 'LOGIN PASSWORD',
      ),
    );
    await db.queryAsSuperuser(`GRANT CONNECT ON DATABASE "${db.name}" TO ${role}`);
    return role;
  }

  async function startApi(databaseUrl: string): Promise<INestApplication> {
    const app = await createApp(
      { databaseUrl },
      { log: () => {}, error: () => {}, warn: () => {} },
    );
    apps.push(app);
    await app.init();
    return app;
  }

  beforeAll(async () => {
    db = await createTestDatabase();
  });

  afterEach(async () => {
    await Promise.allSettled(apps.splice(0).map((app) => app.close()));
  });

  afterAll(async () => {
    // Ao contrário da criação: um papel só se apaga depois dos que são membros dele.
    for (const role of temporaryRoles.reverse()) {
      await db.queryAsSuperuser(
        `REVOKE CONNECT ON DATABASE "${db.name}" FROM ${role}; DROP ROLE IF EXISTS ${role}`,
      );
    }
    await db?.drop();
  });

  it('arranca com o papel app', async () => {
    await expect(startApi(db.appUrl)).resolves.toBeDefined();
  });

  it('recusa arrancar com o papel dono', async () => {
    await expect(startApi(db.donoUrl)).rejects.toThrow(/é proprietário de objetos/);
  });

  it('recusa arrancar com um papel com BYPASSRLS', async () => {
    const role = await createTemporaryRole('BYPASSRLS');
    await expect(startApi(db.urlFor(role, TEST_PASSWORDS.app))).rejects.toThrow(/tem BYPASSRLS/);
  });

  it('recusa arrancar com um superutilizador', async () => {
    await expect(startApi(db.urlFor('postgres', TEST_PASSWORDS.superuser))).rejects.toThrow(
      /é superutilizador/,
    );
  });

  it('recusa arrancar com um papel membro de um papel com BYPASSRLS', async () => {
    const privileged = await createTemporaryRole('NOLOGIN BYPASSRLS');
    const role = await createTemporaryRole(`IN ROLE ${privileged}`);
    await expect(startApi(db.urlFor(role, TEST_PASSWORDS.app))).rejects.toThrow(/tem BYPASSRLS/);
  });

  it('recusa arrancar com um papel membro de um superutilizador', async () => {
    const privileged = await createTemporaryRole('NOLOGIN SUPERUSER');
    const role = await createTemporaryRole(`IN ROLE ${privileged}`);
    await expect(startApi(db.urlFor(role, TEST_PASSWORDS.app))).rejects.toThrow(
      /é superutilizador/,
    );
  });

  it('recusa arrancar com um papel com CREATEROLE', async () => {
    const role = await createTemporaryRole('CREATEROLE');
    await expect(startApi(db.urlFor(role, TEST_PASSWORDS.app))).rejects.toThrow(/tem CREATEROLE/);
  });

  it('recusa arrancar com um papel membro do dono', async () => {
    const role = await createTemporaryRole('IN ROLE dono');
    await expect(startApi(db.urlFor(role, TEST_PASSWORDS.app))).rejects.toThrow(
      /é proprietário de objetos/,
    );
  });

  it('sem base de dados ao arrancar, termina no primeiro pedido se o papel for privilegiado', async () => {
    // A base ainda não existe quando a API arranca; aparece depois, e o papel é o dono.
    const name = testDatabaseName();
    const pool = new pg.Pool({
      connectionString: testDatabaseUrl(name, 'dono', TEST_PASSWORDS.dono),
    });
    const terminate = vi.fn();
    const service = new DatabaseService(pool, { terminate });
    try {
      await expect(service.onApplicationBootstrap()).resolves.toBeUndefined();
      expect(terminate).not.toHaveBeenCalled();

      const late = await createTestDatabase(name);
      try {
        const { a } = organizacoesDeTeste();
        const fn = vi.fn();
        await expect(service.withOrganizacao(a.id, fn)).rejects.toBeInstanceOf(PrivilegedRoleError);
        expect(terminate).toHaveBeenCalledOnce();
        expect(fn).not.toHaveBeenCalled();
      } finally {
        await pool.end();
        await late.drop();
      }
    } finally {
      if (!pool.ended) await pool.end();
    }
  });

  it('a mensagem de erro não mostra o URL nem a palavra-passe', async () => {
    const error = await startApi(db.donoUrl).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(PrivilegedRoleError);
    const { message } = error as Error;
    const { hostname, port } = new URL(db.donoUrl);
    for (const secret of [db.donoUrl, TEST_PASSWORDS.dono, 'dono', hostname, port, db.name]) {
      expect(message).not.toContain(secret);
    }
  });
});
