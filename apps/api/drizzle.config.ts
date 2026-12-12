import { defineConfig } from 'drizzle-kit';

// Só o `drizzle-kit generate` usa este ficheiro: gera o SQL a partir do schema, sem ligar à base.
// As migrações aplicam-se com `pnpm db:migrate` (src/database/migrate-cli.ts).
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/database/schema.ts',
  out: './drizzle',
});
