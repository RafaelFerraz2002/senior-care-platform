import { generateDrizzleJson, generateMigration } from 'drizzle-kit/api';
import { sql } from 'drizzle-orm';
import { foreignKey, pgTable, text, uuid } from 'drizzle-orm/pg-core';

import { organizacaoColumns, organizacaoTableRules, organizacoes } from '../src/database/index.js';

// Tabelas da organização feitas com o atalho (organizacaoColumns, organizacaoTableRules), tal como as do
// #16 o vão ser. Só existem nas bases clonadas dos testes de isolamento e de chaves compostas.

export const testeIsolamento = pgTable(
  'teste_isolamento',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuid_generate_v7()`),
    ...organizacaoColumns(),
    nome: text('nome').notNull(),
  },
  (table) => organizacaoTableRules(table),
);

export const testeIsolamentoFilha = pgTable(
  'teste_isolamento_filha',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuid_generate_v7()`),
    ...organizacaoColumns(),
    maeId: uuid('mae_id').notNull(),
  },
  (table) => [
    ...organizacaoTableRules(table),
    foreignKey({
      columns: [table.organizacaoId, table.maeId],
      foreignColumns: [testeIsolamento.organizacaoId, testeIsolamento.id],
    }),
  ],
);

/**
 * O SQL que o drizzle-kit gera para as tabelas de teste, a partir do schema já migrado (organizacoes).
 * É o mesmo caminho do `pnpm db:generate`, por isso prova o atalho e não um SQL escrito à mão.
 */
export async function testTablesSql(): Promise<string> {
  const before = generateDrizzleJson({ organizacoes });
  const after = generateDrizzleJson(
    { organizacoes, testeIsolamento, testeIsolamentoFilha },
    before.id,
  );
  const statements = await generateMigration(before, after);
  return statements.map((statement) => `${statement.trim().replace(/;$/, '')};`).join('\n');
}
