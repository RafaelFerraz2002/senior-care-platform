#!/bin/bash
# Cria os papéis da base de dados (ADR-002, multi-organização). Corre só numa base vazia.
#   dono: dono da base e das tabelas; corre as migrações. A API nunca o usa.
#   app:  a API em execução. Não é dono de nada e não contorna o RLS.
# Nenhum dos dois é superutilizador nem tem BYPASSRLS.
set -euo pipefail

: "${DONO_DB_PASSWORD:?DONO_DB_PASSWORD em falta}"
: "${APP_DB_PASSWORD:?APP_DB_PASSWORD em falta}"

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -v dono_password="$DONO_DB_PASSWORD" -v app_password="$APP_DB_PASSWORD" \
  -v base="$POSTGRES_DB" <<'SQL'
CREATE ROLE dono LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB PASSWORD :'dono_password';
CREATE ROLE app LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB PASSWORD :'app_password';
-- No Postgres 17, o schema public pertence ao dono da base: passa a ser do dono.
ALTER DATABASE :"base" OWNER TO dono;
SQL
