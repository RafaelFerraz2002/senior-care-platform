# Migração do MySenior para o piloto: spike

- **Ticket:** [#27](https://github.com/RafaelFerraz2002/senior-care-platform/issues/27) (épico [#3](https://github.com/RafaelFerraz2002/senior-care-platform/issues/3))
- **Data:** 2026-12-12
- **Estado:** concluído. O dono escolheu a exportação completa do MySenior como origem dos dados (12/12/2026).
- **Fontes:** o levantamento do MySenior de 26/09/2026, a base Requisitos no Notion (validações do dono de 13/10/2026) e uma sessão só de leitura a 12/12/2026, com o login feito pelo dono, em que se leram os modelos dos ecrãs e o código da aplicação, sem abrir dados de utentes. Nenhum dado real foi lido para este documento.

## 1. O que muda a decisão

- **A dimensão é pequena:** 13 utentes ativos, todos em estrutura residencial; 0 em centro de dia e 0 em apoio domiciliário.
- **Não há planos individuais para migrar:** 0 ativos, 0 em rascunho, 13 utentes sem plano (UT-07). O que existe é o **plano de cuidados** (as atividades de vida diária de cada utente, com hora e nível de ajuda), que o Registo Diário mostra (RD-05).
- **O MySenior continua a ser o registo oficial durante o piloto** (ADR-006, secção 2): o piloto corre em paralelo, num local, de preferência só com o Registo Diário.
- **Dados reais só em produção** (ADR-006). Os ficheiros exportados nunca entram no repositório, em issues nem no computador de desenvolvimento para lá do tempo de carregar a produção.

Com 13 utentes e sem histórico obrigatório, **a migração do piloto é pequena e pode ser quase manual**. Um importador genérico não se paga agora.

## 2. Exportações que o MySenior permite

| Via                                                        | O que se sabe                                                                                                                                                                                                                                                                                | Confiança                                              | Para confirmar                                                                                                                                                                           |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Administração → Exportações** (AD-08)                    | **Exporta todos os dados da organização** num pedido assíncrono: pede-se um email, o MySenior avisa quando estiver pronta, e descarrega-se a partir da lista. Só um pedido por dia. A lista está vazia: nunca foi pedida nenhuma.                                                            | Visto a 12/12/2026                                     | O conteúdo do ficheiro (que tabelas, CSV ou outro formato dentro do zip). Só se sabe pedindo uma: **é uma ação de escrita e sai com todos os dados reais**, por isso só o dono a decide. |
| **API pública** (AD-09)                                    | A documentação tem **um só serviço: pedir a mesma exportação de todos os dados**. `POST` autenticado com o cabeçalho `ApiKey`; quando acaba, o MySenior chama um webhook nosso, e o ficheiro descarrega-se como **zip** (`application/zip`). Não há leitura por entidade (utentes, planos…). | Documentação lida a 12/12/2026                         | Nada a mais: dá o mesmo zip que a via anterior, com o trabalho extra de uma chave e de um webhook.                                                                                       |
| **Relatórios** (botão "Relatório" em quase todos os ecrãs) | Existem; formato desconhecido (PDF ou Excel?).                                                                                                                                                                                                                                               | Botões vistos                                          | Um relatório da pesquisa avançada de utentes (UT-03) com as colunas certas daria a lista de utentes. Gerar um relatório pode ficar registado do lado do MySenior.                        |
| **Pedido formal ao fornecedor**                            | A Coophousing é a responsável pelo tratamento e o MySenior é subcontratante. O contrato de subcontratação deve prever a devolução dos dados no fim do serviço (RGPD, art. 28.º, n.º 3, alínea g).                                                                                            | Regra geral do RGPD; o contrato concreto não foi visto | A Coophousing pede ao MySenior uma exportação completa. É a via certa para a mudança definitiva, depois do piloto.                                                                       |
| Ler a API interna da aplicação web                         | O browser chama a API do MySenior para cada ecrã, e seria possível ler esses dados.                                                                                                                                                                                                          | Visto no levantamento                                  | **Não recomendado:** contorna o fornecedor, depende dos termos do contrato e faz passar dados reais por ferramentas de desenvolvimento.                                                  |

**Conclusão:** só há uma exportação estruturada, o **zip com todos os dados**, pela Gestão ou pela API. Para o piloto chega a Gestão, sem criar chave nem webhook.

**O que a sessão de 12/12/2026 também confirmou** (a pergunta do plano de cuidados): o MySenior guarda por utente um plano de cuidados separado do plano individual, com frequência única, diária, semanal ou mensal, repetição de N em N, feriados incluídos ou não, datas de início e fim, e horas certas ou "durante o turno". O [modelo de dados](data-model.md#62-tabelas) já segue estas regras.

**Relatório de segurança da sessão:** o único pedido de escrita ao servidor foi a entrada, feita pelo dono. Todos os outros foram leituras (`GET`). Não se carregou em "Nova Exportação", não se criou nenhuma chave da API e não se abriu a ficha de nenhum utente. A sessão ficou aberta no browser da app Claude.

## 3. Mapeamento para o modelo de dados

Campos conhecidos do MySenior (Notion, Requisitos) → tabelas do [modelo de dados](data-model.md).

| MySenior                                                                                                                                | Nosso modelo                                                                 | Notas                                                                                                                                                                                       |
| --------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Organização: código do local, nome, morada, fuso horário (AD-02)                                                                        | `organizacoes` + `locais`                                                    | O código do login é do ticket do login (ADR-003).                                                                                                                                           |
| Respostas sociais ativas (AD-03)                                                                                                        | `locais.respostas_sociais`                                                   |                                                                                                                                                                                             |
| Turnos (AD-03)                                                                                                                          | `turnos`                                                                     | Copiar as horas da Coophousing.                                                                                                                                                             |
| Funções (FN-07)                                                                                                                         | `funcoes`                                                                    |                                                                                                                                                                                             |
| Funcionário: nome, função, perfil, respostas sociais (FN-07)                                                                            | `funcionarios` + `funcionarios_locais`                                       | **O PIN não migra:** cada pessoa recebe um PIN novo e troca-o na primeira entrada (ADR-003). Os perfis do MySenior não se copiam: as permissões novas atribuem-se no ticket das permissões. |
| Utente: nome completo, nome a ser tratado, data de nascimento, sexo (UT-04)                                                             | `utentes`                                                                    |                                                                                                                                                                                             |
| Inscrição: resposta social, nº de processo, data de admissão, quarto (FU-04)                                                            | `utentes.numero_processo` + `inscricoes`                                     | O nº de processo mantém-se, para a equipa reconhecer os utentes.                                                                                                                            |
| Foto do utente                                                                                                                          | `utentes.foto_ficheiro_id`                                                   | Só quando houver ficheiros. Útil no tablet (RD-03), mas pode entrar depois.                                                                                                                 |
| Grupos e tipos de AVD, resultados possíveis (AV-01, AV-03, RD-07)                                                                       | `grupos_atividade`, `tipos_atividade`, `opcoes_resultado`, `campos_medicao`  | Configuração, não é dado pessoal. Comparar com os valores por omissão e acrescentar o que faltar.                                                                                           |
| Plano de cuidados por utente: atividade, frequência, horas, indicações, tipo de ajuda (RD-05, RD-06)                                    | `plano_atividades`, `plano_atividades_frequencias`, `plano_atividades_horas` | As regras são as mesmas do MySenior, por isso o plano passa sem perdas.                                                                                                                     |
| Tipos de ocorrência (RD-09)                                                                                                             | `tipos_ocorrencia`                                                           |                                                                                                                                                                                             |
| Cartões, saúde, pessoas relacionadas (FU-04)                                                                                            | `utentes_identificacao`, `utentes_saude`, (M3)                               | Não migram no piloto.                                                                                                                                                                       |
| Terapêutica, vacinas, alergias, consultas, feridas, documentos, diários, ocorrências e registos antigos, mensalidades, DP, candidaturas | (módulos do M3)                                                              | Não migram no piloto.                                                                                                                                                                       |

## 4. O que migra no piloto

**Migra:**

- a configuração: locais, respostas sociais, turnos, funções, catálogo de atividades e tipos de ocorrência;
- os funcionários do local do piloto: nome, nome curto, função, local (sem PIN nem senha);
- os utentes do local do piloto: nome completo, nome a ser tratado, data de nascimento, sexo, nº de processo, inscrição (resposta social, data de admissão, quarto);
- o plano de cuidados de cada utente: atividades, horas, dias e nível de ajuda.

**Fica de fora, e porquê:**

- **Histórico de registos, ocorrências e diários:** o MySenior continua a ser o registo oficial durante o piloto, por isso o histórico continua lá. Trazê-lo é o maior volume de dados de saúde e o mais difícil de validar, para um benefício que o piloto não precisa. Revê-se na mudança definitiva.
- **Identificação, saúde, terapêutica e documentos:** o piloto não tem ecrãs que os usem. Pelo princípio da minimização (ADR-006), não se trazem dados que não se usam.
- **PINs e senhas:** nunca se copiam credenciais de outro sistema (ADR-003).

_Rejeitado:_ migrar tudo de uma vez para não fazer duas migrações. Trazia dados de saúde sem ecrã para os ver nem auditoria para os proteger, contra o ADR-006.

## 5. Plano de migração

1. **Origem dos dados: a exportação completa do MySenior** (decisão do dono, 12/12/2026). Os dados vêm estruturados e sem erros de cópia, e o mesmo caminho serve depois para a mudança definitiva. Como o zip traz **todos** os dados da organização, incluindo a saúde de todos os utentes:
   - **só se pede quando a produção existir** e o importador estiver testado no staging, nunca antes. Um pedido feito agora deixava os dados reais num computador sem sítio para onde ir;
   - o pedido fica registado: quem o fez, quando e porquê (ADR-006, saída de dados), e a Coophousing, que é a responsável pelo tratamento, sabe e concorda antes de ser feito;
   - o zip abre-se só no ambiente de produção, ou numa máquina controlada só durante o carregamento, e apaga-se a seguir. O importador lê apenas o que a secção 4 diz que migra e ignora o resto;
   - nunca entra no repositório, em issues, em logs nem em ferramentas de IA.

   _Rejeitado:_ uma folha preenchida pela Coophousing. Só trazia o que migra, mas com erros de cópia, e teria de ser feita de novo na mudança definitiva.

2. **Formato de entrada:** o formato dos ficheiros dentro do zip ainda não se conhece. O importador começa por um passo que só lê a estrutura (nomes dos ficheiros e das colunas, sem os valores), para se escrever o mapeamento da secção 3 contra a estrutura real. Para o ensaio no staging, cria-se um zip **fictício** com a mesma estrutura.
3. **Carregamento:** o importador escreve pelo `withOrganizacao`, nunca com o papel dono, e corre **contra a produção**. É um ticket à parte (o importador está fora do âmbito do #27).
4. **Ensaio:** o importador corre antes no staging com o zip **fictício**, para apanhar erros de formato sem dados reais.

## 6. Validação com a Coophousing

1. **Contagens:** utentes, funcionários e atividades planeadas por utente iguais às do MySenior.
2. **Lista lado a lado:** a direção técnica confere, utente a utente, o nome, o nº de processo, a data de admissão e o quarto na Gestão nova.
3. **Um turno de prova:** para cada utente, as atividades de um turno no Registo Diário novo comparadas com as do MySenior (nome, hora, nível de ajuda).
4. **Aceitação escrita** da Coophousing antes de o piloto começar, junto com a checklist de entrada do ADR-006 (secção 13).

## 7. Estado do #27

- [x] Levantamento das exportações (secção 2).
- [x] Mapeamento para o modelo de dados (secção 3).
- [x] O que migra e o que fica de fora (secção 4).
- [x] Plano de migração e de validação (secções 5 e 6), com a origem dos dados decidida.

**A seguir:** um ticket para o importador (depois do modelo de dados e do staging), com o passo de leitura da estrutura do zip e o ensaio com um zip fictício.
