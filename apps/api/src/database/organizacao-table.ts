import { sql } from 'drizzle-orm';
import { pgPolicy, type PgColumn, unique, uuid } from 'drizzle-orm/pg-core';

import { appRole, organizacoes } from './schema.js';

/**
 * A coluna de todas as tabelas da organização (ADR-002, secção 2): `organizacao_id uuid NOT NULL`,
 * com chave estrangeira para `organizacoes(id)`. Usa-se com spread nas colunas do `pgTable`.
 */
export function organizacaoColumns() {
  return {
    organizacaoId: uuid('organizacao_id')
      .notNull()
      .references(() => organizacoes.id),
  };
}

/**
 * As regras de todas as tabelas da organização, para o terceiro argumento do `pgTable`:
 * - a unicidade `(organizacao_id, id)`, que as chaves estrangeiras compostas das outras tabelas usam;
 *   o seu índice começa por `organizacao_id`, por isso não é preciso outro só com essa coluna;
 * - a política canónica, a única da tabela (o drizzle-kit ativa o RLS sozinho quando há uma política).
 *
 * As chaves estrangeiras para outras tabelas da organização declaram-se à parte, sempre compostas:
 * `foreignKey({ columns: [t.organizacaoId, t.xId], foreignColumns: [x.organizacaoId, x.id] })`.
 * O verificador do catálogo (test/catalog.ts) recusa as que não o forem.
 */
export function organizacaoTableRules(table: { id: PgColumn; organizacaoId: PgColumn }) {
  const organizacaoAtual = sql`${table.organizacaoId} = (SELECT organizacao_atual())`;
  return [
    unique().on(table.organizacaoId, table.id),
    pgPolicy('isolamento_organizacao', {
      as: 'permissive',
      for: 'all',
      to: appRole,
      using: organizacaoAtual,
      withCheck: organizacaoAtual,
    }),
  ];
}
