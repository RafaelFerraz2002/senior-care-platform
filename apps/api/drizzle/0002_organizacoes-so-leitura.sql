-- Migração escrita à mão (drizzle-kit generate --custom).
-- A organizacoes é uma tabela da plataforma: o app só a lê (e só a sua linha, pela política).
-- As permissões por omissão da 0000 deram-lhe também escrita, que aqui se retira.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON organizacoes FROM app;
