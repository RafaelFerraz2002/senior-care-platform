# Modelo de dados do núcleo

- **Ticket:** [#16](https://github.com/RafaelFerraz2002/senior-care-platform/issues/16) (épico [#1](https://github.com/RafaelFerraz2002/senior-care-platform/issues/1))
- **Data:** 2026-12-12
- **Estado:** proposta, por aprovar pelo dono
- **Requisitos:** UT-01…11, FU-04, FU-05, FU-07, RD-03, RD-05…RD-11, AV-01…04, AD-02, AD-03, FN-07
- **Relacionado:** [ADR-002](../adr/002-multi-tenancy.md) (multi-organização), [ADR-003](../adr/003-auth.md) (autenticação), [ADR-006](../adr/006-rgpd-seguranca.md) (RGPD), desenho do [#36](../superpowers/specs/2026-12-03-base-multi-organizacao-design.md), spike do MySenior em [`migracao-mysenior.md`](migracao-mysenior.md) ([#27](https://github.com/RafaelFerraz2002/senior-care-platform/issues/27))

## Porquê

O piloto da Coophousing (M2) precisa de três coisas: **utentes**, o **plano** que diz que cuidados cada utente recebe e a que horas, e o **Registo Diário**, onde a equipa regista o que fez. Este documento decide as tabelas dessas três partes e como se ligam, antes de escrever a primeira migração do domínio.

O ponto mais delicado é **como o plano gera as atividades de cada turno** (secção 6): é o que o ecrã do utente no Registo Diário mostra (RD-05) e o que decide se uma atividade está "em atraso" ou "por tratar" (RD-03).

Este documento não tem código. As migrações escrevem-se depois de o [#36](https://github.com/RafaelFerraz2002/senior-care-platform/issues/36) entrar no `main`, porque todas as tabelas daqui usam o atalho de tabela da organização, o `withOrganizacao` e os testes de catálogo que ele cria.

## Âmbito

**Dentro (desenho completo):** locais, turnos, respostas sociais, funcionários (a parte de negócio), utentes e inscrições, catálogo de atividades, plano de atividades do utente, plano individual (só a estrutura), ausências, registos de atividade e ocorrências.

**Fora (tem ticket ou módulo próprio):**

- as tabelas de autenticação (sessões, PIN, tablets, chaves de registo): ADR-003, ticket do login;
- a auditoria de dados e o registo de eliminações: ADR-006, ticket próprio;
- permissões por local (o catálogo de permissões): ticket das permissões;
- saúde (terapêutica, vacinas, feridas, alergias, consultas), documentos, comunicações, alertas, contactos, desenvolvimento pessoal, mensalidades, candidaturas, diários e escalas de avaliação: cada um no seu módulo (M3);
- ficheiros (fotografias): só se reserva a ligação; a tabela de metadados dos ficheiros nasce com o primeiro upload (ADR-002, chaves `org/<organizacao_id>/…`).

## 1. Regras comuns a todas as tabelas

Valem para todas as tabelas deste documento, salvo indicação em contrário.

- **Tabela da organização** (ADR-002, desenho do #36, decisão 5): `organizacao_id uuid NOT NULL` com chave estrangeira para `organizacoes`, unicidade `(organizacao_id, id)`, chaves estrangeiras **compostas** para as outras tabelas da organização, índices a começar por `organizacao_id` e a política canónica de RLS. Usa-se o atalho do Drizzle do #36, por isso estas colunas **não se repetem** nas listas abaixo.
- **Chave primária:** `id uuid`, UUID v7. Nos registos feitos no Registo Diário o `id` **é gerado no tablet** (ADR-001 e ADR-003: reenvio seguro, duplicados reconhecidos).
- **Datas:** `criado_em timestamptz NOT NULL DEFAULT now()` em todas; `atualizado_em` só nas tabelas que se editam. Momentos são `timestamptz`; horas de um horário são `time` (hora do relógio da organização, ver 6.4).
- **Sem linhas globais:** os catálogos (funções, tipos de atividade, tipos de ocorrência, turnos) são da organização e recebem uma **cópia dos valores por omissão** quando a organização é criada (ADR-002, secção 2). Os valores por omissão vivem no código: são genéricos, não são dados pessoais.
- **Códigos estáveis nos catálogos:** os itens que vêm dos valores por omissão têm um `codigo` (por exemplo `tensao_arterial`), único por organização e nulo nos itens criados pela organização. É o que permite à plataforma reconhecer, por exemplo, os sinais vitais (FU-02) em todas as organizações, mesmo que a organização mude o nome que aparece no ecrã.
- **Catálogos não se apagam, desativam-se** (`ativo boolean`). Um registo antigo continua a apontar para o tipo e para a opção que tinha. As chaves estrangeiras para catálogos são `ON DELETE RESTRICT`.
- **Listas fixas da plataforma** (respostas sociais, níveis de ajuda, estados) são `text` com `CHECK` e um tipo no TypeScript, e não enums do Postgres: acrescentar um valor a um enum não se desfaz numa migração, e um `CHECK` sim.
- **Eliminação (ADR-006, secção 7):** tudo o que é só de um utente tem `ON DELETE CASCADE` para `utentes`, para que a eliminação definitiva de um utente apague tudo dele numa só operação. Os funcionários **nunca se apagam**: anonimizam-se, porque a autoria dos registos de cuidados tem de ficar (secção 3).
- **Nomes:** tabelas e colunas em português, sem acentos, `snake_case`, tabelas no plural (`CLAUDE.md`).

## 2. Diagrama

```mermaid
erDiagram
    organizacoes ||--o{ locais : tem
    organizacoes ||--o{ turnos : configura
    locais ||--o{ funcionarios_locais : ""
    funcionarios ||--o{ funcionarios_locais : "trabalha em"
    funcoes ||--o{ funcionarios : ""

    utentes ||--o{ inscricoes : ""
    locais ||--o{ inscricoes : ""
    utentes ||--o| utentes_identificacao : ""
    utentes ||--o| utentes_saude : ""

    grupos_atividade ||--o{ tipos_atividade : ""
    tipos_atividade ||--o{ opcoes_resultado : ""
    tipos_atividade ||--o{ campos_medicao : ""

    utentes ||--o{ plano_atividades : "plano de cuidados"
    tipos_atividade ||--o{ plano_atividades : ""
    plano_atividades ||--|{ plano_atividades_frequencias : quando
    plano_atividades_frequencias ||--|{ plano_atividades_horas : "a que horas"
    turnos ||--o{ plano_atividades_horas : "durante o turno"

    utentes ||--o{ planos_individuais : ""
    planos_individuais ||--o{ planos_individuais_diagnosticos : ""
    diagnosticos ||--o{ planos_individuais_diagnosticos : ""

    utentes ||--o{ ausencias : ""
    utentes ||--o{ registos_atividade : ""
    tipos_atividade ||--o{ registos_atividade : ""
    plano_atividades_horas ||--o{ registos_atividade : "se planeada"
    opcoes_resultado ||--o{ registos_atividade : avaliacao
    registos_atividade ||--o{ registos_atividade_valores : ""
    campos_medicao ||--o{ registos_atividade_valores : ""
    registos_atividade ||--o{ registos_atividade_ajudantes : ""
    funcionarios ||--o{ registos_atividade : autor

    utentes ||--o{ ocorrencias : ""
    tipos_ocorrencia ||--o{ ocorrencias : ""
    funcionarios ||--o{ ocorrencias : autor
```

Todas as tabelas acima, exceto `organizacoes`, são tabelas da organização. A `feriados` (6.2), da plataforma, não aparece no diagrama.

## 3. Organização, locais, turnos e funcionários

### `locais`

O local é uma casa ou um lar da organização (ADR-002, secção 1). É a unidade das permissões e dos tablets (ADR-003).

| Coluna                                | Tipo                            | Notas                                                                                                   |
| ------------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `nome`                                | `text NOT NULL`                 | Único por organização.                                                                                  |
| `morada`, `codigo_postal`, `telefone` | `text`                          | Opcionais.                                                                                              |
| `respostas_sociais`                   | `text[] NOT NULL`               | As respostas que funcionam neste local (AD-03). Cada valor tem de estar na lista fixa abaixo (`CHECK`). |
| `ativo`                               | `boolean NOT NULL DEFAULT true` |                                                                                                         |

**Respostas sociais: lista fixa da plataforma**, não uma tabela da organização: `estrutura_residencial`, `centro_dia`, `apoio_domiciliario`. São tipologias definidas pela Segurança Social, e as estatísticas oficiais (Carta Social) contam por elas.

- _Rejeitado:_ tabela `respostas_sociais` editável por organização. Ninguém precisa de inventar respostas novas, e os relatórios oficiais perderiam a correspondência.
- _Rejeitado:_ uma tabela de ligação `locais_respostas`. Com três valores fixos, uma coluna `text[]` com `CHECK` chega e poupa uma tabela com RLS.

### `turnos`

| Coluna        | Tipo            | Notas                  |
| ------------- | --------------- | ---------------------- |
| `nome`        | `text NOT NULL` | Manhã, Tarde, Noite.   |
| `hora_inicio` | `time NOT NULL` | Única por organização. |

Cada turno acaba quando começa o seguinte, e o último acaba quando começa o primeiro do dia seguinte. Por omissão: Manhã 08:00, Tarde 16:00, Noite 00:00 (AD-03). São da **organização**, como no MySenior; turnos diferentes por local ficam para quando alguém os pedir.

### `funcoes`

Catálogo de cargos (FN-07): Ajudante de Ação Direta, Enfermeiro, Diretor Técnico… `nome`, `codigo`, `ativo`.

### `funcionarios`

A pessoa que trabalha na organização e que assina os registos. É a "conta" do ADR-003, secção 1, **sem as credenciais**: o acesso à Gestão (email, senha, aplicação autenticadora) e o acesso ao Registo Diário (PIN) ficam em tabelas do ticket do login, ligadas por `funcionario_id`.

| Coluna             | Tipo            | Notas                                                             |
| ------------------ | --------------- | ----------------------------------------------------------------- |
| `nome`             | `text NOT NULL` | Fica para sempre, como autor dos registos (ADR-006).              |
| `nome_curto`       | `text NOT NULL` | O que aparece no ecrã de entrada do tablet.                       |
| `funcao_id`        | `uuid`          | → `funcoes`.                                                      |
| `telefone`         | `text`          | Opcional. Apaga-se na anonimização.                               |
| `foto_ficheiro_id` | `uuid`          | Reservado para quando existirem ficheiros.                        |
| `estado`           | `text NOT NULL` | `ativo`, `desativado` (saiu, ADR-003) ou `anonimizado` (ADR-006). |
| `data_saida`       | `date`          | Conta o prazo de conservação (ADR-006).                           |

**`funcionarios_locais`** (`funcionario_id`, `local_id`, unicidade do par): onde a pessoa trabalha. As permissões concretas em cada local ficam para o ticket das permissões; esta tabela só diz onde a pessoa aparece no tablet (ADR-003, 3.2).

- **Porquê separar as credenciais:** a eliminação de um funcionário (ADR-006) apaga contactos, PIN, sessões e fotografia, mas deixa o nome e o ID como autor. Com as credenciais noutras tabelas, a eliminação é apagar essas linhas e limpar três colunas, e esta tabela pode ser lida por quem mostra autores sem tocar em nada sensível.
- _Rejeitado:_ uma tabela `contas` separada de `funcionarios`. No ADR-003 cada pessoa tem exatamente uma conta por organização: duas tabelas 1:1 com a mesma vida só duplicavam o estado.

## 4. Utentes

### `utentes`

| Coluna             | Tipo            | Notas                                                                                   |
| ------------------ | --------------- | --------------------------------------------------------------------------------------- |
| `numero_processo`  | `text NOT NULL` | Único por organização (ADR-002, secção 3). `text`, porque há instituições com prefixos. |
| `nome_completo`    | `text NOT NULL` |                                                                                         |
| `nome_tratamento`  | `text NOT NULL` | "Nome a ser tratado", o que aparece nas listas e no tablet (UT-01).                     |
| `data_nascimento`  | `date`          |                                                                                         |
| `data_comemoracao` | `date`          | Só quando é diferente da de nascimento.                                                 |
| `sexo`             | `text`          | `CHECK` com os valores do MySenior (por confirmar).                                     |
| `foto_ficheiro_id` | `uuid`          | Reservado.                                                                              |
| `estado`           | `text NOT NULL` | `ativo` ou `arquivado`. Arquivado = só de leitura (ADR-006).                            |
| `arquivado_em`     | `date`          | Data de saída ou de óbito: conta o prazo de conservação.                                |
| `motivo_arquivo`   | `text`          | `saida` ou `obito`.                                                                     |

Os restantes campos da ficha (UT-04, FU-04: altura, nacionalidade, estado civil, escolaridade, profissão, contactos, comentários) entram como colunas opcionais desta tabela quando a ficha completa for feita (M3). Não são precisos no piloto.

**Dados sensíveis em tabelas 1:1 à parte**, com `utente_id` como chave primária e `ON DELETE CASCADE`:

- **`utentes_identificacao`:** cartão de cidadão, contribuinte, segurança social, nº de utente do SNS (FU-04, "Cartões").
- **`utentes_saude`:** médico, centro de saúde, grupo sanguíneo, grau de incapacidade (FU-04, "Saúde").

Porquê: o ADR-006 separa "ver a ficha" de "ver a saúde" (necessidade de conhecer) e pede auditoria das consultas sensíveis. Com tabelas à parte, as listas e o tablet nunca carregam estes dados por acidente, e a auditoria e a permissão aplicam-se à tabela inteira. Nenhuma das duas entra no piloto.

- _Rejeitado:_ uma tabela larga com tudo. Cada `SELECT *` traria identificadores e saúde, e a permissão teria de ser coluna a coluna.

### `inscricoes`

A ligação do utente a uma resposta social num local: o que o MySenior chama "Inscrição" (FU-04).

| Coluna            | Tipo            | Notas                                                            |
| ----------------- | --------------- | ---------------------------------------------------------------- |
| `utente_id`       | `uuid NOT NULL` | → `utentes`, `CASCADE`.                                          |
| `local_id`        | `uuid NOT NULL` | → `locais`.                                                      |
| `resposta_social` | `text NOT NULL` | Uma das três; tem de existir no local (verificado na aplicação). |
| `data_admissao`   | `date NOT NULL` |                                                                  |
| `data_fim`        | `date`          | Nula enquanto está ativa.                                        |
| `quarto`          | `text`          | Só em estrutura residencial.                                     |

- Unicidade parcial: **uma inscrição ativa por utente e por resposta social** (`WHERE data_fim IS NULL`). Um utente pode estar ao mesmo tempo em centro de dia e em apoio domiciliário.
- A **transferência de resposta social** (FU-05) fecha uma inscrição e abre outra, e o histórico fica.
- O utente é **ativo** enquanto tiver uma inscrição ativa. Quando a última fecha, a aplicação arquiva o utente (`estado`, `arquivado_em`) na mesma transação. A faturação por utente ativo (AD-10) conta utentes com inscrição ativa.
- As **zonas** (UT-02) ficam para o M3: serão uma tabela por local e uma coluna `zona_id` na inscrição.

## 5. Catálogo de atividades (AV-01…AV-03, RD-07)

```
grupos_atividade      Alimentação, Avaliação, Cuidados, Eliminação, Hidratação…
└─ tipos_atividade    Almoço, Tensão arterial, Troca de fralda…
   ├─ opcoes_resultado   Bem / Regular / Mal / Não comeu;  Fez / Não fez…
   └─ campos_medicao     Sistólica (mmHg), Diastólica (mmHg), Freq. cardíaca (bpm)…
```

| Tabela             | Colunas principais                                                                                       |
| ------------------ | -------------------------------------------------------------------------------------------------------- |
| `grupos_atividade` | `nome`, `codigo`, `ordem`, `ativo`                                                                       |
| `tipos_atividade`  | `grupo_id`, `nome`, `codigo`, `icone`, `ordem`, `ativo`                                                  |
| `opcoes_resultado` | `tipo_atividade_id`, `rotulo`, `codigo`, `ordem`, `ativo`                                                |
| `campos_medicao`   | `tipo_atividade_id`, `nome`, `codigo`, `unidade`, `minimo`, `maximo`, `casas_decimais`, `ordem`, `ativo` |

Um tipo pode ter só opções (refeições), só medições, ou as duas (tensão arterial: "Fez / Não fez" e os três valores, RD-08). A glicémia tem a medição em mg/dL e as unidades de insulina como um segundo campo (AV-03).

Os limites `minimo` e `maximo` servem para recusar erros de escrita (uma tensão de 1200), não para alertas clínicos.

**Nível de ajuda** (os "corações" do RD-05 e o "Tipo de ajuda" do RD-06): lista fixa da plataforma, como no MySenior, onde também é uma lista global e não da organização (confirmado a 12/12/2026): `independente`, `supervisao`, `ajuda_parcial`, `ajuda_total` (no MySenior, `NAP`, `SUP`, `PAR` e `TOT`). Nem todos os tipos de atividade usam nível de ajuda (uma medição de tensão não usa): `tipos_atividade.usa_nivel_ajuda boolean`.

## 6. O plano e as atividades de cada turno

### 6.1 Duas coisas diferentes: o plano de cuidados e o plano individual

No MySenior, a Coophousing tem **13 utentes e 0 planos individuais** (UT-07), mas o Registo Diário mostra atividades planeadas para esses utentes, com hora e nível de ajuda (RD-05, RD-06). A aplicação confirma porquê (vista a 12/12/2026, nos modelos dos ecrãs, sem abrir dados de utentes): a ficha de cada utente tem um **plano de cuidados** próprio (atividade, frequência, indicações, tipo de ajuda), separado do **plano individual** formal (diagnósticos, objetivos, coordenadores, intervenientes, duração, avaliação intermédia, data de ativação).

Por isso separam-se também aqui:

- **Plano de cuidados** (`plano_atividades`, `plano_atividades_frequencias`, `plano_atividades_horas`): o que fazer a cada utente, quando e com que ajuda. É o que gera as atividades do Registo Diário. Existe desde a admissão. **É o núcleo do piloto.**
- **Plano individual** (`planos_individuais`): o documento formal, com estados. Fica só com a estrutura mínima agora; o conteúdo completo desenha-se no M3.

_Rejeitado:_ as atividades penduradas no plano individual (`plano_individual_id NOT NULL`). Obrigaria a criar um plano formal "vazio" para cada utente só para poder registar cuidados, que é exatamente o que a Coophousing não faz hoje.

### 6.2 Tabelas

As regras de frequência copiam as do MySenior, para a migração e a equipa não perderem nada.

**`plano_atividades`**: uma linha por atividade que um utente tem no plano, numa versão (ver "Mudar o plano", abaixo).

| Coluna                | Tipo                   | Notas                                                                           |
| --------------------- | ---------------------- | ------------------------------------------------------------------------------- |
| `utente_id`           | `uuid NOT NULL`        | → `utentes`, `CASCADE`.                                                         |
| `tipo_atividade_id`   | `uuid NOT NULL`        | → `tipos_atividade`.                                                            |
| `nivel_ajuda`         | `text`                 | Só se o tipo usar nível de ajuda. Sugerido no registo; quem regista pode mudar. |
| `indicacoes`          | `text`                 | Até 500 caracteres, como no MySenior ("dieta mole"). Dado de saúde.             |
| `plano_individual_id` | `uuid`                 | Opcional: se nasceu de um plano individual.                                     |
| `valido_desde`        | `timestamptz NOT NULL` |                                                                                 |
| `valido_ate`          | `timestamptz`          | Nula enquanto está em vigor.                                                    |
| `versao_anterior_id`  | `uuid`                 | → `plano_atividades`. Liga as versões, para o "ver histórico".                  |
| `criado_por`          | `uuid NOT NULL`        | → `funcionarios`.                                                               |

Unicidade parcial: **uma versão em vigor por utente e por tipo de atividade** (`WHERE valido_ate IS NULL`). Para o mesmo tipo a horas diferentes usam-se várias frequências ou várias horas.

**`plano_atividades_frequencias`**: quando. Uma atividade pode ter várias (por exemplo, "todos os dias às 09:00" e "às segundas também às 21:00").

| Coluna               | Tipo                | Notas                                                                                           |
| -------------------- | ------------------- | ----------------------------------------------------------------------------------------------- |
| `plano_atividade_id` | `uuid NOT NULL`     | → `plano_atividades`, `CASCADE`.                                                                |
| `frequencia`         | `text NOT NULL`     | `unica`, `diaria`, `semanal` ou `mensal`.                                                       |
| `repetir_cada`       | `smallint NOT NULL` | 1 = todos os dias, semanas ou meses; 2 = dia sim dia não… Até 30 (dias, semanas) ou 12 (meses). |
| `dias_semana`        | `smallint[]`        | Só na semanal: 1 = segunda … 7 = domingo (ISO). `CHECK` entre 1 e 7, sem repetidos, não vazio.  |
| `inclui_feriados`    | `boolean NOT NULL`  | Se não, a atividade não acontece nos feriados.                                                  |
| `data_inicio`        | `date NOT NULL`     | Na única, é o dia.                                                                              |
| `data_fim`           | `date`              | Nula = sem fim. Na única, igual à `data_inicio`.                                                |

**`plano_atividades_horas`**: a que horas, em cada dia em que a frequência acontece. Até 10 por frequência, como no MySenior.

| Coluna          | Tipo            | Notas                                                                                         |
| --------------- | --------------- | --------------------------------------------------------------------------------------------- |
| `frequencia_id` | `uuid NOT NULL` | → `plano_atividades_frequencias`, `CASCADE`.                                                  |
| `hora`          | `time`          | Hora do relógio da organização.                                                               |
| `turno_id`      | `uuid`          | → `turnos`. "Durante o turno", sem hora certa. `CHECK`: exatamente um de `hora` e `turno_id`. |

"Duas vezes durante a manhã" são duas linhas com o mesmo `turno_id`, para cada uma ter o seu registo.

Exemplo fictício: "Reforço hídrico, ajuda parcial, todos os dias exceto feriados, às 10:30 e uma vez durante a tarde" é uma linha em `plano_atividades`, uma em `plano_atividades_frequencias` e duas em `plano_atividades_horas`.

**`feriados`**: tabela **da plataforma** (sem `organizacao_id`, o `app` só lê), com `data` e `nome`, só com os feriados nacionais. Entra na lista de tabelas da plataforma do teste de catálogo. Os feriados municipais ficam para quando alguém os pedir (seriam por local).

**Mudar o plano nunca altera uma versão em vigor.** Mudar a frequência, as horas, o nível de ajuda ou as indicações fecha a versão antiga (`valido_ate = agora`) e cria uma nova (`valido_desde = agora`, `versao_anterior_id`), com as suas frequências e horas, na mesma transação. "Remover atividade" só fecha a versão. Assim fica guardado o que estava planeado em qualquer momento do passado, e as estatísticas de "atividades não tratadas" de um mês antigo (FU-01) continuam certas depois de o plano mudar. As versões fechadas, as suas frequências e as suas horas são só de leitura.

**`planos_individuais`** (estrutura mínima): `utente_id`, `estado` (`rascunho`, `ativo`, `arquivado`), `data_inicio`, `data_revisao`, `aprovado_por`, `aprovado_em`. Unicidade parcial: um plano `ativo` por utente. **`diagnosticos`** (catálogo, UT-08) e **`planos_individuais_diagnosticos`** (ligação).

### 6.3 Como se geram as atividades de um turno

**As atividades planeadas não se gravam: calculam-se.** Uma "ocorrência planeada" é o par `(plano_hora_id, planeado_para)` e obtém-se assim:

1. Para o intervalo pedido (por exemplo, do início do turno anterior ao fim do próximo, RD-05), percorrer cada dia do intervalo, no fuso horário da organização.
2. Para cada frequência, ver se o dia conta:
   - dentro de `data_inicio` e `data_fim`;
   - **única:** é a `data_inicio`;
   - **diária:** os dias desde a `data_inicio` são múltiplo de `repetir_cada`;
   - **semanal:** o dia da semana está em `dias_semana`, e as semanas (de segunda a domingo) desde a da `data_inicio` são múltiplo de `repetir_cada`;
   - **mensal:** o mesmo dia do mês da `data_inicio`, e os meses desde ela são múltiplo de `repetir_cada`. Num mês sem esse dia (31 em abril), usa-se o último dia do mês. ⚠️ O MySenior não mostra o que faz neste caso;
   - se `inclui_feriados` for falso e o dia estiver em `feriados`, não conta.
3. Para cada hora dessa frequência: `planeado_para = dia + hora`, convertido para `timestamptz` com o fuso da organização. Nas horas "durante o turno", `planeado_para` é o início desse turno nesse dia.
4. Manter só as ocorrências em que `valido_desde <= planeado_para` e (`valido_ate` nula ou `planeado_para < valido_ate`).
5. Marcar como **suspensas** as que caem dentro de uma ausência do utente (6.5).
6. O **turno** de cada ocorrência é o que contém a hora, ou o da linha, nas horas "durante o turno".
7. Juntar com os registos: uma ocorrência está **tratada** se existe um registo com o mesmo `plano_hora_id` e `planeado_para`, que não esteja anulado nem rejeitado. "Tratada" quer dizer registada, seja qual for o resultado: "Não comeu" é uma atividade tratada.

O estado que o tablet mostra (RD-03, RD-05), ⚠️ a confirmar com o MySenior:

| Estado            | Quando                                                                     |
| ----------------- | -------------------------------------------------------------------------- |
| Por tratar        | Do turno atual, hora ainda não passou (ou "durante o turno"), sem registo. |
| Hora ultrapassada | Do turno atual, com hora certa que já passou, sem registo.                 |
| Em atraso         | De um turno anterior, sem registo.                                         |
| Tratada           | Tem registo.                                                               |
| Suspensa          | O utente estava ausente. Não conta como em atraso.                         |

**O mesmo cálculo corre no servidor e no tablet**, num pacote TypeScript partilhado e sem dependências (nome a decidir no ticket). O tablet descarrega o plano dos utentes que pode ver (ADR-003, 3.5), os turnos, os feriados e as ausências, e calcula offline. O servidor usa o mesmo pacote nas respostas à API, e as estatísticas de meses inteiros fazem-no em tarefas de fundo (ADR-002).

**Porquê calcular em vez de gravar:**

- mudar o plano tem efeito na hora, sem trabalhos de fundo nem linhas de amanhã por apagar ou refazer;
- não há um trabalho noturno que, se falhar, deixa o tablet sem atividades;
- o histórico vem das versões (`valido_desde`/`valido_ate`), por isso não se perde nada;
- o volume do cálculo é pequeno: um local com 50 utentes e 15 atividades por dia são 750 ocorrências por dia, calculadas em memória.

_Rejeitado:_ **gravar as atividades do dia** numa tabela `atividades_planeadas`, criadas por um trabalho do pg-boss todas as noites. As consultas seriam mais simples, mas:

- uma mudança no plano a meio do dia obriga a apagar e refazer linhas futuras sem tocar nas que já têm registo;
- se o trabalho falhar ou atrasar, o Registo Diário fica sem atividades de manhã;
- o tablet offline precisaria na mesma de as descarregar de antemão;
- duplica, em ~270 mil linhas por ano por organização, informação que o plano já tem.

Se um dia as estatísticas pedirem, pode criar-se um resumo diário gravado (por utente, tipo e dia) a partir deste cálculo, sem mudar o modelo.

_Rejeitado:_ editar as versões no sítio. O passado mudaria com cada alteração ao plano.

_Rejeitado:_ uma regra de repetição genérica (o `RRULE` dos calendários). Cobre muito mais do que o MySenior oferece, e o cálculo e os testes ficariam bem maiores para casos que ninguém usa.

### 6.4 Horas, fusos e mudança de hora

- As horas do plano são **horas de relógio** (`time`) no fuso da organização (AD-02, fuso configurável). O `planeado_para` é um momento real (`timestamptz`), calculado com esse fuso.
- **Mudança de hora:** "às 08:00" continua a ser às 08:00 no verão e no inverno. Na noite em que a hora recua, uma hora entre 01:00 e 02:00 existe duas vezes: usa-se **a primeira**. Na noite em que avança, uma hora que não existe passa para a hora seguinte (02:30 → 03:30). O pacote partilhado tem testes para as duas noites.
- O turno da Noite começa às 00:00 e pertence ao **dia em que começa**.

### 6.5 Ausências (RD-11)

**`ausencias`**: `utente_id`, `inicio timestamptz NOT NULL`, `fim timestamptz` (nula = ainda ausente), `observacoes`, mais as colunas do registo assinado (6.6), porque também nascem no tablet. As ocorrências planeadas dentro de uma ausência ficam suspensas, e a fotografia do utente aparece a cinzento (RD-03).

### 6.6 Registos feitos no Registo Diário

Os registos de atividade, as ocorrências e as ausências nascem no tablet, muitas vezes offline, e seguem o ADR-003, secções 3.4 e 3.6. Por isso partilham um conjunto de **colunas de registo assinado**, declaradas por um segundo atalho do Drizzle:

| Coluna                                             | Tipo                                 | Notas                                                                                                               |
| -------------------------------------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| `id`                                               | `uuid`                               | Gerado no tablet (UUID v7).                                                                                         |
| `autor_id`                                         | `uuid NOT NULL`                      | → `funcionarios`. **Decidido pelo servidor**, a partir da chave que assinou (ADR-003). Nunca o que o cliente envia. |
| `registado_em`                                     | `timestamptz NOT NULL`               | A hora do registo, no tablet.                                                                                       |
| `recebido_em`                                      | `timestamptz NOT NULL DEFAULT now()` | A hora a que chegou ao servidor.                                                                                    |
| `offline`                                          | `boolean NOT NULL`                   |                                                                                                                     |
| `dispositivo_id`, `chave_registo_id`, `assinatura` |                                      | Ligações às tabelas do ticket do login. Podem ser nulas nos registos feitos na Gestão.                              |
| `estado_confirmacao`                               | `text NOT NULL`                      | `aceite`, `por_confirmar` ou `rejeitado` (ADR-003, 3.6).                                                            |
| `anulado_por_id`                                   | `uuid`                               | Ver correções, abaixo.                                                                                              |

**Correções:** um registo de cuidados não se edita nem se apaga. Para corrigir, faz-se um registo novo que **anula** o anterior (`anulado_por_id` aponta para o novo). Fica à vista quem registou o quê e quem corrigiu. ⚠️ Comportamento do MySenior desconhecido; é uma proposta.

_Rejeitado:_ uma tabela-mãe `registos` com o envelope e tabelas-filhas por tipo. Obrigava a um `JOIN` em todas as consultas e a uma chave estrangeira polimórfica. Com um atalho, as colunas são iguais em todas as tabelas, e o teste de catálogo pode verificá-las.

**`registos_atividade`** (RD-06, RD-07, RD-08):

| Coluna                        | Tipo            | Notas                                                                                     |
| ----------------------------- | --------------- | ----------------------------------------------------------------------------------------- |
| (colunas de registo assinado) |                 |                                                                                           |
| `utente_id`                   | `uuid NOT NULL` | → `utentes`, `CASCADE`.                                                                   |
| `tipo_atividade_id`           | `uuid NOT NULL` | → `tipos_atividade`.                                                                      |
| `plano_hora_id`               | `uuid`          | → `plano_atividades_horas`. **Nula = atividade não planeada** (RD-07).                    |
| `planeado_para`               | `timestamptz`   | Preenchida se e só se `plano_hora_id` estiver preenchida (`CHECK`).                       |
| `opcao_resultado_id`          | `uuid`          | A avaliação (Bem, Fez…). Tem de ser do mesmo tipo de atividade (verificado na aplicação). |
| `nivel_ajuda`                 | `text`          | O que de facto aconteceu.                                                                 |
| `observacoes`                 | `text`          | Dado de saúde. Nunca em logs nem no Sentry (ADR-006).                                     |

- **`registos_atividade_valores`**: `registo_atividade_id`, `campo_medicao_id`, `valor numeric NOT NULL`. Uma linha por medição (sistólica, diastólica…).
  - _Rejeitado:_ um `jsonb` no registo. Sem chave estrangeira nem tipo, e os gráficos de evolução (FU-02) e os limites ficam mais difíceis.
- **`registos_atividade_ajudantes`**: `registo_atividade_id`, `funcionario_id` ("+ AJUDANTE", RD-06).
- Índices: `(organizacao_id, utente_id, registado_em DESC)` para os últimos registos (RD-06, "Últimos registos") e `(organizacao_id, plano_hora_id, planeado_para)` para a junção do 6.3.
- **Sem unicidade em `(plano_hora_id, planeado_para)`.** Dois tablets offline podem registar a mesma atividade, e o ADR-003 manda nunca descartar um registo. O ecrã mostra "registada 2 vezes" e a pessoa anula uma.
- **Volume:** ~365 mil linhas por ano para 50 utentes (ADR-002). Não se particiona agora; é o degrau 2 do ADR-002 quando for preciso.

**`tipos_ocorrencia`** (catálogo, RD-09: Queda, Febre, Recusa alimentar…): `nome`, `codigo`, `ativo`.

**`ocorrencias`** (RD-09): colunas de registo assinado, `utente_id` (`CASCADE`), `tipo_ocorrencia_id`, `aconteceu_em`, `observacoes`. Uma ocorrência é de **um** utente, como no Registo Diário do MySenior. Ocorrências com vários utentes (o exemplo do ADR-006) ficam para quando houver o pedido; acrescenta-se uma tabela de ligação sem partir esta.

## 7. Eliminação e conservação (ADR-006)

| Caso                             | O que acontece no modelo                                                                                                                                                                   |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Utente sai ou falece             | `inscricoes.data_fim`, `utentes.estado = 'arquivado'`, `arquivado_em`, `motivo_arquivo`. Os dados ficam só de leitura.                                                                     |
| Utente eliminado definitivamente | `DELETE` em `utentes`: as inscrições, o plano, as ausências, os registos e as ocorrências apagam-se em cascata. O registo de eliminações (ticket do ADR-006) guarda só o ID.               |
| Funcionário sai                  | `estado = 'desativado'`, `data_saida`. As credenciais são revogadas (ADR-003).                                                                                                             |
| Funcionário eliminado            | `estado = 'anonimizado'`: ficam `id` e `nome`; `nome_curto`, `telefone` e `foto_ficheiro_id` limpam-se; as credenciais e as ligações a locais apagam-se. Os registos de que é autor ficam. |
| Organização sai                  | Apagada por inteiro pela função restrita do ADR-006, secção 7.                                                                                                                             |

## 8. Ordem de implementação (depois do #36)

Cada passo é um ticket com a sua migração e os seus testes. O teste de catálogo do #36 verifica sozinho o RLS e as chaves compostas de cada tabela nova.

1. **Locais, turnos, funções e funcionários** (sem credenciais). Valores por omissão dos turnos e das funções.
2. **Utentes e inscrições**, com o gerador de dados fictícios do `packages/fake-data`.
3. **Catálogo de atividades e de ocorrências**, com os valores por omissão.
4. **Plano de cuidados, feriados e o pacote do cálculo do 6.3**, com testes de cada frequência, feriados, mudança de hora, ausências e mudanças de plano.
5. **Registos de atividade, ocorrências e ausências**: depende do ticket do login (chaves de registo, ADR-003).

O `planos_individuais`, o `utentes_identificacao` e o `utentes_saude` só se criam quando um ecrã os usar (M3).

## 9. Perguntas em aberto

Para confirmar com a Coophousing ou no Registo Diário do MySenior (só leitura, com o dono presente). Nenhuma bloqueia a implementação.

1. **Os estados do RD-03** (em atraso, por tratar, hora ultrapassada): a tabela do 6.3 é uma dedução.
2. **Corrigir um registo** no MySenior: edita, apaga ou não deixa?
3. **Frequência mensal num dia que o mês não tem** (31 em abril): o 6.3 assume o último dia do mês.
4. **Valores do sexo** e dos outros campos de escolha da ficha.
5. **O formulário do plano individual** (para o M3): os campos já estão visíveis nos modelos do MySenior, falta desenhá-los.

Respondidas na sessão de 12/12/2026 (só leitura dos modelos dos ecrãs, sem dados de utentes): onde vive o plano de cuidados (6.1), as frequências e as horas "durante o turno" (6.2) e os níveis de ajuda (secção 5).
