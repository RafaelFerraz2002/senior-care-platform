# Base de dados multi-organização (#36): plano de implementação

> **Para quem executa:** usar o superpowers:subagent-driven-development (uma revisão por tarefa e uma revisão do branch inteiro no fim). Os passos usam caixas (`- [ ]`).

**Objetivo:** pôr em código o isolamento entre organizações do ADR-002 (multi-organização): papéis, Drizzle e a primeira migração, o `withOrganizacao`, e os testes que o provam sozinhos.

**Arquitetura:**

- **Papéis:** o `dono` corre as migrações e o `app` corre a API.
  - Os papéis e as permissões ao nível da base de dados criam-se no script de arranque do Postgres.
  - As permissões dentro da base criam-se nas migrações.
- **Camada da base de dados** (`apps/api/src/database/`): só ela fala com o Postgres e só exporta o `withOrganizacao`.
- **Testes:**
  - correm num Postgres por execução;
  - cada ficheiro tem a sua base, clonada de uma base modelo já migrada;
  - os testes de segurança usam um verificador do catálogo que se testa a si próprio.

**Stack:** PostgreSQL 17, Drizzle ORM 0.45.x, drizzle-kit 0.31.x, NestJS 12, Vitest 5, Testcontainers 12.

**Desenho:** `docs/superpowers/specs/2026-12-03-base-multi-organizacao-design.md`. É a autoridade: se o plano e o desenho discordarem, vale o desenho.

## Restrições globais

- **Nada de dados reais nem de segredos.** As palavras-passe do `.env.example` e dos testes são valores locais óbvios (`dono-local`, `app-de-teste`).
- **Nomes fixos, iguais em todo o lado:**

  | O quê                       | Nome                                         |
  | --------------------------- | -------------------------------------------- |
  | Papéis                      | `dono`, `app`                                |
  | Variável do Postgres        | `app.organizacao_id`                         |
  | Função da organização atual | `organizacao_atual()`                        |
  | Função de UUID              | `uuid_generate_v7()`                         |
  | Tabela                      | `organizacoes`                               |
  | Coluna                      | `organizacao_id`                             |
  | Política canónica           | `isolamento_organizacao`                     |
  | Política da `organizacoes`  | `organizacao_propria`                        |
  | Variáveis de ambiente       | `DONO_DB_PASSWORD`, `MIGRATION_DATABASE_URL` |
  | Pasta das migrações         | `apps/api/drizzle/`                          |

- **Versões:** Drizzle `drizzle-orm` 0.45.x e `drizzle-kit` 0.31.x, fixadas como as outras dependências (sem `^`). Não usar a 1.0 beta.
- **Política canónica**, igual em todas as tabelas da organização e a única nessa tabela:
  ```sql
  CREATE POLICY isolamento_organizacao ON <tabela> AS PERMISSIVE FOR ALL TO app
    USING (organizacao_id = (SELECT organizacao_atual()))
    WITH CHECK (organizacao_id = (SELECT organizacao_atual()));
  ```
  RLS ativo, **nunca** `FORCE`.
- **Lint de fronteiras:** só `apps/api/src/database/` importa o `pg` e o `drizzle-orm/node-postgres`. Nenhuma exceção ao lint se cria sem perguntar ao dono (CLAUDE.md).
- **Testes de segurança:** os testes de catálogo, papéis, isolamento, pool, chaves compostas e o papel da API são `*.seguranca.test.ts`. Não têm `skip`, quarentena nem `v8 ignore`.
- **Língua e nomes:** os nomes dos testes são frases em português. O código segue a convenção do `CLAUDE.md`: o negócio em português, a técnica em inglês.

## Pontos a vigiar

1. **Os papéis existem no servidor inteiro, não em cada base.** Um teste que crie um papel (por exemplo, um papel com `BYPASSRLS` para provar a recusa) usa um nome único e apaga-o no fim. Nunca se altera o `app` nem o `dono` num teste, porque os outros ficheiros correm ao mesmo tempo no mesmo servidor.
2. **Clonar a mesma base modelo em paralelo** pode falhar com "source database is being accessed by other users". O clone tem de resistir a vários ficheiros a arrancar ao mesmo tempo: tenta de novo, ou faz os clones um de cada vez com um bloqueio. Verifica-se a correr a suíte inteira, e não um ficheiro só.
3. **O texto da política guardado pelo Postgres não é o texto escrito.** Por exemplo, `(SELECT organizacao_atual())` fica `( SELECT organizacao_atual() AS organizacao_atual)`. O verificador compara com o texto guardado, obtido do próprio Postgres e fixado numa constante. O teste de que a base migrada está limpa confirma que a constante está certa.
4. **O `pg_dump`, o dono e o `FORCE`:** o dono fica de fora do RLS por ser dono (ADR-002). Por isso, o dono vê tudo nos testes, e só o `app` prova o isolamento.
5. **O teste do `/saude` com a base em baixo** passa a apagar à força a sua própria base clonada (`DROP DATABASE … WITH (FORCE)`). Nunca pára o contentor, que é partilhado pelos outros ficheiros.

---

### Tarefa 1: organizações A e B no gerador de dados fictícios

**Ficheiros:** `packages/fake-data/src/index.ts`, `packages/fake-data/src/index.test.ts`.

**Interfaces:**

- **Produz:**
  - `interface OrganizacaoFicticia { id: string; nome: string }`;
  - o método `organizacao(): OrganizacaoFicticia` no `FakeDataGenerator`;
  - `organizacoesDeTeste(): { a: OrganizacaoFicticia; b: OrganizacaoFicticia }`, sempre da semente 2026.
- **O `id`** é um UUID v7 feito a partir do faker:
  - 48 bits de tempo, com a `referenceDate` que já existe mais um desvio tirado do faker, para não haver dois ids iguais;
  - a versão 7 e a variante RFC 4122;
  - o resto aleatório do faker.

  Sem dependências novas.

**Passos:**

- [ ] **Testes:**
  - `'a mesma semente gera a mesma organização'`;
  - `'o id da organização é um UUID v7'`: verifica `/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/`;
  - `'as organizações A e B são diferentes e iguais em todas as execuções'`: `a.id !== b.id`, `a.nome !== b.nome`, e duas chamadas a `organizacoesDeTeste()` dão o mesmo resultado.

  Devem falhar antes do código.

- [ ] Implementar.
- [ ] Verificar: `pnpm --filter @scp/fake-data test` e `pnpm lint` passam.
- [ ] Commit: `feat(fake-data): organizações A e B com ids fixos`.

### Tarefa 2: papéis, Drizzle, primeira migração e bases clonadas para os testes

**Ficheiros:**

- **Script de arranque:**
  - `docker/postgres/init/01-app-role.sh` passa a `01-roles.sh`: cria o `dono` e o `app`, e torna o `dono` dono da base;
  - novo `docker/postgres/init/02-database-privileges.sql`.
- **Configuração:** `docker-compose.yml`, `.env.example`, `turbo.json`.
- **API:**
  - `apps/api/package.json`;
  - `apps/api/drizzle.config.ts`;
  - `apps/api/drizzle/` (as migrações geradas);
  - `apps/api/src/database/schema.ts`;
  - `apps/api/src/database/migrate.ts`;
  - `apps/api/src/database/migrate-cli.ts`;
  - `apps/api/src/database/index.ts`;
  - `apps/api/scripts/dev.mjs`.
- **Raiz:** `package.json`.
- **Testes:**
  - `apps/api/vitest.integration.config.ts`;
  - novos `apps/api/test/global-setup.ts` e `apps/api/test/test-database.ts`, que substituem `apps/api/test/test-postgres.ts`;
  - `apps/api/test/saude.integration.test.ts`;
  - novo `apps/api/test/migracoes.integration.test.ts`.
- **e2e:** `e2e/playwright.config.ts`.

**Interfaces:**

- **`02-database-privileges.sql`:** não depende do nome da base nem do nome do dono. Usa um bloco `DO` com `current_database()`, faz `REVOKE CONNECT, TEMP ON DATABASE … FROM PUBLIC` e `GRANT CONNECT … TO app`. O Postgres corre-o sozinho no arranque, e o clone dos testes corre o mesmo ficheiro.
- **`01-roles.sh`:**
  - lê a `DONO_DB_PASSWORD` e a `APP_DB_PASSWORD`;
  - cria o `dono` com `LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB` e faz `ALTER DATABASE … OWNER TO dono`;
  - cria o `app` como hoje.
- **`applyMigrations(url: string): Promise<void>`**, exportado pelo `index.ts` da camada. Usa o `migrate()` do Drizzle sobre a pasta `apps/api/drizzle/`, encontrada a partir do ficheiro e não do diretório de trabalho.
- **`migrate-cli.ts`:** lê o `MIGRATION_DATABASE_URL` (falha com uma mensagem em português se faltar) e chama o `applyMigrations`.
- **Scripts:**
  - na API: `"db:generate": "drizzle-kit generate"` e `"db:migrate": "node dist/database/migrate-cli.js"`;
  - na raiz: `"db:migrate": "turbo run build --filter=@scp/api && pnpm --filter @scp/api db:migrate"`.
- **`pnpm dev`:** o `apps/api/scripts/dev.mjs` aplica as migrações depois do primeiro `tsc` e antes de arrancar o node. No `turbo.json`, o `dev` passa a deixar passar o `MIGRATION_DATABASE_URL`.
- **e2e:** o comando do webServer da API passa a `build`, depois `db:migrate`, depois `start`. O `MIGRATION_DATABASE_URL` vem do `.env`.
- **As migrações, por ordem:**
  1. **`0000`, escrita à mão** (`drizzle-kit generate --custom`):
     - `uuid_generate_v7()`, função SQL `VOLATILE`, não `SECURITY DEFINER`, a partir do `gen_random_uuid()` e do `clock_timestamp()`;
     - `organizacao_atual()`, `STABLE`, com `SET search_path = pg_catalog, public`: `SELECT NULLIF(current_setting('app.organizacao_id', true), '')::uuid`;
     - `REVOKE ALL ON SCHEMA public FROM PUBLIC` e `GRANT USAGE ON SCHEMA public TO app`;
     - `ALTER DEFAULT PRIVILEGES GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app`, sem `FOR ROLE`.
  2. **`0001`, gerada a partir do `schema.ts`:** a tabela `organizacoes`:
     - `id uuid` como chave primária, com `DEFAULT uuid_generate_v7()`;
     - `nome text NOT NULL`;
     - `criado_em timestamptz NOT NULL DEFAULT now()`;
     - RLS e a política `organizacao_propria` (`FOR SELECT TO app USING (id = (SELECT organizacao_atual()))`), declarada com `pgPolicy` e `pgRole('app').existing()`.

     Se o drizzle-kit não gerar o RLS ou a política certos, acrescenta-se o SQL à mão no mesmo ficheiro.

  3. **`0002`, escrita à mão:** `REVOKE INSERT, UPDATE, DELETE ON organizacoes FROM app`.
- **Testes (`test/global-setup.ts`):**
  - arranca um `postgres:17` com os scripts de arranque e as palavras-passe de teste (incluindo a `DONO_DB_PASSWORD`);
  - aplica as migrações à base modelo (`scp_test`) com o URL do `dono`;
  - passa aos ficheiros de teste o id do contentor, o anfitrião, a porta e as palavras-passe, por `provide`/`inject` do Vitest;
  - pára o contentor no fim.
- **`createTestDatabase(): Promise<TestDatabase>`**, em `test/test-database.ts`:
  - faz `CREATE DATABASE <único> TEMPLATE scp_test OWNER dono`;
  - corre o `02-database-privileges.sql` nessa base;
  - devolve:
    ```ts
    {
      name: string;
      appUrl: string;
      donoUrl: string;
      queryAsSuperuser(sql: string): Promise<string[]>;
      queryAsApp(sql: string): Promise<string[]>;
      queryJson<T>(sql: string): Promise<T>;
      drop(): Promise<void>;
    }
    ```
  - corre o SQL de superutilizador e o do `app` pelo `psql` dentro do contentor, como hoje. Os testes em `test/` não importam o `pg`;
  - `queryJson` é um atalho para SQL que devolve uma só linha com `json_agg`/`to_json`;
  - `drop` usa `WITH (FORCE)`.

**Passos:**

- [ ] **Testes em `migracoes.integration.test.ts`:**
  - `'a base clonada tem as migrações aplicadas'`: a `organizacoes` existe;
  - `'a base clonada pertence ao dono'`;
  - `'o app liga-se à base clonada e não consegue criar tabelas temporárias'`;
  - `'o app só pode ler a organizacoes'`: `has_table_privilege` dá `SELECT` sim, e `INSERT`, `UPDATE` e `DELETE` não.
- [ ] **Teste unitário em `apps/api/src/config.test.ts`:** `'a configuração da API não lê o MIGRATION_DATABASE_URL'`. Só com o `MIGRATION_DATABASE_URL` definido, o `loadConfig` falha por falta do `DATABASE_URL`, e o `Config` não tem nenhum campo com esse valor.
- [ ] Mudar o `saude.integration.test.ts` para usar o `createTestDatabase`:
  - a consulta ao `pg_stat_activity` usa o nome do clone;
  - o teste "base em baixo" apaga à força o clone em vez de parar o contentor.
- [ ] Implementar.
- [ ] **Verificar:**
  - `pnpm --filter @scp/api test:integration` passa, com a suíte inteira e não só um ficheiro;
  - o `pnpm dev` com uma base recriada (`docker compose down -v`) aplica as migrações e o `/saude` responde ok;
  - `pnpm lint` e `pnpm typecheck` passam.
- [ ] Commit: `feat(api): papéis dono e app, Drizzle e primeira migração`.

### Tarefa 3: `withOrganizacao`

**Ficheiros:**

- `apps/api/src/database/database.service.ts` e `database.module.ts`;
- `index.ts` da camada;
- `packages/config/eslint/base.mjs`;
- novo `apps/api/src/database/pool.seguranca.test.ts`;
- novo `apps/api/src/database/database.service.test.ts` (unitário).

**Interfaces:**

- **`DatabaseService`:**
  - o construtor passa a receber um `pg.Pool`, e o `DatabaseModule` cria a pool a partir do URL numa `useFactory`;
  - **`withOrganizacao<T>(organizacaoId: string, fn: (tx: Transaction) => Promise<T>): Promise<T>`:**
    - lança um `MissingOrganizacaoError` se o id estiver vazio ou não for um UUID, antes de tocar na base;
    - abre uma transação do Drizzle;
    - faz `SELECT set_config('app.organizacao_id', $1, true)`;
    - corre a `fn`;
  - o `checkConnection()` fica como está.
- **`index.ts`** exporta o `DatabaseModule`, o `DatabaseService`, o `type Transaction`, o `MissingOrganizacaoError`, as tabelas do schema e o `applyMigrations`. A pool e a instância do Drizzle não se exportam.
- **Lint:** a regra do `pg` passa a cobrir também `drizzle-orm/node-postgres`, com a mesma mensagem adaptada.

**Passos:**

- [ ] **Testes:**
  - unitário: `'recusa correr sem organização'`, com `''`, `'abc'` e `undefined` forçado;
  - em `pool.seguranca.test.ts`, com a base clonada da tarefa 2 (o teste importa `../../test/test-database.js`) e uma pool de uma só ligação:
    - `'a ligação volta à pool sem a organização depois de um pedido'`: depois de um `withOrganizacao(A)`, um `pool.query("SELECT current_setting('app.organizacao_id', true)")` dá vazio ou nulo;
    - `'a ligação volta à pool sem a organização depois de um erro'`;
    - `'um pedido da B a seguir a um da A só vê a B'`: lê `organizacao_atual()` dentro de cada um.
- [ ] Implementar.
- [ ] **Verificar:**
  - os testes passam;
  - o `pnpm lint` passa;
  - um `import 'drizzle-orm/node-postgres'` temporário em `apps/api/src/modules/saude/` faz o lint falhar. Guarda-se a saída para o PR e desfaz-se a mudança.
- [ ] Commit: `feat(api): withOrganizacao com a organização limitada à transação`.

### Tarefa 4: a API recusa arrancar com um papel privilegiado

**Ficheiros:**

- `apps/api/src/database/database.service.ts`;
- novo `apps/api/src/database/check-role.ts`;
- novo `apps/api/test/papel-api.seguranca.test.ts`.

**Interfaces:**

- **`checkRole(client): Promise<void>`:** lança um `PrivilegedRoleError` com uma mensagem em português sem URL, utilizador nem anfitrião. Basta uma das condições:
  - o papel atual tem `rolsuper` ou `rolbypassrls`;
  - o papel atual ou um papel de que é membro (por `pg_has_role(…, 'MEMBER')`) é dono de alguma relação, função ou schema fora do `pg_catalog` e do `information_schema`.
- **No arranque** (`onApplicationBootstrap` do `DatabaseService`):
  - se a ligação falhar, regista um aviso e deixa a verificação para depois;
  - se a verificação falhar, lança o erro e a API não arranca.
- **Verificação adiada:**
  - o `withOrganizacao` espera pela verificação antes de correr, e só uma corre de cada vez;
  - se falhar, regista o erro (`fatal`) e chama `terminate()`;
  - `terminate()` vem das opções do construtor e é por omissão `process.exit(1)`. Os testes substituem-no.

**Passos:**

- [ ] **Testes (`papel-api.seguranca.test.ts`):**
  - `'arranca com o papel app'`;
  - `'recusa arrancar com o papel dono'`;
  - `'recusa arrancar com um papel com BYPASSRLS'`, com um papel temporário de nome único;
  - `'recusa arrancar com um superutilizador'`;
  - `'recusa arrancar com um papel membro do dono'`, com um papel temporário;
  - `'sem base de dados ao arrancar, termina no primeiro pedido se o papel for privilegiado'`: usa uma base que ainda não existe e é criada a seguir, e um `terminate` substituído;
  - `'a mensagem de erro não mostra o URL nem a palavra-passe'`.
- [ ] Implementar.
- [ ] Verificar: os testes de segurança e de integração passam.
- [ ] Commit: `feat(api): recusar arrancar com um papel que ignore o RLS`.

### Tarefa 5: verificador do catálogo e teste dos papéis

**Ficheiros:** novos `apps/api/test/catalogo.ts`, `apps/api/test/catalogo.seguranca.test.ts` e `apps/api/test/papeis.seguranca.test.ts`.

**Interfaces:**

- **`checkCatalog(db: TestDatabase): Promise<string[]>`:** devolve a lista de problemas, uma frase em português por problema e com o nome do objeto. A lista vazia quer dizer "tudo certo".
- **Listas explícitas** no topo do ficheiro:
  - as tabelas da plataforma: `organizacoes`, com as permissões esperadas (`SELECT`) e a política `organizacao_propria`;
  - as funções restritas: vazia.
- **O que verifica:** as regras da decisão 7 do desenho, sobre tudo aquilo a que o `app` chega em todos os schemas, exceto o `pg_catalog` e o `information_schema`:
  - **tabelas e partições:** uma tabela fora da lista da plataforma é da organização e tem:
    - `organizacao_id uuid NOT NULL`;
    - `relrowsecurity` ligado e `relforcerowsecurity` desligado;
    - exatamente uma política, a canónica: o nome, `FOR ALL`, `TO app`, permissiva, e o `USING` e o `WITH CHECK` iguais à constante;
    - uma chave estrangeira para `organizacoes(id)`;
    - todas as chaves estrangeiras para outras tabelas fora da lista da plataforma com `organizacao_id` nas colunas de origem e de destino;
  - **tabelas da plataforma:** as permissões e a política da lista;
  - **vistas:** `security_invoker = true`;
  - **vistas materializadas:** sem nenhuma permissão do `app`;
  - **funções `SECURITY DEFINER`:** só as da lista;
  - **migrações:** o `app` não chega ao schema `drizzle`.

**Passos:**

- [ ] **Testes (`catalogo.seguranca.test.ts`):**
  - `'a base migrada não tem problemas no catálogo'`: espera `[]`;
  - um teste por cada objeto estragado de propósito, criados como `dono` num clone, cada um a confirmar que o problema certo aparece na lista:
    - `'aponta uma tabela da organização sem RLS'`;
    - `'… com FORCE'`;
    - `'… com uma segunda política'`;
    - `'… com organizacao_id que aceita nulos'`;
    - `'… sem chave estrangeira para organizacoes'`;
    - `'aponta uma chave estrangeira simples entre tabelas da organização'`;
    - `'aponta uma vista sem security_invoker'`;
    - `'aponta uma vista materializada acessível ao app'`;
    - `'aponta uma função SECURITY DEFINER fora da lista'`;
    - `'aponta uma política diferente na organizacoes'`;
  - `'aceita uma tabela da organização bem feita'`: uma tabela correta não dá nenhum problema. Prova que o verificador não acusa tudo.
- [ ] **Testes (`papeis.seguranca.test.ts`):** o `app`:
  - `'não é superutilizador nem tem BYPASSRLS'`;
  - `'não é dono de nenhum objeto'`;
  - `'não pertence a nenhum outro papel'`;
  - `'não pode criar objetos no schema public'`.
- [ ] Implementar.
- [ ] Verificar: `pnpm --filter @scp/api test:seguranca` passa.
- [ ] Commit: `test(api): verificador do catálogo e dos papéis do ADR-002`.

### Tarefa 6: isolamento A/B, chaves compostas e o atalho das tabelas da organização

**Ficheiros:**

- novo `apps/api/src/database/organizacao-table.ts` e o seu teste unitário `organizacao-table.test.ts`;
- `index.ts` da camada;
- novos `apps/api/test/isolamento.seguranca.test.ts` e `apps/api/test/chaves-compostas.seguranca.test.ts`.

**Interfaces:**

- **`organizacaoColumns()`:** devolve a coluna `organizacaoId`, `uuid('organizacao_id').notNull().references(() => organizacoes.id)`.
- **`organizacaoTableRules(table)`:** devolve o `unique` em `(organizacao_id, id)`, o índice que começa por `organizacao_id` e a política canónica (`pgPolicy`). É para usar no terceiro argumento do `pgTable`.
- O `index.ts` exporta os dois.
- **Testes de isolamento e de chaves compostas:**
  - criam, como `dono` e no seu clone, uma tabela de teste (`teste_isolamento`) com a política canónica, e uma filha (`teste_isolamento_filha`) com a chave composta para a mãe;
  - inserem a A e a B do `organizacoesDeTeste()` como `dono`;
  - usam a API real: `createApp` com o `appUrl` e `app.get(DatabaseService).withOrganizacao(...)`.

**Passos:**

- [ ] **Teste unitário:** `'o atalho declara a coluna, a unicidade composta e a política canónica'`, a ler o `getTableConfig` de uma tabela de exemplo.
- [ ] **Testes (`isolamento.seguranca.test.ts`), no contexto da A:**
  - `'não lê linhas da B'`;
  - `'alterar linhas da B afeta 0 linhas'`;
  - `'apagar linhas da B afeta 0 linhas'`;
  - `'inserir com o organizacao_id da B falha'`;
  - `'sem organização, as leituras devolvem 0 linhas'`: como `app`, sem passar pelo `withOrganizacao`, pelo `queryAsApp`;
  - `'na organizacoes, a A só vê a sua linha'`;
  - `'o app não cria organizações'`.
- [ ] **Teste (`chaves-compostas.seguranca.test.ts`):** `'recusa uma linha da A a apontar para uma linha da B'`, mesmo quando é o `dono` a inserir.
- [ ] Implementar.
- [ ] Verificar: os testes de segurança passam, e o verificador do catálogo continua a dar `[]` na base migrada.
- [ ] Commit: `test(api): isolamento A/B e chaves compostas do ADR-002`.

### Tarefa 7: documentação

**Ficheiros:** `CONTRIBUTING.md`.

**Passos:**

- [ ] Nova secção "Base de dados":
  - os papéis `dono` e `app` e o que cada um faz;
  - o `DATABASE_URL` e o `MIGRATION_DATABASE_URL`;
  - como se cria uma tabela da organização, com o `organizacaoColumns()`, o `organizacaoTableRules()` e as chaves estrangeiras compostas;
  - `pnpm --filter @scp/api db:generate` e `pnpm db:migrate`, e que as migrações escritas à mão usam o `--custom`;
  - o que os testes de catálogo apanham sozinhos, e que uma tabela nova da plataforma ou uma função restrita entra nas listas do `test/catalogo.ts`, com revisão;
  - recriar a base local (`docker compose down -v`) depois deste ticket.
- [ ] Os comandos novos entram na secção "Comandos".
- [ ] Verificar: `pnpm exec prettier --check CONTRIBUTING.md` passa.
- [ ] Commit: `docs: base de dados multi-organização no CONTRIBUTING`.

### Tarefa 8: provas, revisão e PR

Faz-se no fim, por quem coordena, e não por um subagente.

- [ ] **Provas da decisão 11 do desenho.** Cada uma é um commit temporário ou uma mudança local, que tem de pôr o teste indicado vermelho e depois volta atrás. Guarda-se a saída de cada uma.
  - segunda política `USING (true)` na tabela de teste → isolamento;
  - chave estrangeira simples na tabela de teste → chaves compostas;
  - `ALTER ROLE app BYPASSRLS` num contentor só para esta prova → papéis e papel da API;
  - `set_config(…, false)` → pool;
  - sem a política na `organizacoes` → catálogo e isolamento;
  - o import do driver num módulo (já feito na tarefa 3) → lint.
- [ ] **Revisões:**
  - a revisão do branch inteiro por um subagente Opus;
  - uma revisão contra o ADR-002 (multi-organização) e o ADR-006 (RGPD e segurança);
  - corrigir o que encontrarem.
- [ ] **PR:**
  - push e PR `feat(api): base de dados multi-organização com RLS e withOrganizacao`, com o template e `Closes #36`;
  - o #36 passa a "Em revisão";
  - o CI tem de estar verde, com o `seguranca` a correr os testes novos;
  - as provas ficam registadas num comentário do PR;
  - o merge só a pedido do dono.
