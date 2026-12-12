import { organizacoesDeTeste } from '@scp/fake-data';
import { sql } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/test-database.js';
import { DatabaseService, type Transaction } from './database.service.js';

// ADR-002, teste obrigatório "pool": a organização nunca fica presa à ligação que volta à pool.
// Uma pool de uma só ligação obriga todos os pedidos a reutilizar a mesma ligação.
describe('a organização não passa de um pedido para o seguinte', () => {
  const { a, b } = organizacoesDeTeste();
  let db: TestDatabase;
  let pool: pg.Pool;
  let service: DatabaseService;

  /** Lê a organização diretamente na ligação, fora do withOrganizacao. */
  async function organizacaoNaLigacao(): Promise<string | null> {
    const { rows } = await pool.query<{ valor: string | null }>(
      `SELECT current_setting('app.organizacao_id', true) AS valor`,
    );
    return rows[0]?.valor ?? null;
  }

  async function organizacaoAtual(tx: Transaction): Promise<string | null> {
    const { rows } = await tx.execute<{ id: string | null }>(sql`SELECT organizacao_atual() AS id`);
    return rows[0]?.id ?? null;
  }

  beforeAll(async () => {
    db = await createTestDatabase();
    pool = new pg.Pool({ connectionString: db.appUrl, max: 1 });
    service = new DatabaseService(pool);
  });

  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });

  it('a ligação volta à pool sem a organização depois de um pedido', async () => {
    expect(await service.withOrganizacao(a.id, organizacaoAtual)).toBe(a.id);
    expect([null, '']).toContain(await organizacaoNaLigacao());
  });

  it('a ligação volta à pool sem a organização depois de um erro', async () => {
    await expect(
      service.withOrganizacao(a.id, async (tx) => {
        expect(await organizacaoAtual(tx)).toBe(a.id);
        throw new Error('falha de propósito');
      }),
    ).rejects.toThrow('falha de propósito');
    expect([null, '']).toContain(await organizacaoNaLigacao());
  });

  it('um pedido da B a seguir a um da A só vê a B', async () => {
    expect(await service.withOrganizacao(a.id, organizacaoAtual)).toBe(a.id);
    expect(await service.withOrganizacao(b.id, organizacaoAtual)).toBe(b.id);
  });
});
