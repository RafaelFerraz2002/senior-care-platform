# Base de dados multi-organização (#36): desenho

- **Ticket:** [#36](https://github.com/RafaelFerraz2002/senior-care-platform/issues/36) (épico [#1](https://github.com/RafaelFerraz2002/senior-care-platform/issues/1))
- **Data:** 2026-12-03
- **Estado:** em revisão pelo dono

## Porquê

O ADR-002 (multi-organização) decidiu como se isolam os dados de cada organização: tabelas partilhadas com `organizacao_id` e Row-Level Security (RLS), três papéis no Postgres, e todo o acesso à base de dados por um `withOrganizacao`. Este ticket põe isso em código, antes de existir a primeira tabela com dados de utentes.

É o código mais sensível do projeto. Se falhar, uma organização vê dados de saúde de outra, o que é uma violação de dados entre entidades diferentes (ADR-006, RGPD e segurança). O dono não lê o código: confia nos testes. Por isso o desenho põe o peso em **guardas que se verificam sozinhas** e que apanham também as tabelas que ainda não existem. Cada guarda é provada a falhar de propósito antes do PR.

O #16 (modelo de dados do núcleo) depende deste ticket.

## Âmbito

**Dentro:**

- o papel `dono` (o papel `app` já existe, do #17);
- o Drizzle e as migrações, com a primeira migração: a função `organizacao_atual()`, a tabela `organizacoes` e as permissões do papel `app`;
- o `withOrganizacao`;
- os testes obrigatórios do ADR-002: catálogo, papéis, isolamento A/B, pool e chaves compostas;
- a API recusa-se a arrancar com um papel privilegiado;
- o gerador de dados fictícios ganha as organizações A e B;
- o isolamento dos testes de integração por base clonada de uma base modelo (ADR-005, estratégia de testes);
- a documentação: como se cria uma tabela da organização.

**Fora:**

- as tabelas do domínio, incluindo os locais (#16);
- o papel `plataforma`: cria-se com o primeiro trabalho que atravesse organizações (faturação, mapa, onboarding);
- as funções restritas (`SECURITY DEFINER`): a primeira é a procura da organização pelo código, no ticket do login (ADR-003);
- o código da organização usado no login (ADR-003);
- a verificação de quantas linhas mudou um `UPDATE` ou um `DELETE`: entra com o primeiro endpoint que altere dados;
- os papéis no staging e na produção (#19). O que aqui se decide vale para lá, mas criar os papéis num fornecedor concreto fica para esse ticket.

## Decisões

### 1. Papéis

| Papel      | Criado por                                          | Atributos                                                  | Para quê                                                                                                         |
| ---------- | --------------------------------------------------- | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `dono`     | script de arranque do Postgres (novo, como o `app`) | `LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEROLE`, dono da base | É dono das tabelas e das funções; corre as migrações. A API nunca o usa.                                         |
| `app`      | script de arranque (já existe)                      | `LOGIN NOSUPERUSER NOBYPASSRLS`, não é dono de nada        | A API em execução. Só lê e grava dados.                                                                          |
| `postgres` | imagem do Postgres                                  | superutilizador                                            | Só cria a base e os papéis no arranque, e serve aos testes para clonar bases. Nem a API nem as migrações o usam. |

- O `dono` passa a ser dono da base de dados, e por isso do schema `public` (no Postgres 17 o `public` pertence ao dono da base).
- **O que é da instalação e o que é das migrações:**
  - **Instalação:** os papéis e as permissões ao nível da base de dados. O `dono` não pode criar papéis, e nos fornecedores geridos os papéis criam-se de outra forma (#19). Estas permissões ficam no script de arranque:
    - tirar ao `PUBLIC` o direito de se ligar e de criar tabelas temporárias (`REVOKE CONNECT, TEMP`);
    - dar ao `app` o direito de se ligar.

    Sem isto, qualquer papel se ligava, e o `app` podia criar tabelas temporárias, que ficariam a ser dele.

  - **Migrações:** as permissões dentro da base (usar o schema, ler e gravar tabelas). Vão na primeira migração, para valerem em qualquer ambiente e não só no Docker.
- As tabelas futuras dão automaticamente ao `app` leitura e escrita, por `ALTER DEFAULT PRIVILEGES` na primeira migração, sem nomear o dono: aplica-se a quem corre as migrações. Uma tabela da plataforma em que o `app` só pode ler retira as permissões a mais na sua migração.
- **Nomes:** o `app` chama-se assim em todos os ambientes, e o #19 tem de o criar com este nome, porque as migrações o nomeiam. O nome do dono pode variar de fornecedor para fornecedor (por exemplo, o dono por omissão do Neon), e nada depende dele.
- _Rejeitado:_ correr as migrações com o superutilizador `postgres`. O dono das tabelas seria o superutilizador, e a produção gerida não o dá.
- _Rejeitado:_ criar já o papel `plataforma`. Sem nenhum trabalho que o use, seria um papel sem testes reais, e o teste de catálogo teria de adivinhar as permissões dele.

### 2. Variáveis de ambiente

- A API continua a ler só o `DATABASE_URL`, com o papel `app`.
- As migrações leem o `MIGRATION_DATABASE_URL`, com o papel `dono`. A configuração da API nunca o lê, e um teste unitário garante isso.
- O `.env.example` ganha o `MIGRATION_DATABASE_URL` e a `DONO_DB_PASSWORD` (para o script de arranque), com valores locais não secretos, como os que já lá estão.

### 3. A API recusa-se a arrancar com um papel privilegiado

Ao arrancar, a API pergunta ao Postgres que papel está a usar. A API **não arranca**, e diz porquê no log sem dados de ligação, se o papel:

- for superutilizador;
- tiver `BYPASSRLS`;
- for dono de alguma tabela, vista, função ou schema;
- pertencer a um papel que seja dono de algum destes objetos.

Esta última condição verifica-se pela posse dos objetos, não pelo nome do papel, porque o nome do dono muda de ambiente para ambiente.

Se a base de dados não responder ao arranque, a API arranca na mesma, e o `/saude` continua a dar 503, como hoje. Nesse caso:

- o primeiro `withOrganizacao` faz a verificação antes de correr, e os outros esperam por ela;
- se a verificação falhar nesse momento, o processo termina com o mesmo erro;
- o `withOrganizacao` nunca corre antes de a verificação passar.

**Porquê:** o teste de papéis do ADR-002 protege o CI, mas um `DATABASE_URL` errado na produção (por exemplo, com o utilizador que o fornecedor cria por omissão, que é dono de tudo) desligaria o RLS sem nenhum teste dar por isso. Esta guarda vai além do ADR-002, que só pede variáveis separadas e o teste de papéis; não o contraria.

_Rejeitado:_ confiar só nas variáveis separadas. É exatamente o erro de configuração que ninguém vê.

### 4. A primeira migração

1. **`organizacao_atual()`**: como no ADR-002, com o nome da convenção:
   ```sql
   NULLIF(current_setting('app.organizacao_id', true), '')::uuid
   ```
   Função SQL `STABLE`, **não** `SECURITY DEFINER`, com o `search_path` fixo.
2. **`organizacoes`**: `id uuid` (UUID v7, chave primária), `nome text NOT NULL`, `criado_em timestamptz NOT NULL DEFAULT now()`.
   - É uma tabela **da plataforma** (ADR-002, secção 2), por isso não tem `organizacao_id`: o próprio `id` é a organização.
   - O `app` só a pode **ler**, e só a **sua** linha: RLS ativo com a política `USING (id = (SELECT organizacao_atual()))`. Assim a organização A não descobre que a B é cliente.
   - Criar organizações é do onboarding (GL-13), com o papel `plataforma` ou uma função restrita, num ticket futuro.
3. **Permissões do `app`** (decisão 1).

O código da organização para o login fica para o ticket do login: é lá que se decide o formato.

### 5. Tabelas da organização: a regra e o atalho

Todas as tabelas da organização seguem as regras do ADR-002, secções 2 e 3:

- `organizacao_id uuid NOT NULL`, com chave estrangeira para `organizacoes(id)`;
- unicidade `(organizacao_id, id)`;
- chaves estrangeiras para outras tabelas da organização compostas, `(organizacao_id, x_id) → x(organizacao_id, id)`;
- índices a começar por `organizacao_id`;
- RLS ativo, **sem `FORCE`**, e **uma só** política, a canónica, para todas as operações:
  ```sql
  USING      (organizacao_id = (SELECT organizacao_atual()))
  WITH CHECK (organizacao_id = (SELECT organizacao_atual()))
  ```

Um atalho no schema do Drizzle declara de uma vez a coluna, a unicidade e a política, para que cada tabela nova as tenha iguais. O que o Drizzle não gerar vai em SQL na migração.

**Uma só política** porque no Postgres as políticas permissivas somam-se: uma segunda política com `USING (true)` abriria a tabela inteira, mesmo com a canónica lá.

### 6. `withOrganizacao`

- **Assinatura:** `withOrganizacao(organizacaoId, tx => …)`, no `DatabaseService`. O `tx` é a transação do Drizzle.
- **O que faz:**
  1. recusa-se a correr (lança um erro) se o `organizacaoId` estiver vazio ou não for um UUID;
  2. abre uma transação;
  3. faz `set_config('app.organizacao_id', $1, true)`;
  4. corre a função e faz commit, ou rollback se ela lançar um erro.
- O `true` limita o valor à transação, por isso a ligação volta limpa à pool, mesmo depois de um erro.
- **O que a camada da base de dados exporta:** só o `withOrganizacao`, o `checkConnection` e as tabelas do schema. A pool e a instância do Drizzle não se exportam.
- **Os testes:** o `DatabaseService` pode receber uma pool já criada, por um ficheiro interno da camada que não está no `index.ts`. O teste da pool fica dentro da camada (`apps/api/src/database/`), ao lado do código, por isso o lint deixa-o usar esse ficheiro. Ele cria uma pool de uma só ligação, entrega-a ao serviço e lê o valor da organização diretamente nessa ligação, fora do `withOrganizacao`. Nenhum código fora da camada chega à pool.
- **Guarda do lint:** o boundaries (lint de fronteiras entre módulos) já impede importar o `pg` fora desta camada; passa a impedir também o driver do Drizzle (`drizzle-orm/node-postgres`). Os módulos podem importar o resto do `drizzle-orm` (`eq`, `and`…) para escrever consultas dentro do `tx`.
- _Rejeitado:_ `SET` de sessão (ADR-002). _Rejeitado:_ guardar a organização no contexto do pedido (AsyncLocalStorage) e aplicá-la sozinha. Esconde de onde vem a organização, e um trabalho de fundo sem pedido ficaria sem contexto sem ninguém dar por isso.

### 7. Os testes obrigatórios

Os cinco do ADR-002 são testes de segurança (`*.seguranca.test.ts`). Correm sempre no check `seguranca`, sem `--affected`, e **não têm exceção nem quarentena** (ADR-005).

1. **Catálogo:** sobre tudo o que o `app` consegue ler, em todos os schemas e não só no `public`.
   - **Tabelas e partições:** cada uma é ou uma tabela da organização, ou está numa lista explícita de tabelas da plataforma, hoje só `organizacoes`.
   - **Tabela da organização:**
     - `organizacao_id uuid NOT NULL`;
     - RLS ativo e sem `FORCE`;
     - exatamente uma política, igual à canónica, comparada pelo texto que o Postgres guarda;
     - uma chave estrangeira para `organizacoes`;
     - todas as chaves estrangeiras para outras tabelas da organização compostas com `organizacao_id`.
   - **Tabela da plataforma:** tem as permissões e a política que a lista diz.
   - **Vistas:** todas com `security_invoker = true`.
   - **Vistas materializadas:** o `app` não tem acesso a nenhuma.
   - **Funções `SECURITY DEFINER`:** só as da lista de funções restritas, hoje vazia.
   - **Migrações:** o `app` não chega às tabelas de controlo das migrações do Drizzle.

   A verificação das chaves estrangeiras compostas é mais do que o ADR-002 pede. Apanha sozinha as tabelas do #16 e seguintes, em vez de depender de um teste escrito para cada par de tabelas.

   **O verificador testa-se a si próprio.** Hoje ainda não há nenhuma tabela da organização, por isso um verificador avariado passaria sem ninguém dar por isso. O verificador do catálogo é uma função que devolve a lista de problemas encontrados, e tem dois testes permanentes:
   - na base migrada, a lista vem vazia;
   - numa base clonada com objetos estragados de propósito, a lista aponta cada um deles:
     - uma tabela sem RLS;
     - uma tabela com `FORCE`;
     - uma tabela com uma segunda política `USING (true)`;
     - uma tabela com `organizacao_id` que aceita valores vazios;
     - uma chave estrangeira simples entre tabelas da organização;
     - uma vista sem `security_invoker`;
     - uma vista materializada acessível ao `app`;
     - uma função `SECURITY DEFINER` fora da lista.

   Assim a guarda continua provada depois deste PR, e não só nas provas da decisão 11.

2. **Papéis:** o `app`:
   - não é superutilizador;
   - não tem `BYPASSRLS`;
   - não é dono de nenhuma tabela, vista, função ou schema;
   - não pertence a nenhum outro papel;
   - não pode criar objetos no schema.

3. **Isolamento A/B:** com as organizações A e B, no contexto da A:
   - ler, alterar e apagar linhas da B afeta 0 linhas;
   - inserir com o `organizacao_id` da B falha;
   - sem contexto, as leituras devolvem 0 linhas e o `withOrganizacao` recusa-se a correr;
   - na `organizacoes`, a A só vê a sua linha.

4. **Pool:** com uma pool de uma só ligação:
   - depois de um `withOrganizacao` da A que termina bem, a ligação não guarda a organização. Lê-se diretamente na ligação, fora do `withOrganizacao` (decisão 6);
   - o mesmo depois de um `withOrganizacao` que lança um erro;
   - um pedido da A seguido de um da B: o da B só vê a B.

5. **Chaves compostas:** uma linha da A a apontar para uma linha da B é recusada.

**Que tabela usam os testes 3 e 5, se ainda não há tabelas da organização?** Uma tabela de teste com a política canónica, e uma tabela filha com uma chave estrangeira composta. São criadas só na base clonada desse ficheiro de teste. Juntos, os dois testes cobrem as tabelas futuras: o isolamento prova que a política canónica isola, e o catálogo prova que cada tabela real tem exatamente essa política.

_Rejeitado:_ criar já a tabela `locais` para ter uma tabela real. Seria decidir parte do modelo de dados do #16 aqui.

### 8. Isolamento dos testes de integração (ADR-005)

- **Um Postgres por execução**, arrancado uma vez no início (configuração global do Vitest), com os mesmos scripts de arranque do `docker compose`.
- **Base modelo:** recebe as migrações uma vez, com o papel `dono`.
- **Cada ficheiro de teste** recebe uma base nova, clonada da modelo (`CREATE DATABASE … TEMPLATE … OWNER dono`, pelo superutilizador), e apaga-a no fim. Os ficheiros podem correr em paralelo.
  - O clone não copia o dono nem as permissões ao nível da base de dados.
  - O `OWNER dono` repõe o dono.
  - As permissões da decisão 1 (ligar-se, tabelas temporárias) voltam a aplicar-se ao clone, com o mesmo SQL do script de arranque, para os testes verem as mesmas permissões que o `docker compose`.
- **Ligações dadas ao teste:**
  - o URL com o papel `app`, o que a API usa;
  - o URL com o papel `dono`, para preparar dados que o `app` não pode criar, como as organizações;
  - a via de SQL como superutilizador que já existe.
- **Teste do `/saude` com a base em baixo:** hoje pára o contentor, o que passaria a derrubar os outros ficheiros. Passa a apagar à força a sua própria base clonada.

### 9. Dados fictícios

O gerador (`packages/fake-data`) ganha as organizações A e B, com a semente fixa:

- um nome fictício;
- um `id` UUID v7 fixo, com uma data de referência fixa.

Os testes inserem-nas com o papel `dono`, com esse `id`. Assim a A e a B são as mesmas em todos os testes e em todas as execuções, como pede o ADR-005, e uma falha repete-se com os mesmos dados.

### 10. Migrações no dia a dia

- **Versões:** Drizzle 0.45.x e drizzle-kit 0.31.x. Não se usa a 1.0, que ainda está em beta. Era o que dizia o desenho do #17.
- **Gerar:** `pnpm --filter @scp/api db:generate` gera o SQL a partir do schema. O SQL fica versionado e é revisto no PR.
- **Aplicar:** `pnpm db:migrate`, com o `MIGRATION_DATABASE_URL`.
  - O `pnpm dev` aplica as migrações antes de arrancar a API.
  - Os testes usam o mesmo código de aplicar.
- **Base local:** quem já tem uma base local criada antes deste ticket tem de a recriar (`docker compose down -v`), porque o script de arranque só corre numa base vazia. Fica no `CONTRIBUTING.md`.

### 11. Provas

Como no #18 e no #24, cada guarda é vista a falhar antes do PR, e os resultados ficam registados no PR.

O verificador do catálogo já se prova sozinho, de forma permanente (decisão 7). Para as outras guardas, cada prova é uma mudança temporária que tem de pôr um teste vermelho:

| Mudança temporária                                                              | Fica vermelho               |
| ------------------------------------------------------------------------------- | --------------------------- |
| Acrescentar uma segunda política `USING (true)` à tabela de teste do isolamento | isolamento                  |
| Trocar a chave estrangeira composta da tabela de teste por uma simples          | chaves compostas            |
| Dar `BYPASSRLS` ao `app`                                                        | papéis, e a API não arranca |
| Usar `set_config(…, false)` (valor de sessão) no `withOrganizacao`              | pool                        |
| Tirar a política da `organizacoes` na migração                                  | catálogo e isolamento       |
| Importar o driver do Drizzle num módulo                                         | lint                        |

### 12. Documentação

- **`CONTRIBUTING.md`:**
  - secção "Base de dados":
    - os papéis e as duas variáveis de ambiente;
    - como se cria uma tabela da organização, com o atalho e as chaves compostas;
    - como se gera e aplica uma migração;
    - o que os testes de catálogo apanham sozinhos;
  - recriar a base local.
- **ADR-002:** não muda. Os nomes reais (`organizacao_id`, `withOrganizacao`) já estão explicados no `CLAUDE.md`.

## O que fica para quem implementa

- Como o Drizzle 0.45 declara a política e a ativação do RLS (`pgPolicy`). O que não sair certo do gerador vai em SQL escrito à mão na mesma migração.
- Como se gera o UUID v7: na aplicação, com uma biblioteca, ou numa função SQL. O Postgres 17 ainda não o traz.
- As consultas ao catálogo do Postgres para cada verificação da decisão 7.
- Os nomes das tabelas de teste e dos ficheiros de teste, dentro da convenção de nomes.
