-- Permissões ao nível da base de dados (ADR-002, multi-organização).
-- Corre no arranque do Postgres e em cada base clonada dos testes, por isso não nomeia a base.
-- Sem isto, qualquer papel se ligava, e o app podia criar tabelas temporárias, que ficariam a ser dele.
-- As permissões dentro da base (schema, tabelas) ficam nas migrações.
DO $$
BEGIN
  EXECUTE format('REVOKE CONNECT, TEMPORARY ON DATABASE %I FROM PUBLIC', current_database());
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO app', current_database());
END
$$;
