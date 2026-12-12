// Tabelas que só existem nas bases clonadas dos testes. Ainda não há tabelas da organização reais
// (chegam com o #16): estas seguem as mesmas regras (ADR-002, secções 2 e 3) e servem para provar que
// a política canónica isola e que o verificador do catálogo distingue o certo do errado.

/** A política canónica, igual em todas as tabelas da organização e a única nessa tabela. */
export function politicaCanonicaSql(table: string): string {
  return `CREATE POLICY isolamento_organizacao ON ${table} AS PERMISSIVE FOR ALL TO app
    USING (organizacao_id = (SELECT organizacao_atual()))
    WITH CHECK (organizacao_id = (SELECT organizacao_atual()))`;
}

/** Uma tabela da organização bem feita: coluna, unicidade composta, chave para organizacoes e RLS. */
export function tabelaDaOrganizacaoSql(table: string): string {
  return `
    CREATE TABLE ${table} (
      id uuid NOT NULL DEFAULT uuid_generate_v7(),
      organizacao_id uuid NOT NULL REFERENCES organizacoes (id),
      nome text NOT NULL,
      PRIMARY KEY (id),
      UNIQUE (organizacao_id, id)
    );
    CREATE INDEX ON ${table} (organizacao_id);
    ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY;
    ${politicaCanonicaSql(table)};`;
}

/** Uma tabela filha com a chave estrangeira composta para a mãe: não aponta para linhas de outra organização. */
export function tabelaFilhaSql(table: string, parent: string): string {
  return `
    CREATE TABLE ${table} (
      id uuid NOT NULL DEFAULT uuid_generate_v7(),
      organizacao_id uuid NOT NULL REFERENCES organizacoes (id),
      ${parent}_id uuid NOT NULL,
      PRIMARY KEY (id),
      UNIQUE (organizacao_id, id),
      FOREIGN KEY (organizacao_id, ${parent}_id) REFERENCES ${parent} (organizacao_id, id)
    );
    CREATE INDEX ON ${table} (organizacao_id, ${parent}_id);
    ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY;
    ${politicaCanonicaSql(table)};`;
}
