import { fileURLToPath } from 'node:url';

import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { TestProject } from 'vitest/node';

import { applyMigrations } from '../src/database/index.js';
import { TEMPLATE_DATABASE, TEST_PASSWORDS } from './test-constants.js';

const initDir = fileURLToPath(new URL('../../../docker/postgres/init', import.meta.url));
// Mensagem do Testcontainers quando não encontra nenhum Docker a correr.
const noRuntime = 'Could not find a working container runtime strategy';

let container: StartedPostgreSqlContainer | undefined;

/**
 * Um Postgres 17 por execução, com os mesmos scripts de arranque do docker compose (papéis dono e app).
 * A base modelo recebe as migrações uma vez, com o papel dono; cada ficheiro de teste clona-a
 * (test-database.ts). Os ficheiros recebem o contentor por `inject`.
 */
export async function setup(project: TestProject): Promise<void> {
  try {
    container = await new PostgreSqlContainer('postgres:17')
      .withDatabase(TEMPLATE_DATABASE)
      .withUsername('postgres')
      .withPassword(TEST_PASSWORDS.superuser)
      .withEnvironment({
        DONO_DB_PASSWORD: TEST_PASSWORDS.dono,
        APP_DB_PASSWORD: TEST_PASSWORDS.app,
      })
      .withCopyDirectoriesToContainer([{ source: initDir, target: '/docker-entrypoint-initdb.d' }])
      .start();
  } catch (cause) {
    // Só o "Docker indisponível" ganha a mensagem em português; qualquer outro erro passa com a sua.
    if (cause instanceof Error && cause.message.includes(noRuntime)) {
      throw new Error(
        'É preciso o Docker a correr para os testes de integração (pnpm test:integration).',
        { cause },
      );
    }
    throw cause;
  }

  const host = container.getHost();
  const port = container.getPort();
  await applyMigrations(
    `postgresql://dono:${TEST_PASSWORDS.dono}@${host}:${port}/${TEMPLATE_DATABASE}`,
  );

  project.provide('postgres', { containerId: container.getId(), host, port });
}

export async function teardown(): Promise<void> {
  await container?.stop();
}
