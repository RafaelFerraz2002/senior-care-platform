import type pg from 'pg';

/** A API está ligada com um papel que ignora o RLS, ou que o pode desligar. */
export class PrivilegedRoleError extends Error {
  constructor(reasons: string[]) {
    // Sem URL, utilizador nem anfitrião: só o que está errado e como se corrige.
    super(
      `A API recusa-se a usar a base de dados: o papel do DATABASE_URL ${reasons.join(', ')}. ` +
        'Use o papel app, que não é proprietário de nada e não contorna o RLS (ADR-002, multi-organização).',
    );
    this.name = 'PrivilegedRoleError';
  }
}

interface RoleRow {
  rolsuper: boolean;
  rolbypassrls: boolean;
  rolcreaterole: boolean;
  server_files: boolean;
  owns_objects: boolean;
}

// O papel atual, ou um papel de que é membro, é dono de alguma relação, função ou schema da base?
// Pela posse dos objetos e não pelo nome, porque o nome do dono muda de ambiente para ambiente.
// Ficam de fora os schemas do sistema (pg_catalog, information_schema, pg_toast, pg_temp…).
const ROLE_QUERY = `
  WITH user_schemas AS (
    SELECT oid, nspowner FROM pg_namespace
     WHERE nspname <> 'information_schema' AND nspname NOT LIKE 'pg\\_%'
  )
  -- Também conta um papel de que o atual é membro: com SET ROLE, passaria a ter esses atributos
  -- (por exemplo, os papéis de alguns fornecedores geridos são membros de um papel com BYPASSRLS).
  SELECT bool_or(x.rolsuper) AS rolsuper,
         bool_or(x.rolbypassrls) AS rolbypassrls,
         bool_or(x.rolcreaterole) AS rolcreaterole,
         bool_or(x.rolname IN ('pg_execute_server_program', 'pg_read_server_files',
                               'pg_write_server_files')) AS server_files,
         EXISTS (
           SELECT 1 FROM pg_class c JOIN user_schemas s ON s.oid = c.relnamespace
            WHERE pg_has_role(current_user, c.relowner, 'MEMBER')
           UNION ALL
           SELECT 1 FROM pg_proc p JOIN user_schemas s ON s.oid = p.pronamespace
            WHERE pg_has_role(current_user, p.proowner, 'MEMBER')
           UNION ALL
           SELECT 1 FROM user_schemas s WHERE pg_has_role(current_user, s.nspowner, 'MEMBER')
         ) AS owns_objects
    FROM pg_roles x
   WHERE pg_has_role(current_user, x.oid, 'MEMBER')`;

/**
 * Lança um PrivilegedRoleError se o papel da ligação (ou um papel de que é membro) for superutilizador,
 * tiver BYPASSRLS ou CREATEROLE, puder ler ou escrever ficheiros do servidor, ou for dono de algum
 * objeto: o dono de uma tabela fica de fora do RLS.
 * Um erro de ligação passa tal como vem.
 */
export async function checkRole(client: Pick<pg.Pool, 'query'>): Promise<void> {
  const { rows } = await client.query<RoleRow>(ROLE_QUERY);
  const role = rows[0];
  if (!role || role.rolsuper === null) {
    throw new PrivilegedRoleError(['não aparece no pg_roles']);
  }
  const reasons: string[] = [];
  if (role.rolsuper) reasons.push('é superutilizador');
  if (role.rolbypassrls) reasons.push('tem BYPASSRLS');
  if (role.rolcreaterole) reasons.push('tem CREATEROLE');
  if (role.server_files) reasons.push('chega aos ficheiros do servidor');
  if (role.owns_objects) reasons.push('é proprietário de objetos da base de dados');
  if (reasons.length > 0) {
    throw new PrivilegedRoleError(reasons);
  }
}
