import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { getContainerRuntimeClient } from 'testcontainers';
import { inject } from 'vitest';

import { TEMPLATE_DATABASE, TEST_PASSWORDS } from './test-constants.js';

declare module 'vitest' {
  export interface ProvidedContext {
    postgres: { containerId: string; host: string; port: number };
  }
}

/** As mesmas permissões ao nível da base que o docker compose aplica no arranque. */
const databasePrivilegesSql = readFileSync(
  new URL('../../../docker/postgres/init/02-database-privileges.sql', import.meta.url),
  'utf8',
);

export interface TestDatabase {
  name: string;
  /** URL com o papel app, o que a API usa. */
  appUrl: string;
  /** URL com o papel dono, para preparar dados que o app não pode criar (por exemplo, organizações). */
  donoUrl: string;
  /** URL para esta base com outro utilizador (papéis temporários dos testes, superutilizador). */
  urlFor(user: string, password: string): string;
  /**
   * SQL como superutilizador, pelo psql dentro do contentor: o teste inspeciona a base sem a API ter
   * de expor uma via de SQL arbitrário. Devolve as linhas, com as colunas separadas por `|`.
   */
  queryAsSuperuser(sql: string): Promise<string[]>;
  /** SQL como dono, pelo psql dentro do contentor. */
  queryAsDono(sql: string): Promise<string[]>;
  /** SQL como app, pelo psql dentro do contentor, sem passar pelo withOrganizacao. */
  queryAsApp(sql: string): Promise<string[]>;
  /** SQL (como superutilizador) que devolve um só valor JSON (json_agg, to_json…), já interpretado. */
  queryJson<T>(sql: string): Promise<T>;
  /** Apaga a base, mesmo com ligações abertas. */
  drop(): Promise<void>;
}

type Role = 'postgres' | 'dono' | 'app';

/**
 * Uma base nova para um ficheiro de teste, clonada da base modelo já migrada (ADR-005, testes).
 * Os ficheiros podem correr em paralelo: cada um só mexe na sua base.
 */
export async function createTestDatabase(name = testDatabaseName()): Promise<TestDatabase> {
  const client = await getContainerRuntimeClient();
  const container = client.container.getById(inject('postgres').containerId);

  async function psql(role: Role, database: string, sql: string): Promise<string[]> {
    const password = role === 'postgres' ? TEST_PASSWORDS.superuser : TEST_PASSWORDS[role];
    const { output, exitCode } = await client.container.exec(
      container,
      // -h 127.0.0.1: pela rede, com palavra-passe, como a API (o socket local confia em todos).
      ['psql', '-h', '127.0.0.1', '-U', role, '-d', database, '-v', 'ON_ERROR_STOP=1', '-Atc', sql],
      { env: { PGPASSWORD: password } },
    );
    if (exitCode !== 0) {
      throw new Error(`psql (${role}) falhou (${exitCode}): ${output}`);
    }
    return output.split('\n').filter((line) => line !== '');
  }

  await cloneTemplate((sql) => psql('postgres', 'postgres', sql), name);
  await psql('postgres', name, databasePrivilegesSql);

  const urlFor = (user: string, password: string) => testDatabaseUrl(name, user, password);

  return {
    name,
    appUrl: urlFor('app', TEST_PASSWORDS.app),
    donoUrl: urlFor('dono', TEST_PASSWORDS.dono),
    urlFor,
    queryAsSuperuser: (sql) => psql('postgres', name, sql),
    queryAsDono: (sql) => psql('dono', name, sql),
    queryAsApp: (sql) => psql('app', name, sql),
    queryJson: async <T>(sql: string) => {
      const rows = await psql('postgres', name, sql);
      return JSON.parse(rows.join('\n')) as T;
    },
    drop: async () => {
      await psql('postgres', 'postgres', `DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    },
  };
}

/** Um nome novo para uma base de teste. */
export function testDatabaseName(): string {
  return `scp_test_${randomUUID().replaceAll('-', '')}`;
}

/** URL para uma base de teste, mesmo que ainda não exista. */
export function testDatabaseUrl(name: string, user: string, password: string): string {
  const { host, port } = inject('postgres');
  return `postgresql://${user}:${password}@${host}:${port}/${name}`;
}

const CLONE_ATTEMPTS = 20;
const CLONE_RETRY_MS = 250;

/**
 * O Postgres recusa clonar uma base modelo enquanto outra sessão está ligada a ela, o que acontece
 * por instantes quando vários ficheiros clonam ao mesmo tempo. Tenta de novo nesse caso.
 */
async function cloneTemplate(run: (sql: string) => Promise<string[]>, name: string): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      await run(`CREATE DATABASE "${name}" TEMPLATE ${TEMPLATE_DATABASE} OWNER dono`);
      return;
    } catch (error) {
      const busy =
        error instanceof Error && error.message.includes('is being accessed by other users');
      if (!busy || attempt >= CLONE_ATTEMPTS) throw error;
      await new Promise((resolve) => setTimeout(resolve, CLONE_RETRY_MS));
    }
  }
}
