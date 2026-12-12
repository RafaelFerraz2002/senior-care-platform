import { fileURLToPath } from 'node:url';

import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';

/** A pasta das migrações (apps/api/drizzle), encontrada a partir deste ficheiro e não do diretório de trabalho. */
const migrationsFolder = fileURLToPath(new URL('../../drizzle', import.meta.url));

/**
 * Aplica as migrações que faltam. O URL é o do papel dono (MIGRATION_DATABASE_URL), nunca o da API:
 * quem corre as migrações fica dono das tabelas, e o dono não está sujeito ao RLS.
 */
export async function applyMigrations(url: string): Promise<void> {
  const pool = new pg.Pool({ connectionString: url, max: 1 });
  try {
    await migrate(drizzle(pool), { migrationsFolder });
  } finally {
    await pool.end();
  }
}
