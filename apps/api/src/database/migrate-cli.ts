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
  // Erros de ligação e de autenticação (08, 28, 3D, ou sem SQLSTATE) só mostram o código: a mensagem
  // traz o utilizador, o anfitrião ou a base, e vai parar aos logs do CI. Um erro de SQL mostra a
  // mensagem, que é sobre a migração e faz falta para a corrigir.
  // O Drizzle embrulha o erro do pg no `cause`.
  const pgError = ((error as { cause?: unknown }).cause ?? error) as {
    code?: string;
    message?: string;
  };
  const code = pgError.code;
  const sqlError = code !== undefined && /^[0-9A-Z]{5}$/.test(code) && !/^(08|28|3D)/.test(code);
  console.error(`As migrações falharam (${code ?? 'sem código'}).`);
  if (sqlError) console.error(pgError.message);
  process.exit(1);
}
