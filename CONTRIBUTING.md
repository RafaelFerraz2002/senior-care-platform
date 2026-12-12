# Como contribuir

Todo o trabalho segue o processo do [ADR-004](docs/adr/004-processo-desenvolvimento.md) (processo de desenvolvimento e code review). Documentação, issues, PRs e mensagens ao utilizador escrevem-se em português de Portugal.

## Fluxo

1. **Todo o trabalho nasce de um issue.** Se não houver, cria-se antes de começar.
2. **Branch** `tipo/#nr-descricao` a partir de `main` atualizado, por exemplo `feat/#42-registo-atividade`.
3. **Commits** em [Conventional Commits](https://www.conventionalcommits.org/) (`feat(registo): …`, `fix(api): …`, `docs(adr): …`). Os hooks (lefthook) procuram segredos com o gitleaks (`brew install gitleaks`; sem ele, avisam e continuam), formatam e verificam ao fazer commit; não se contornam.
4. **PR para `main`** com o título em Conventional Commits e `Closes #nr` na descrição. A descrição vem do template (`.github/pull_request_template.md`): "O que muda", a checklist "Pronto?" e `Closes #nr`.
5. **Review:** o `/code-review` do Claude Code e o CodeRabbit comentam no PR. Cada conversa é corrigida, ou respondida com a justificação, e marcada como resolvida.
6. **Squash merge**, feito pelo dono do repositório ou pelo Claude Code a pedido explícito do dono, PR a PR (regras no `CLAUDE.md`, ponto 9). Antes do merge: CI verde, conversas resolvidas e PR atualizado com o `main`; num PR que mexe em RLS, autenticação, RGPD ou saúde, os testes de segurança e RGPD do ADR-005 existem e passam, sem exceções, e não há dados pessoais em logs nem no Sentry (ADR-006). O GitHub recusa o push direto para `main` (ver [Regras do `main`](#regras-do-main)).

## Definição de pronto

Segundo o ADR-004, um ticket está pronto quando:

1. cumpre todos os critérios de aceitação do issue;
2. tem testes para o comportamento novo e o CI está verde;
3. a documentação afetada está atualizada;
4. não tem dados reais nem segredos;
5. passou pelo review e tem todas as conversas resolvidas;
6. o dono fez o merge, ou pediu-o ao Claude Code, o que vale como aprovação, e o issue está em **Feito**.

## O que cada PR tem de trazer

Resumo do [ADR-005](docs/adr/005-estrategia-testes.md) (estratégia de testes), secção 3:

| Mudança                                    | Teste exigido                                                                                                    |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| Correção de um bug                         | Um teste que reproduz o bug e falha antes da correção.                                                           |
| Endpoint novo ou alterado                  | Integração com três casos: o normal; sem permissão (recusado); outra organização (não vê, não altera, 0 linhas). |
| Regra de negócio                           | Unitários, incluindo os limites (zero, máximo, datas na fronteira).                                              |
| Tabela, vista ou função nova               | O teste de catálogo do ADR-002 apanha-a sozinho; acrescenta-se ao gerador de dados fictícios.                    |
| Secção sensível nova (saúde, documentos…)  | O teste de consulta sensível do ADR-006 passa a cobri-la.                                                        |
| Ecrã ou módulo novo                        | O caminho feliz Playwright desse módulo.                                                                         |
| Fluxo crítico alterado                     | O teste ponta a ponta desse fluxo, atualizado.                                                                   |
| Só documentação ou configuração sem código | n/a.                                                                                                             |

Nas regras de negócio e nas correções de bugs, o teste escreve-se primeiro e vê-se falhar. Os testes de integração e ponta a ponta não simulam a base de dados nem a nossa API. Os nomes dos testes são frases em português.

## CI

Cada PR corre os checks abaixo (`.github/workflows/`). Todos, menos o `relatorio`, são obrigatórios para o merge (ver [Regras do `main`](#regras-do-main)). Os nomes são estáveis: o ruleset refere-os.

| Check          | O que verifica                                                                                          |
| -------------- | ------------------------------------------------------------------------------------------------------- |
| `lint-tipos`   | `pnpm lint` e a verificação de tipos dos pacotes afetados.                                              |
| `unitarios`    | Testes unitários e de componentes, com cobertura.                                                       |
| `integracao`   | Testes de integração com Postgres real, com cobertura.                                                  |
| `seguranca`    | Testes de segurança (`pnpm test:seguranca`). Sem eles, o resumo diz "Ainda não há testes de segurança." |
| `cobertura`    | Junta a cobertura dos três jobs acima e exige pelo menos 80% das linhas alteradas que contam.           |
| `e2e`          | Testes ponta a ponta com Playwright (Chromium e, no Registo Diário, iPad com WebKit).                   |
| `tamanho-apps` | Compila as apps e compara o JavaScript com o `app-sizes.json`.                                          |
| `relatorio`    | Publica o "Relatório do CI" no PR (ver abaixo). Não falha o PR por si.                                  |
| `titulo-pr`    | O título do PR tem de estar em Conventional Commits.                                                    |
| `segredos`     | O gitleaks varre todos os commits do PR à procura de segredos (chaves, tokens, passwords).              |

### Testes de segurança

Os testes de segurança têm o sufixo `.seguranca.test.ts`. Na API ficam em `apps/api/test/` (ou `apps/api/src/`); nos outros pacotes, ao lado do código. Só o `pnpm test:seguranca` os corre: o `pnpm test` e o `pnpm test:integration` excluem-nos. O `pnpm test:all` inclui-os.

### Cobertura

O que conta é o que está em `packages/config/vitest/coverage.mjs`: os ficheiros `.ts` em `src/` da API, das apps e dos pacotes `shared`, `fake-data` e `ci`. Ficam de fora os `.tsx`, os testes, o código gerado, as configurações, as migrações e os pontos de entrada (`main.ts`, `*-cli.ts`). Por isso, **a lógica das apps (hooks, estado, a fila offline) vive em ficheiros `.ts`; os `.tsx` só desenham e não contam para a cobertura**. Um PR sem linhas que contem (só docs ou só `.tsx`) passa este check.

### Relatório do CI

O job `relatorio` deixa no PR um comentário "Relatório do CI", atualizado a cada execução. Mostra a cobertura das linhas alteradas, a cobertura global dos pacotes testados neste PR (só informativa; junta unitários e integração dos pacotes que o `--affected` correu, por isso não é a cobertura do repositório) e as **exceções introduzidas pelo PR**. Conta como exceção, nas linhas acrescentadas:

- um `v8 ignore`;
- um teste desligado (`.skip(`, `.todo(`, `.fixme(`);
- um `eslint-disable`;
- um `@ts-ignore` ou `@ts-expect-error`;
- uma mudança ao `app-sizes.json`;
- uma vulnerabilidade ignorada no `auditConfig.ignoreGhsas` do `pnpm-workspace.yaml`;
- um segredo marcado como falso alarme: uma linha no `.gitleaksignore`, uma mudança ao `.gitleaks.toml` ou um comentário `gitleaks:allow`. O CI ignora estes comentários (`--ignore-gitleaks-allow`): um falso alarme só se declara no `.gitleaksignore`, que fica no diff.

O relatório só avisa: cada exceção precisa da aprovação do dono, como na secção seguinte. Se o job `cobertura` falhar, o relatório sai na mesma: abaixo de 80% mostra a percentagem e só diz "indisponível" se o job não chegou ao fim.

Hoje a lista `ignoreGhsas` está vazia. O `pnpm-workspace.yaml` tem uma substituição pontual (`js-yaml@4.2.0` passa a `4.3.2`), aprovada pelo dono: corrige a vulnerabilidade em vez de a ignorar, por isso não é uma exceção. Existe uma exceção aprovada: o teste offline do Registo Diário não corre no Firefox (limitação do Playwright; o motivo está no próprio teste, em `e2e/tests/registo.spec.ts`).

### Execução noturna

O workflow `noturno.yml` corre todos os dias às 3h (UTC) sobre o `main`, e também à mão. Tem quatro jobs:

- `e2e-browsers`: os testes ponta a ponta em Chromium, Firefox e WebKit (mais o iPad do dia a dia). Salta-se se o `main` não mudou desde a última execução com sucesso (numa execução à mão corre sempre). O Firefox só corre à noite. Localmente: `E2E_ALL_BROWSERS=1 pnpm test:e2e`, depois de `pnpm --filter @scp/e2e exec playwright install firefox webkit` (no CI corre na imagem oficial do Playwright).
- `dependencias`: `pnpm audit --audit-level high`.
- `segredos`: o gitleaks varre o histórico inteiro do `main`, porque as regras dele mudam e podem apanhar commits antigos.
- `issue`: se algum dos anteriores falhar, abre um issue com a label `noturno` ou, se já houver um aberto, acrescenta um comentário.

Os jobs `e2e-browsers`, `dependencias` e `segredos` só falham; é o `issue` que avisa. **O GitHub desliga os workflows agendados de um repositório sem atividade durante 60 dias.** Se o repositório ficar parado, convém ver na aba Actions se o "Noturno" continua ativo e voltar a ligá-lo se não estiver.

### Regras do `main`

O ruleset do `main` está em `.github/rulesets/main.json` e aplica as regras do ADR-004:

- só se entra por PR, sem aprovação obrigatória (o merge do dono vale como aprovação);
- os checks do CI têm de estar verdes, exceto o `relatorio`, e só contam se vierem do GitHub Actions;
- o branch tem de estar atualizado com o `main`: se outro PR entrou primeiro, carrega-se em "Update branch" e o CI corre de novo;
- todas as conversas do review resolvidas;
- só squash merge; sem force push nem eliminação do `main`.

O admin pode passar por cima das regras (bypass), mas só num PR: o push direto continua recusado. Usa-se só em emergência, por exemplo com o CI em baixo por uma falha externa, e com a justificação escrita no PR. Cada bypass fica registado no GitHub.

O CodeRabbit (`.coderabbit.yaml`) não é um check obrigatório: só comenta.

Uma mudança às regras faz-se no ficheiro, por PR, e depois aplica-se:

```sh
id=$(gh api repos/RafaelFerraz2002/senior-care-platform/rulesets --jq '.[] | select(.name == "main") | .id')
gh api -X PUT "repos/RafaelFerraz2002/senior-care-platform/rulesets/$id" --input .github/rulesets/main.json
```

## Base de dados

O isolamento entre organizações segue o [ADR-002](docs/adr/002-multi-tenancy.md) (multi-organização): tabelas partilhadas com `organizacao_id` e Row-Level Security (RLS) no Postgres. O desenho está em [`docs/superpowers/specs/2026-12-03-base-multi-organizacao-design.md`](docs/superpowers/specs/2026-12-03-base-multi-organizacao-design.md).

### Papéis e variáveis de ambiente

| Papel      | Para quê                                                                                                          | Variável                 |
| ---------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------ |
| `dono`     | Dono da base, das tabelas e das funções. Corre as migrações. A API nunca o usa.                                   | `MIGRATION_DATABASE_URL` |
| `app`      | A API em execução. Só lê e grava dados, não é dono de nada e não contorna o RLS.                                  | `DATABASE_URL`           |
| `postgres` | Superutilizador. Só cria a base e os papéis no arranque (`docker/postgres/init/`) e serve aos testes para clonar. | `POSTGRES_PASSWORD`      |

- O dono de uma tabela fica de fora do RLS. Por isso a API **recusa-se a arrancar** se o papel do `DATABASE_URL` for superutilizador, tiver `BYPASSRLS` ou for (ele ou um papel de que é membro) dono de algum objeto. Se a base não responder ao arranque, a verificação faz-se no primeiro `withOrganizacao`, e o processo termina se falhar.
- O papel `app` chama-se assim em todos os ambientes, porque as migrações o nomeiam. O nome do dono pode variar.
- **Base local criada antes do #36:** recriar com `docker compose down -v` (apaga os dados locais, que são fictícios). O script de arranque, que cria os papéis, só corre numa base vazia.

### Acesso aos dados: `withOrganizacao`

Todo o acesso a dados da organização passa por `DatabaseService.withOrganizacao(organizacaoId, tx => …)`. Abre uma transação, põe a organização com `set_config('app.organizacao_id', …, true)` (só para essa transação) e corre a função com o `tx` do Drizzle. Recusa-se a correr sem uma organização válida.

- A organização vem sempre da sessão autenticada, **nunca** do cliente (corpo, query ou cabeçalhos do pedido).
- Só `apps/api/src/database/` importa o `pg` e o `drizzle-orm/node-postgres`: o lint recusa o resto. Os módulos podem usar o resto do `drizzle-orm` (`eq`, `and`…) para escrever consultas dentro do `tx`.

### Criar uma tabela da organização

No `apps/api/src/database/schema.ts`, com o atalho, para que todas as tabelas tenham as mesmas regras:

```ts
export const utentes = pgTable(
  'utentes',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuid_generate_v7()`),
    ...organizacaoColumns(), // organizacao_id uuid NOT NULL → organizacoes(id)
    nome: text('nome').notNull(),
  },
  (table) => organizacaoTableRules(table), // unique (organizacao_id, id) e a política canónica
);
```

Uma chave estrangeira para outra tabela da organização é **sempre composta** com o `organizacao_id`, para uma linha nunca apontar para uma linha de outra organização:

```ts
(table) => [
  ...organizacaoTableRules(table),
  foreignKey({
    columns: [table.organizacaoId, table.utenteId],
    foreignColumns: [utentes.organizacaoId, utentes.id],
  }),
],
```

Uma tabela da organização tem **uma só política**, a canónica (`isolamento_organizacao`): no Postgres as políticas somam-se, e uma segunda com `USING (true)` abria a tabela inteira. Nunca se usa `FORCE ROW LEVEL SECURITY`.

### Migrações

- **Gerar:** `pnpm --filter @scp/api db:generate` gera o SQL em `apps/api/drizzle/` a partir do schema. O SQL fica versionado e revê-se no PR.
- **Escritas à mão** (funções, permissões, o que o Drizzle não gera): `pnpm --filter @scp/api exec drizzle-kit generate --custom --name <nome>` cria um ficheiro vazio, na ordem certa.
- **Aplicar:** `pnpm db:migrate`, com o `MIGRATION_DATABASE_URL` (lido do `.env`; uma variável já definida no ambiente manda). O `pnpm dev` e o e2e aplicam-nas sozinhos.

### O que os testes apanham sozinhos

Os testes de segurança correm sempre no check `seguranca` e não têm exceção nem quarentena:

- **Catálogo** (`apps/api/test/catalog.ts`): olha para tudo a que o `app` chega. Cada tabela ou é da organização e cumpre as regras acima (coluna, RLS sem `FORCE`, exatamente a política canónica, chave para `organizacoes`, chaves estrangeiras compostas), ou está na lista `PLATFORM_TABLES`. Também recusa vistas sem `security_invoker`, vistas materializadas acessíveis ao `app`, funções `SECURITY DEFINER` fora da lista `RESTRICTED_FUNCTIONS` e o acesso do `app` às migrações. Uma tabela nova da plataforma ou uma função restrita entra nessas listas, com o motivo e revisão no PR. O verificador testa-se a si próprio com objetos estragados de propósito.
- **Papéis, isolamento A/B, pool e chaves compostas:** os outros testes obrigatórios do ADR-002, com as organizações fictícias A e B do `@scp/fake-data` (`organizacoesDeTeste()`).

Cada ficheiro de teste de integração recebe uma base nova, clonada de uma base modelo já migrada (`apps/api/test/test-database.ts`), num só Postgres por execução.

## Regras que não se quebram

- **Sem dados reais** (utentes, funcionários, saúde) no repositório, em seeds, testes ou issues. Os dados de exemplo são sempre fictícios.
- **Sem segredos** em ficheiros versionados. Só em variáveis de ambiente (`.env` está no `.gitignore`; só o `.env.example` é versionado). Um segredo que chegou ao GitHub, mesmo num commit intermédio de um PR, considera-se exposto: revoga-se e troca-se. Apagar o commit não chega, porque o GitHub continua a guardá-lo.
- Qualquer funcionalidade que guarde, mostre ou exporte dados pessoais segue o [ADR-006](docs/adr/006-rgpd-seguranca.md) (proteção de dados, RGPD e segurança).

## Exceções a checks

Nunca se cria uma exceção a um check por iniciativa própria: subir um valor de referência (como o de `app-sizes.json`), acrescentar um `v8 ignore`, marcar um segredo como falso alarme ou pôr um teste em quarentena. Pergunta-se primeiro ao dono, com o motivo. Os testes de segurança e RGPD não têm exceção.

## Convenção de nomes

O negócio em português, a técnica em inglês: se a palavra aparece nos requisitos, no ecrã ou num URL, é português; se não, é inglês. Os nomes dos testes, as mensagens, os comentários e a documentação ficam em português. O formato (`kebab-case` nos ficheiros e pastas, `camelCase`, `PascalCase`, `UPPER_CASE`) é verificado pelo `pnpm lint`. Os detalhes e exemplos estão no [`CLAUDE.md`](CLAUDE.md).

## Comandos

Ver a tabela de comandos no [`README.md`](README.md). Antes de abrir o PR: `pnpm lint && pnpm typecheck && pnpm test`. O CI corre ainda a integração, a segurança, a cobertura, o e2e e o gitleaks.
