// O que o resto da API pode usar da camada da base de dados. A pool e a instância do Drizzle
// não saem daqui: todo o acesso a dados da organização passa pelo withOrganizacao (ADR-002).
export { DatabaseModule } from './database.module.js';
export { DatabaseService, MissingOrganizacaoError, type Transaction } from './database.service.js';
export { applyMigrations } from './migrate.js';
export { organizacaoColumns, organizacaoTableRules } from './organizacao-table.js';
export { organizacoes } from './schema.js';
