import { organizacoesDeTeste } from '@scp/fake-data';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { testTablesSql } from './esquema-de-teste.js';
import { createTestDatabase, type TestDatabase } from './test-database.js';

// ADR-002, teste obrigatório "chaves compostas": uma linha de uma organização nunca aponta para uma
// linha de outra. A chave estrangeira inclui o organizacao_id, por isso o Postgres recusa a ligação,
// mesmo a quem não está sujeito ao RLS.
describe('chaves estrangeiras compostas', () => {
  const { a, b } = organizacoesDeTeste();
  const MAE_A = '01900000-0000-7000-8000-0000000000a1';
  const MAE_B = '01900000-0000-7000-8000-0000000000b1';
  let db: TestDatabase;

  beforeAll(async () => {
    db = await createTestDatabase();
    await db.queryAsDono(`
      ${await testTablesSql()}
      INSERT INTO organizacoes (id, nome) VALUES ('${a.id}', '${a.nome}'), ('${b.id}', '${b.nome}');
      INSERT INTO teste_isolamento (id, organizacao_id, nome)
        VALUES ('${MAE_A}', '${a.id}', 'mãe da A'), ('${MAE_B}', '${b.id}', 'mãe da B');`);
  });

  afterAll(async () => {
    await db?.drop();
  });

  it('aceita uma linha da A a apontar para uma linha da A', async () => {
    await expect(
      db.queryAsDono(
        `INSERT INTO teste_isolamento_filha (organizacao_id, mae_id) VALUES ('${a.id}', '${MAE_A}')`,
      ),
    ).resolves.toBeDefined();
  });

  it('recusa uma linha da A a apontar para uma linha da B', async () => {
    await expect(
      db.queryAsDono(
        `INSERT INTO teste_isolamento_filha (organizacao_id, mae_id) VALUES ('${a.id}', '${MAE_B}')`,
      ),
    ).rejects.toThrow(/violates foreign key constraint/);
  });
});
