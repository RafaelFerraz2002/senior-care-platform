import { sql } from 'drizzle-orm';
import { pgPolicy, pgRole, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

/** O papel da API. Cria-se na instalação (docker/postgres/init), não nas migrações. */
export const appRole = pgRole('app').existing();

/**
 * Tabela da plataforma (ADR-002, secção 2): não tem `organizacao_id`, o próprio `id` é a organização.
 * O `app` só lê, e só a linha da organização atual: a organização A não descobre que a B é cliente.
 * Criar organizações é do onboarding, com outro papel, num ticket futuro.
 */
export const organizacoes = pgTable(
  'organizacoes',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuid_generate_v7()`),
    nome: text('nome').notNull(),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    pgPolicy('organizacao_propria', {
      as: 'permissive',
      for: 'select',
      to: appRole,
      using: sql`${table.id} = (SELECT organizacao_atual())`,
    }),
  ],
);
