# Senior Care Platform

Plataforma SaaS multi-organização para gestão de respostas sociais para idosos (Estrutura Residencial, Centro de Dia, Apoio Domiciliário). Tem duas faces: **Gestão**, o backoffice web, e **Registo Diário**, uma PWA com PIN em dispositivos partilhados. Primeira cliente: Coophousing.

## Onde está cada coisa

- **Decisões de arquitetura:** `docs/adr/`. Começa pelo `docs/adr/README.md`. A stack está no ADR-001. **Não contrariar um ADR aceite**; se algo pedir uma mudança, propõe-se um ADR novo.
- **Tickets:** GitHub Issues + Project "Senior Care Platform" (`gh project view 1 --owner RafaelFerraz2002`). Épicos E0–E11 = issues com a label `epic`; as fases são as milestones M0–M4.
- **Requisitos funcionais:** no Notion (IDs como `RD-05`, `UT-03`), referidos em cada ticket na secção "Requisitos".

## Como se trabalha

1. Todo o trabalho nasce de um ticket. Se não houver ticket, cria-se um antes de começar.
2. Branch `tipo/#nr-descricao` (ex.: `feat/#42-registo-atividade`) a partir de `main`, atualizado.
3. Tickets de arquitetura ou funcionalidades novas passam por brainstorming → desenho aprovado → plano, **antes** de escrever código.
4. PR para `main` com `Closes #nr` e título em Conventional Commits (`feat(registo): …`, `docs(adr): …`). Entra por **squash merge**. A descrição do PR segue o template do ADR-004: "O que muda", a checklist "Pronto?" e `Closes #nr`. Sem secção "Como rever", sem rodapé "Generated with Claude Code" e sem link da sessão. Os commits também não levam a linha `Claude-Session`.
5. Ao começar um ticket, passa para "Em curso"; ao abrir o PR, para "Em revisão". Só o utilizador aprova o merge (ver o ponto 9).
   Estados possíveis: `Backlog`, `Pronto`, `Em curso`, `Em revisão`, `Feito`.
   ```sh
   gh project item-edit 1 --owner RafaelFerraz2002 --url <url-do-issue> --field Status --value "Em curso"
   ```
6. **Tickets sem código** (pesquisa, levantamento, páginas do Notion) não têm branch nem PR, e o resultado fica no Notion. Só fecham depois de o utilizador concordar, com um comentário que tem os links para as páginas e o que se decidiu. Se o ticket mudar alguma coisa no repositório, segue o fluxo normal, com PR.
7. **Nunca** fazer push direto para `main`, force push, nem merge sem pedido explícito (ver o ponto 9).
8. **A seguir:** o milestone da fase (`.claude/projeto.md`) tem sempre 2–3 tickets abertos com a etiqueta `a-seguir`: os que fazem mais sentido fazer a seguir, pelas dependências, pelo que desbloqueiam e pela prioridade. Ao fechar um ticket, ou quando a fase muda, revê-os: tira a etiqueta aos que deixaram de ser os próximos, põe-na nos novos com um comentário curto a dizer porquê, e diz ao dono o que mudou (ele pode trocar). O painel do Notion mostra-os.
9. **Merge pelo Claude.** O Claude pode fazer o merge, mas só a pedido explícito do utilizador, PR a PR: um pedido vale para os PRs que nomeia, e nunca para «os que estiverem prontos». Antes do merge confirma, e diz ao utilizador se algo falhar em vez de avançar:
   - o CI está verde (`gh pr checks <nr>`);
   - as conversas do review (CodeRabbit e `/code-review`) estão todas resolvidas;
   - o PR está atualizado com o `main` (se não estiver, faz "Update branch" e espera pelo CI de novo);
   - num PR que mexe em RLS e multi-organização, autenticação, RGPD ou dados de saúde, os testes de segurança e RGPD que o ADR-005 exige para essa mudança existem e passam, sem exceção nenhuma (nem `v8 ignore`, nem quarentena, nem valor de referência novo), e o PR não põe dados pessoais em logs, no Sentry, em seeds ou em fixtures (ADR-006). Se faltar alguma coisa, não há merge: diz-se o que falta.

   O merge é sempre squash: `gh pr merge <nr> --squash -R RafaelFerraz2002/senior-care-platform`. Nunca com `--admin` (passar por cima do ruleset), `--auto`, merge commit ou rebase, e nunca por um loop ou rotina sem o utilizador a pedir. Depois do merge, o issue passa a "Feito" e o utilizador fica a saber. As regras do `main` no GitHub não mudam.

## Regras que não se quebram

- **Nunca pôr dados reais** (utentes, funcionários, saúde da Coophousing ou do MySenior) no repositório, em seeds, em testes nem em issues. O repositório é público. Os dados de exemplo são sempre fictícios.
- **Nunca pôr segredos** (passwords, chaves, tokens) em ficheiros versionados. Só em variáveis de ambiente.
- Dados de saúde: qualquer funcionalidade que guarde, mostre ou exporte dados pessoais segue o ADR-006 (RGPD). Na dúvida, pergunta-se.
- **Nunca criar uma exceção a um check por iniciativa própria** (ADR-005, testes): subir um valor de referência, acrescentar um `v8 ignore`, pôr um teste em quarentena. Pergunta-se primeiro ao utilizador, com o motivo. Os testes de segurança e RGPD não têm exceção.

## Convenções

- **Língua:** documentação, issues, PRs e mensagens ao utilizador em **português de Portugal**. Docs em português, incluindo o README.
- **Nomes no código: o negócio em português (sem acentos), a técnica em inglês.** Teste único: a palavra aparece nos requisitos do Notion, no ecrã ou num URL? Então é português; se não, é inglês. Os nomes dos testes, as mensagens ao utilizador, os comentários e a documentação ficam sempre em português.
- **Formato:** pastas e ficheiros em `kebab-case`; variáveis e funções em `camelCase`; classes, tipos, interfaces, enums e componentes React em `PascalCase`; variáveis de ambiente e constantes de módulo em `UPPER_CASE`; `snake_case` na base de dados. O formato é verificado pelo lint (`eslint-plugin-check-file` e `@typescript-eslint/naming-convention`); a língua fica para a revisão.

  | O quê                                            | Língua                                                                  | Exemplo                                                                             |
  | ------------------------------------------------ | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
  | Tabelas, colunas, entidades e módulos do domínio | Português, sem acentos; `snake_case` na base, `camelCase` no TypeScript | `utentes`, `registos_diarios`, `organizacao_id` / `organizacaoId`, `dataNascimento` |
  | Rotas da API e das apps                          | Português, `kebab-case`                                                 | `GET /utentes/:id`, `/registo-diario`                                               |
  | Nomes dos testes e mensagens ao utilizador       | Português, frases                                                       | `it('recusa ver utentes de outra organização')`                                     |
  | Verbos, padrões e sufixos técnicos               | Inglês                                                                  | `UtentesService.findById()`, `createRegisto()`, `useUtentes()`, `*.controller.ts`   |
  | Pastas técnicas e ficheiros de configuração      | Inglês                                                                  | `apps/api/src/common/`, `vitest.config.ts`                                          |

  Variáveis e funções locais seguem a mesma regra: o nome de negócio em português e o verbo técnico em inglês (`initSentry`, `loadConfig`, `urlRegisto`, `portGestao`).

  Os exemplos dos ADRs com `organization_id` são ilustrativos: no código é `organizacao_id`. Pelo mesmo motivo, o `comOrganizacao` do ADR-002 (multi-organização) chama-se `withOrganizacao` no código.

- **Decisões técnicas:** apresentar sempre o porquê **e** as alternativas rejeitadas. Escolher pelo que o projeto precisa.

## Comandos

- `pnpm install`; `pnpm dev` (sobe o `docker compose`, a API e as apps; os serviços ficam a correr).
- `pnpm lint`, `pnpm typecheck`, `pnpm test` (unitários e componentes, sem Docker).
- `pnpm test:integration` (Docker); `pnpm test:seguranca` (os `*.seguranca.test.ts`); `pnpm test:e2e` (`docker compose up -d` antes e browsers do Playwright); `pnpm test:all` (todos).
- `pnpm generate:api-client`: regenera o `openapi.json` e o cliente depois de mudar a API.
- `pnpm check:size` (depois de `pnpm build`): compara o JavaScript das apps com `app-sizes.json`.
