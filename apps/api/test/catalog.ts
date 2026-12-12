import type { TestDatabase } from './test-database.js';

// Verificador do catálogo do Postgres (ADR-002, multi-organização, teste obrigatório "catálogo").
// Olha para tudo a que o papel app chega, em todos os schemas, e devolve a lista de problemas: uma frase
// por problema, com o nome do objeto. A lista vazia quer dizer "tudo certo".
// Apanha sozinho as tabelas que ainda não existem: cada tabela nova é da organização (e tem de seguir as
// regras) ou entra na lista das tabelas da plataforma abaixo, com revisão no PR.

/** O texto que o Postgres guarda para a política canónica (não é o texto escrito na migração). */
export const CANONICAL_EXPRESSION =
  '(organizacao_id = ( SELECT organizacao_atual() AS organizacao_atual))';
export const CANONICAL_POLICY = 'isolamento_organizacao';

interface ExpectedPolicy {
  name: string;
  /** Como no pg_policy: r (SELECT), a (INSERT), w (UPDATE), d (DELETE) ou * (todas). */
  command: string;
  using: string | null;
  check: string | null;
}

interface PlatformTable {
  /** As permissões do app, por ordem alfabética. */
  privileges: string[];
  policies: ExpectedPolicy[];
}

/**
 * Tabelas da plataforma: não têm organizacao_id. Cada entrada nova precisa de um motivo e de revisão.
 */
export const PLATFORM_TABLES: Record<string, PlatformTable> = {
  // O app só lê a linha da sua organização.
  organizacoes: {
    privileges: ['SELECT'],
    policies: [
      {
        name: 'organizacao_propria',
        command: 'r',
        using: '(id = ( SELECT organizacao_atual() AS organizacao_atual))',
        check: null,
      },
    ],
  },
};

/** Funções SECURITY DEFINER permitidas (ADR-002, funções restritas). Cada entrada precisa de revisão. */
export const RESTRICTED_FUNCTIONS: string[] = [];

interface Policy {
  name: string;
  command: string;
  permissive: boolean;
  roles: string[];
  using: string | null;
  check: string | null;
}

interface ForeignKey {
  name: string;
  target: string;
  /** Pares "coluna -> coluna de destino", pela ordem da chave. */
  pairs: string[];
}

interface Relation {
  name: string;
  kind: 'r' | 'p' | 'f' | 'v' | 'm';
  rls: boolean;
  force: boolean;
  securityInvoker: boolean;
  hasRules: boolean;
  organizacaoId: { type: string; notNull: boolean } | null;
  policies: Policy[];
  foreignKeys: ForeignKey[];
  privileges: string[];
}

// Schemas do sistema ficam de fora: pg_catalog, information_schema, pg_toast, pg_temp…
const USER_SCHEMA = `n.nspname <> 'information_schema' AND n.nspname NOT LIKE 'pg\\_%'`;

const RELATIONS_QUERY = `
SELECT coalesce(json_agg(r ORDER BY r.name), '[]') FROM (
  SELECT c.oid::regclass::text AS name,
         c.relkind AS kind,
         c.relrowsecurity AS rls,
         c.relforcerowsecurity AS force,
         coalesce(EXISTS (SELECT 1 FROM unnest(c.reloptions) AS option
                           WHERE lower(option) IN ('security_invoker=true', 'security_invoker=on',
                                                   'security_invoker=1', 'security_invoker=yes')),
                  false) AS "securityInvoker",
         EXISTS (SELECT 1 FROM pg_rewrite w WHERE w.ev_class = c.oid AND w.rulename <> '_RETURN')
           AS "hasRules",
         (SELECT json_build_object('type', format_type(a.atttypid, a.atttypmod), 'notNull', a.attnotnull)
            FROM pg_attribute a
           WHERE a.attrelid = c.oid AND a.attname = 'organizacao_id' AND NOT a.attisdropped
         ) AS "organizacaoId",
         (SELECT coalesce(json_agg(json_build_object(
                   'name', p.polname,
                   'command', p.polcmd,
                   'permissive', p.polpermissive,
                   'roles', (SELECT coalesce(array_agg(CASE WHEN role = 0 THEN 'public'
                                                            ELSE pg_get_userbyid(role) END
                                                       ORDER BY 1), '{}')
                               FROM unnest(p.polroles) AS role),
                   'using', pg_get_expr(p.polqual, p.polrelid),
                   'check', pg_get_expr(p.polwithcheck, p.polrelid)) ORDER BY p.polname), '[]')
            FROM pg_policy p WHERE p.polrelid = c.oid
         ) AS policies,
         (SELECT coalesce(json_agg(json_build_object(
                   'name', k.conname,
                   'target', k.confrelid::regclass::text,
                   'pairs', (SELECT array_agg(src.attname || ' -> ' || dst.attname ORDER BY key.position)
                               FROM unnest(k.conkey, k.confkey) WITH ORDINALITY AS key(src, dst, position)
                               JOIN pg_attribute src ON src.attrelid = k.conrelid AND src.attnum = key.src
                               JOIN pg_attribute dst ON dst.attrelid = k.confrelid AND dst.attnum = key.dst)
                 ) ORDER BY k.conname), '[]')
            FROM pg_constraint k WHERE k.conrelid = c.oid AND k.contype = 'f'
         ) AS "foreignKeys",
         ARRAY(SELECT privilege
                 FROM unnest(ARRAY['DELETE', 'INSERT', 'REFERENCES', 'SELECT', 'TRIGGER', 'TRUNCATE',
                                   'UPDATE']) AS privilege
                WHERE has_table_privilege('app', c.oid, privilege)
               UNION
               SELECT 'COLUMNS' WHERE has_any_column_privilege('app', c.oid, 'SELECT, INSERT, UPDATE, REFERENCES')
                                  AND NOT has_table_privilege('app', c.oid, 'SELECT, INSERT, UPDATE, REFERENCES')
               ORDER BY 1) AS privileges
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE c.relkind IN ('r', 'p', 'f', 'v', 'm') AND ${USER_SCHEMA}
) r`;

const SECURITY_DEFINER_QUERY = `
SELECT coalesce(json_agg(p.oid::regprocedure::text ORDER BY 1), '[]')
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
 WHERE p.prosecdef AND ${USER_SCHEMA} AND has_function_privilege('app', p.oid, 'EXECUTE')`;

const MIGRATIONS_QUERY = `
SELECT to_json(EXISTS (
  SELECT 1 FROM pg_namespace n
   WHERE n.nspname = 'drizzle'
     AND (has_schema_privilege('app', n.oid, 'USAGE') OR has_schema_privilege('app', n.oid, 'CREATE'))
))`;

/** Devolve os problemas do catálogo da base dada. Lista vazia: tudo certo. */
export async function checkCatalog(db: TestDatabase): Promise<string[]> {
  const relations = await db.queryJson<Relation[]>(RELATIONS_QUERY);
  const securityDefiners = await db.queryJson<string[]>(SECURITY_DEFINER_QUERY);
  const appReachesMigrations = await db.queryJson<boolean>(MIGRATIONS_QUERY);

  const reachable = relations.filter((relation) => relation.privileges.length > 0);
  const organizacaoTables = new Set(
    reachable.filter((r) => isTable(r) && !isPlatformTable(r)).map((r) => r.name),
  );

  const problems = reachable.flatMap((relation) => [
    ...checkRelation(relation, organizacaoTables),
    // Uma regra (CREATE RULE) corre com as permissões do dono da tabela e passa ao lado do RLS.
    ...(relation.hasRules ? [`${relation.name}: tem regras (CREATE RULE)`] : []),
  ]);
  for (const fn of securityDefiners) {
    if (!RESTRICTED_FUNCTIONS.includes(fn)) {
      problems.push(`${fn}: função SECURITY DEFINER fora da lista de funções restritas`);
    }
  }
  if (appReachesMigrations) {
    problems.push('drizzle: o app chega às tabelas de controlo das migrações');
  }
  return problems;
}

function checkRelation(relation: Relation, organizacaoTables: Set<string>): string[] {
  if (relation.kind === 'v') return checkView(relation);
  if (relation.kind === 'm') return [`${relation.name}: vista materializada acessível ao app`];
  if (isPlatformTable(relation)) return checkPlatformTable(relation);
  return checkOrganizacaoTable(relation, organizacaoTables);
}

function isPlatformTable(relation: Relation): boolean {
  return Object.hasOwn(PLATFORM_TABLES, relation.name);
}

function isTable(relation: Relation): boolean {
  return relation.kind === 'r' || relation.kind === 'p' || relation.kind === 'f';
}

function checkView(view: Relation): string[] {
  return view.securityInvoker ? [] : [`${view.name}: vista sem security_invoker`];
}

function checkRls(table: Relation): string[] {
  const problems: string[] = [];
  if (!table.rls) problems.push(`${table.name}: sem RLS`);
  if (table.force) problems.push(`${table.name}: com FORCE ROW LEVEL SECURITY`);
  return problems;
}

function samePolicy(actual: Policy, expected: ExpectedPolicy): boolean {
  return (
    actual.name === expected.name &&
    actual.command === expected.command &&
    actual.permissive &&
    actual.roles.length === 1 &&
    actual.roles[0] === 'app' &&
    actual.using === expected.using &&
    actual.check === expected.check
  );
}

function checkPolicies(table: Relation, expected: ExpectedPolicy[]): string[] {
  const matches =
    table.policies.length === expected.length &&
    expected.every((policy, index) => {
      const actual = table.policies[index];
      return actual !== undefined && samePolicy(actual, policy);
    });
  if (matches) return [];
  const names = table.policies.map((policy) => policy.name).join(', ') || 'nenhuma';
  return [
    `${table.name}: as políticas (${names}) não são exatamente ${expected.map((p) => p.name).join(', ')}`,
  ];
}

function checkPlatformTable(table: Relation): string[] {
  const expected = Object.hasOwn(PLATFORM_TABLES, table.name)
    ? PLATFORM_TABLES[table.name]
    : undefined;
  if (!expected) return [];
  const problems = [...checkRls(table), ...checkPolicies(table, expected.policies)];
  if (table.privileges.join(',') !== expected.privileges.join(',')) {
    problems.push(
      `${table.name}: o app tem as permissões ${table.privileges.join(', ')} em vez de ${expected.privileges.join(', ')}`,
    );
  }
  return problems;
}

/** O que o app pode fazer numa tabela da organização. O TRUNCATE ignora o RLS e apagaria tudo. */
const ORGANIZACAO_PRIVILEGES = ['DELETE', 'INSERT', 'SELECT', 'UPDATE'];

function checkOrganizacaoTable(table: Relation, organizacaoTables: Set<string>): string[] {
  const problems = [...checkRls(table)];
  const extra = table.privileges.filter((privilege) => !ORGANIZACAO_PRIVILEGES.includes(privilege));
  if (extra.length > 0) {
    problems.push(`${table.name}: o app tem permissões a mais (${extra.join(', ')})`);
  }
  const column = table.organizacaoId;
  if (!column || column.type !== 'uuid' || !column.notNull) {
    problems.push(`${table.name}: tabela da organização sem organizacao_id uuid NOT NULL`);
  }
  problems.push(
    ...checkPolicies(table, [
      {
        name: CANONICAL_POLICY,
        command: '*',
        using: CANONICAL_EXPRESSION,
        check: CANONICAL_EXPRESSION,
      },
    ]),
  );
  problems.push(...checkForeignKeys(table, organizacaoTables));
  return problems;
}

function checkForeignKeys(table: Relation, organizacaoTables: Set<string>): string[] {
  const problems: string[] = [];
  const toOrganizacoes = table.foreignKeys.some(
    (key) => key.target === 'organizacoes' && key.pairs.join(',') === 'organizacao_id -> id',
  );
  if (!toOrganizacoes) {
    problems.push(`${table.name}: sem chave estrangeira organizacao_id -> organizacoes(id)`);
  }
  for (const key of table.foreignKeys) {
    if (
      organizacaoTables.has(key.target) &&
      !key.pairs.includes('organizacao_id -> organizacao_id')
    ) {
      problems.push(
        `${table.name}: a chave estrangeira ${key.name} para ${key.target} não é composta com organizacao_id`,
      );
    }
  }
  return problems;
}
