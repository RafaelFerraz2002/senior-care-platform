// pnpm db:migrate: aplica as migrações com o papel dono (MIGRATION_DATABASE_URL).
import process from 'node:process';

import { applyMigrations } from './migrate.js';

const url = process.env['MIGRATION_DATABASE_URL'];
if (!url) {
  console.error('Variável de ambiente em falta: MIGRATION_DATABASE_URL (ver o .env.example).');
  process.exit(1);
}

try {
  await applyMigrations(url);
  console.log('Migrações aplicadas.');
} catch (error) {
  // Só o código do erro: a mensagem do pg pode trazer o anfitrião ou o utilizador.
  const code = (error as { code?: string }).code ?? 'sem código';
  console.error(`As migrações falharam (${code}).`);
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
