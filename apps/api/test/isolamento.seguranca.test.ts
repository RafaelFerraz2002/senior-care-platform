import type { INestApplication } from '@nestjs/common';
import { organizacoesDeTeste } from '@scp/fake-data';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from '../src/create-app.js';
import { DatabaseService, MissingOrganizacaoError, organizacoes } from '../src/database/index.js';
import { testeIsolamento, testTablesSql } from './test-schema.js';
import { createTestDatabase, type TestDatabase } from './test-database.js';

// ADR-002, teste obrigatório "isolamento A/B": no contexto da A, a B não existe.
// Usa a API real (createApp e withOrganizacao) com o papel app, e uma tabela feita com o atalho.
// O verificador do catálogo garante que todas as tabelas reais têm exatamente esta política.
describe('isolamento entre organizações', () => {
  const { a, b } = organizacoesDeTeste();
  const LINHA_A = '01900000-0000-7000-8000-00000000000a';
  const LINHA_B = '01900000-0000-7000-8000-00000000000b';
  let db: TestDatabase;
  let app: INestApplication;
  let database: DatabaseService;

  beforeAll(async () => {
    db = await createTestDatabase();
    // O dono prepara os dados: o app não cria organizações nem vê as linhas da outra organização.
    await db.queryAsDono(`
      ${await testTablesSql()}
      INSERT INTO organizacoes (id, nome) VALUES ('${a.id}', '${a.nome}'), ('${b.id}', '${b.nome}');
      INSERT INTO teste_isolamento (id, organizacao_id, nome)
        VALUES ('${LINHA_A}', '${a.id}', 'linha da A'), ('${LINHA_B}', '${b.id}', 'linha da B');`);
    app = await createApp(
      { databaseUrl: db.appUrl },
      { log: () => {}, error: () => {}, warn: () => {} },
    );
    await app.init();
    database = app.get(DatabaseService);
  });

  afterAll(async () => {
    await app?.close();
    await db?.drop();
  });

  /** A mensagem do erro do Postgres, que o Drizzle embrulha no `cause`. */
  function causeOf(error: unknown): string {
    return String((error as { cause?: unknown } | undefined)?.cause ?? error);
  }

  /** O nome da linha da B visto pelo dono, que não está sujeito ao RLS. */
  async function nomeDaLinhaB(): Promise<string[]> {
    return db.queryAsDono(`SELECT nome FROM teste_isolamento WHERE id = '${LINHA_B}'`);
  }

  it('não lê linhas da B', async () => {
    const linhas = await database.withOrganizacao(a.id, (tx) => tx.select().from(testeIsolamento));
    expect(linhas.map((linha) => linha.id)).toEqual([LINHA_A]);

    const procurada = await database.withOrganizacao(a.id, (tx) =>
      tx.select().from(testeIsolamento).where(eq(testeIsolamento.id, LINHA_B)),
    );
    expect(procurada).toEqual([]);
  });

  it('alterar linhas da B afeta 0 linhas', async () => {
    const alteradas = await database.withOrganizacao(a.id, (tx) =>
      tx
        .update(testeIsolamento)
        .set({ nome: 'alterada pela A' })
        .where(eq(testeIsolamento.id, LINHA_B))
        .returning(),
    );
    expect(alteradas).toEqual([]);
    expect(await nomeDaLinhaB()).toEqual(['linha da B']);
  });

  it('mudar uma linha da A para a B falha', async () => {
    const error = await database
      .withOrganizacao(a.id, (tx) =>
        tx
          .update(testeIsolamento)
          .set({ organizacaoId: b.id })
          .where(eq(testeIsolamento.id, LINHA_A)),
      )
      .catch((caught: unknown) => caught);
    expect(causeOf(error)).toMatch(/row-level security policy/);
  });

  it('apagar linhas da B afeta 0 linhas', async () => {
    const apagadas = await database.withOrganizacao(a.id, (tx) =>
      tx.delete(testeIsolamento).where(eq(testeIsolamento.id, LINHA_B)).returning(),
    );
    expect(apagadas).toEqual([]);
    expect(await nomeDaLinhaB()).toEqual(['linha da B']);
  });

  it('inserir com o organizacao_id da B falha', async () => {
    const error = await database
      .withOrganizacao(a.id, (tx) =>
        tx.insert(testeIsolamento).values({ organizacaoId: b.id, nome: 'intrusa' }),
      )
      .catch((caught: unknown) => caught);
    expect(causeOf(error)).toMatch(/row-level security policy/);
    expect(
      await db.queryAsDono(`SELECT count(*) FROM teste_isolamento WHERE nome = 'intrusa'`),
    ).toEqual(['0']);
  });

  it('sem organização, as leituras devolvem 0 linhas', async () => {
    expect(await db.queryAsApp('SELECT count(*) FROM teste_isolamento')).toEqual(['0']);
    expect(await db.queryAsApp('SELECT count(*) FROM organizacoes')).toEqual(['0']);
  });

  it('sem organização, o withOrganizacao recusa-se a correr', async () => {
    await expect(
      database.withOrganizacao('', (tx) => tx.select().from(testeIsolamento)),
    ).rejects.toBeInstanceOf(MissingOrganizacaoError);
  });

  it('na organizacoes, a A só vê a sua linha', async () => {
    const vistas = await database.withOrganizacao(a.id, (tx) => tx.select().from(organizacoes));
    expect(vistas.map((organizacao) => organizacao.id)).toEqual([a.id]);
  });

  it('o app não cria organizações', async () => {
    const error = await database
      .withOrganizacao(a.id, (tx) =>
        tx.insert(organizacoes).values({ nome: 'Organização intrusa (fictícia)' }),
      )
      .catch((caught: unknown) => caught);
    expect(causeOf(error)).toMatch(/permission denied/);
    expect(await db.queryAsDono('SELECT count(*) FROM organizacoes')).toEqual(['2']);
  });
});
