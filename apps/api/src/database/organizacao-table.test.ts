import { getTableConfig, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';

import { organizacaoColumns, organizacaoTableRules } from './organizacao-table.js';

const exemplo = pgTable(
  'exemplo',
  {
    id: uuid('id').primaryKey(),
    ...organizacaoColumns(),
    nome: text('nome').notNull(),
  },
  (table) => organizacaoTableRules(table),
);

describe('atalho das tabelas da organização', () => {
  it('o atalho declara a coluna, a unicidade composta e a política canónica', () => {
    const config = getTableConfig(exemplo);

    const coluna = config.columns.find((column) => column.name === 'organizacao_id');
    expect(coluna?.getSQLType()).toBe('uuid');
    expect(coluna?.notNull).toBe(true);

    expect(config.foreignKeys.map((key) => key.reference())).toEqual([
      expect.objectContaining({
        columns: [expect.objectContaining({ name: 'organizacao_id' })],
        foreignColumns: [expect.objectContaining({ name: 'id' })],
      }),
    ]);
    expect(config.uniqueConstraints.map((u) => u.columns.map((c) => c.name))).toEqual([
      ['organizacao_id', 'id'],
    ]);
    expect(config.indexes[0]?.config.columns.map((c) => (c as { name: string }).name)).toEqual([
      'organizacao_id',
    ]);
    expect(config.policies).toHaveLength(1);
    expect(config.policies[0]).toMatchObject({
      name: 'isolamento_organizacao',
      as: 'permissive',
      for: 'all',
    });
  });
});
