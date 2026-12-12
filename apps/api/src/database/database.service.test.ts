import pg from 'pg';
import { afterAll, describe, expect, it } from 'vitest';

import { DatabaseService, MissingOrganizacaoError } from './database.service.js';

describe('DatabaseService.withOrganizacao', () => {
  // Pool preguiçosa para um endereço que não existe: se o withOrganizacao lhe tocasse, o teste falhava
  // com um erro de ligação e não com o MissingOrganizacaoError.
  const pool = new pg.Pool({ connectionString: 'postgresql://app:x@127.0.0.1:1/nenhuma' });
  const service = new DatabaseService(pool);

  afterAll(async () => {
    await pool.end();
  });

  it('recusa correr sem organização', async () => {
    let called = false;
    const fn = async () => {
      called = true;
    };
    for (const organizacaoId of ['', 'abc', undefined as unknown as string, '  ']) {
      await expect(service.withOrganizacao(organizacaoId, fn)).rejects.toBeInstanceOf(
        MissingOrganizacaoError,
      );
    }
    expect(called).toBe(false);
    expect(pool.totalCount).toBe(0);
  });
});
