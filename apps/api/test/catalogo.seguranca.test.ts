import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { checkCatalog } from './catalog.js';
import { testTablesSql } from './test-schema.js';
import { tabelaDaOrganizacaoSql, tabelaFilhaSql } from './test-tables.js';
import { createTestDatabase, type TestDatabase } from './test-database.js';

// O verificador do catálogo testa-se a si próprio: hoje ainda não há tabelas da organização, por isso
// um verificador avariado passaria sem ninguém dar por isso. Cada teste estraga de propósito um objeto,
// numa base clonada só para ele, e confirma que o problema certo aparece na lista.
describe('verificador do catálogo (ADR-002)', () => {
  let db: TestDatabase;

  beforeEach(async () => {
    db = await createTestDatabase();
  });

  afterEach(async () => {
    await db?.drop();
  });

  it('a base migrada não tem problemas no catálogo', async () => {
    expect(await checkCatalog(db)).toEqual([]);
  });

  it('aceita uma tabela da organização bem feita', async () => {
    await db.queryAsDono(`${tabelaDaOrganizacaoSql('mae')} ${tabelaFilhaSql('filha', 'mae')}`);
    expect(await checkCatalog(db)).toEqual([]);
  });

  it('aceita as tabelas feitas com o atalho do schema (organizacaoColumns e organizacaoTableRules)', async () => {
    await db.queryAsDono(await testTablesSql());
    expect(await checkCatalog(db)).toEqual([]);
  });

  it('aponta uma tabela da organização sem RLS', async () => {
    await db.queryAsDono(
      `${tabelaDaOrganizacaoSql('t')} ALTER TABLE t DISABLE ROW LEVEL SECURITY;`,
    );
    expect(await checkCatalog(db)).toContain('t: sem RLS');
  });

  it('aponta uma tabela da organização com FORCE', async () => {
    await db.queryAsDono(`${tabelaDaOrganizacaoSql('t')} ALTER TABLE t FORCE ROW LEVEL SECURITY;`);
    expect(await checkCatalog(db)).toContain('t: com FORCE ROW LEVEL SECURITY');
  });

  it('aponta uma tabela da organização com uma segunda política', async () => {
    await db.queryAsDono(
      `${tabelaDaOrganizacaoSql('t')} CREATE POLICY tudo ON t FOR SELECT TO app USING (true);`,
    );
    expect(await checkCatalog(db)).toContain(
      't: as políticas (isolamento_organizacao, tudo) não são exatamente isolamento_organizacao',
    );
  });

  it('aponta uma tabela da organização com uma política diferente da canónica', async () => {
    await db.queryAsDono(`
      ${tabelaDaOrganizacaoSql('t')}
      DROP POLICY isolamento_organizacao ON t;
      CREATE POLICY isolamento_organizacao ON t FOR ALL TO app
        USING (organizacao_id = (SELECT organizacao_atual()) OR true);`);
    expect(await checkCatalog(db)).toContain(
      't: as políticas (isolamento_organizacao) não são exatamente isolamento_organizacao',
    );
  });

  it('aponta uma tabela da organização com organizacao_id que aceita nulos', async () => {
    await db.queryAsDono(
      `${tabelaDaOrganizacaoSql('t')} ALTER TABLE t ALTER COLUMN organizacao_id DROP NOT NULL;`,
    );
    expect(await checkCatalog(db)).toContain(
      't: tabela da organização sem organizacao_id uuid NOT NULL',
    );
  });

  it('aponta uma tabela da organização sem chave estrangeira para organizacoes', async () => {
    await db.queryAsDono(`
      ${tabelaDaOrganizacaoSql('t')}
      ALTER TABLE t DROP CONSTRAINT t_organizacao_id_fkey;`);
    expect(await checkCatalog(db)).toContain(
      't: sem chave estrangeira organizacao_id -> organizacoes(id)',
    );
  });

  it('aponta uma chave estrangeira simples entre tabelas da organização', async () => {
    await db.queryAsDono(`
      ${tabelaDaOrganizacaoSql('mae')}
      ${tabelaDaOrganizacaoSql('filha')}
      ALTER TABLE filha ADD COLUMN mae_id uuid REFERENCES mae (id);`);
    expect(await checkCatalog(db)).toContain(
      'filha: a chave estrangeira filha_mae_id_fkey para mae não é composta com organizacao_id',
    );
  });

  it('aponta permissões a mais do app numa tabela da organização', async () => {
    await db.queryAsDono(`${tabelaDaOrganizacaoSql('t')} GRANT TRUNCATE ON t TO app;`);
    expect(await checkCatalog(db)).toContain('t: o app tem permissões a mais (TRUNCATE)');
  });

  it('aponta uma tabela com regras', async () => {
    await db.queryAsDono(`
      ${tabelaDaOrganizacaoSql('t')}
      CREATE RULE copia AS ON INSERT TO t DO ALSO NOTIFY t;`);
    expect(await checkCatalog(db)).toContain('t: tem regras (CREATE RULE)');
  });

  it('aponta uma vista sem security_invoker', async () => {
    await db.queryAsDono(`${tabelaDaOrganizacaoSql('t')} CREATE VIEW v AS SELECT * FROM t;`);
    expect(await checkCatalog(db)).toContain('v: vista sem security_invoker');
  });

  it('aceita uma vista com security_invoker', async () => {
    await db.queryAsDono(
      `${tabelaDaOrganizacaoSql('t')} CREATE VIEW v WITH (security_invoker = on) AS SELECT * FROM t;`,
    );
    expect(await checkCatalog(db)).toEqual([]);
  });

  it('aponta uma vista materializada acessível ao app', async () => {
    await db.queryAsDono(
      `${tabelaDaOrganizacaoSql('t')} CREATE MATERIALIZED VIEW mv AS SELECT * FROM t; GRANT SELECT ON mv TO app;`,
    );
    expect(await checkCatalog(db)).toContain('mv: vista materializada acessível ao app');
  });

  it('aponta uma função SECURITY DEFINER fora da lista', async () => {
    await db.queryAsDono(
      `CREATE FUNCTION todas() RETURNS bigint LANGUAGE sql SECURITY DEFINER AS 'SELECT count(*) FROM organizacoes';`,
    );
    expect(await checkCatalog(db)).toContain(
      'todas(): função SECURITY DEFINER fora da lista de funções restritas',
    );
  });

  it('aponta uma política diferente na organizacoes', async () => {
    await db.queryAsDono(`
      DROP POLICY organizacao_propria ON organizacoes;
      CREATE POLICY organizacao_propria ON organizacoes FOR SELECT TO app USING (true);`);
    expect(await checkCatalog(db)).toContain(
      'organizacoes: as políticas (organizacao_propria) não são exatamente organizacao_propria',
    );
  });

  it('aponta permissões a mais do app na organizacoes', async () => {
    await db.queryAsDono('GRANT INSERT ON organizacoes TO app;');
    expect(await checkCatalog(db)).toContain(
      'organizacoes: o app tem as permissões INSERT, SELECT em vez de SELECT',
    );
  });

  it('aponta o acesso do app às migrações', async () => {
    await db.queryAsDono('GRANT USAGE ON SCHEMA drizzle TO app;');
    expect(await checkCatalog(db)).toContain(
      'drizzle: o app chega às tabelas de controlo das migrações',
    );
  });
});
