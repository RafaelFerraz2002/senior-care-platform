-- Migração escrita à mão (drizzle-kit generate --custom). ADR-002, multi-organização.
-- Corre com o papel dono, que fica dono de tudo o que aqui se cria.

-- UUID v7 (RFC 9562): os primeiros 48 bits são o tempo em milissegundos, por isso os ids novos
-- ficam por ordem e os índices não se fragmentam. O Postgres 17 ainda não o traz.
-- Parte de um UUID v4 aleatório, troca os 48 bits iniciais pelo tempo e a versão de 4 para 7.
CREATE FUNCTION uuid_generate_v7() RETURNS uuid
  LANGUAGE sql VOLATILE PARALLEL SAFE
  SET search_path = pg_catalog
AS $$
  SELECT encode(
    set_bit(
      set_bit(
        overlay(uuid_send(gen_random_uuid())
                PLACING substring(int8send(floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint) FROM 3)
                FROM 1 FOR 6),
        52, 1),
      53, 1),
    'hex')::uuid
$$;
--> statement-breakpoint

-- A organização da transação atual, posta pelo withOrganizacao com set_config(..., true).
-- Sem organização dá NULL, e NULL nunca é igual a nada: as políticas não deixam passar nenhuma linha.
-- Não é SECURITY DEFINER: corre com as permissões de quem a chama.
CREATE FUNCTION organizacao_atual() RETURNS uuid
  LANGUAGE sql STABLE PARALLEL SAFE
  SET search_path = pg_catalog, public
AS $$
  SELECT NULLIF(current_setting('app.organizacao_id', true), '')::uuid
$$;
--> statement-breakpoint

-- O app usa o schema, mas não cria nada nele (não pode ser dono de nenhum objeto).
REVOKE ALL ON SCHEMA public FROM PUBLIC;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO app;
--> statement-breakpoint

-- As tabelas que o dono criar daqui para a frente dão leitura e escrita ao app.
-- Sem FOR ROLE: aplica-se a quem corre as migrações, seja qual for o nome do dono no ambiente.
-- Uma tabela da plataforma em que o app só lê retira as permissões a mais na sua migração.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app;
