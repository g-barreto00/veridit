# ADR-0013: Introduzir organizações com papéis, e créditos e evidências pertencentes à organização

- **Status:** Aceita. Revisa parcialmente a ADR-0005 (identidade e autorização) e a ADR-0008 (titular da carteira)
- **Data:** 2026-12-08
- **Decisores:** Daniel Santana, Davi Guimarães, Gabriel Barreto e Leone de Castro (equipe implementadora)
- **De acordo da equipe autora da arquitetura:** <!-- pendente: colher nesta sessão -->
- **Características arquiteturais relacionadas:** Segurança (ADR-0001), Confiabilidade, Extensibilidade (D1)
- **Requisitos e restrições relacionados:** [nova demanda do cliente](../nova-demanda-cliente.md), exigências 1 e 2; D1 (empresas previstas como perfil futuro); REQ01, REQ03, REQ05, REQ08, REQ12, REQ13

## Contexto

Hoje cada conta é individual: o token de acesso traz só o id do usuário e o perfil (ADR-0005), cada
usuário tem uma carteira (ADR-0008), e cada registro pertence a quem o criou. A autorização é "o dono do
recurso é o usuário do token".

A nova demanda pede que grandes escritórios e instituições públicas tenham **vários usuários com papéis
diferentes** (administrador, membro que registra, membro só de consulta) e que **créditos e evidências sejam
compartilhados** dentro da organização. Usuários individuais continuam sendo atendidos.

Sem decisão, cada serviço inventaria sua própria regra de compartilhamento, e a regra "só o dono vê" (ADR-0001,
cenário de segurança) deixaria de ter uma definição única.

## Decisão

Vamos tornar a **organização** o titular dos recursos, com papéis fixos por membro.

- **Organização como titular.** Todo recurso (carteira, registro, evidência) pertence a uma organização. O
  usuário individual tem uma **organização pessoal** criada no cadastro, com ele como único administrador. Assim
  existe um único modelo, sem caminho especial para individuais.
- **Papéis** (no serviço de Identidade e Acesso):
  - `ADMIN`: gerencia membros e papéis, compra créditos, registra e consulta;
  - `MEMBRO`: registra e consulta;
  - `CONSULTA`: só lista, vê detalhes e baixa relatório e .zip.
  Um usuário pode pertencer a mais de uma organização, com um papel em cada.
- **Token (revisa a ADR-0005).** O JWT passa a levar `org` (organização ativa) e `papel`. Trocar de
  organização emite um novo par de tokens. O gateway continua validando localmente; cada serviço autoriza por
  **organização do recurso = `org` do token** e pela permissão do papel.
- **Carteira por organização (revisa a ADR-0008).** A carteira pertence à organização. A reserva continua
  síncrona e idempotente, com a chave do registro, e o lançamento passa a guardar também quem originou a
  operação (usuário). Nada mais muda no livro-razão.
- **Evidências compartilhadas.** Registros e evidências levam `organizacaoId` e `criadoPor`. Todos os membros
  da organização veem os registros dela, conforme o papel. A cadeia de custódia (ADR-0004) passa a registrar o
  usuário que fez cada acesso ou download.
- **Eventos (ADR-0007).** Os contratos ganham `organizacaoId` numa nova versão do envelope. Consumidores
  aceitam as duas versões durante a migração.
- **Perfis da D1.** "Advogado" e "usuário comum" continuam como atributos do usuário (validação de OAB no
  cadastro). "Empresa" deixa de ser um perfil: passa a ser uma organização.

## Alternativas consideradas

| Alternativa | Prós | Contras |
|---|---|---|
| **Organização como titular, organização pessoal para individuais** | Um único modelo de autorização; o individual vira caso particular | Migração dos dados atuais para organizações pessoais |
| Usuário como titular e organização opcional | Não mexe nos individuais | Duas regras de acesso em todos os serviços ("é meu" ou "é da minha organização"); dobra os casos de teste de segurança |
| Compartilhamento por convite, recurso a recurso (ACL) | Granularidade máxima | Não é o que a demanda pede (compartilhar dentro da organização); custo alto de consulta e de auditoria |
| Papéis configuráveis por organização (RBAC dinâmico) | Flexível | Mais complexidade sem pedido do cliente; os três papéis da demanda cobrem o caso |
| Provedor de identidade externo (Keycloak) com organizações | Pronto, com SSO para instituições | Custo de operação, e mais um componente na instalação própria (ADR-0015). Fica como evolução se o SSO for pedido |

## Justificativa

A característica mais afetada é a segurança: "cada usuário só acessa os próprios registros" vira "cada usuário
só acessa os registros da própria organização, conforme o papel". Ter um titular só (a organização) mantém
uma regra única de autorização, aplicada do mesmo jeito em todos os serviços e testável por uma função de
aptidão. A organização pessoal evita um segundo caminho de código para os individuais, que são a maioria hoje.

Papéis fixos atendem exatamente às três funções pedidas, sem a complexidade de um RBAC configurável. Pôr a
organização e o papel no token preserva a decisão central da ADR-0005: validação local no gateway, sem
consultar a Identidade a cada chamada.

## Consequências

**Positivas**

- Uma única regra de autorização em todos os serviços.
- Créditos comprados pela organização servem a todos os membros, e a confiabilidade da carteira (ADR-0008)
  não muda.
- A cadeia de custódia passa a dizer qual membro fez o quê, o que é necessário com vários usuários.

**Negativas / trade-offs**

- Migração: cada usuário atual ganha uma organização pessoal, e carteira e registros passam para ela.
- Mudança de papel ou remoção de membro só vale para o token de acesso no próximo login ou renovação (até
  15 min). Mitigação: remover um membro revoga os refresh tokens dele e põe o `jti` atual na lista de revogação.
- Nova versão dos contratos de eventos.

**Riscos**

- Erro de autorização entre organizações expõe evidências de terceiros. Mitigação: o teste de conformidade
  abaixo e o isolamento no banco (ADR-0014).

## Conformidade

- Teste de autorização: um usuário de outra organização recebe 404 em registro, evidência, relatório e .zip.
- Teste por papel: `CONSULTA` recebe 403 ao iniciar registro ou comprar créditos; `MEMBRO` recebe 403 ao gerenciar
  membros.
- O teste de concorrência da ADR-0008 roda com vários membros da mesma organização reservando ao mesmo tempo.

## Notas

- ADRs relacionadas: 0005 e 0008 (revisadas parcialmente), 0001, 0004 (custódia), 0007 (contratos), 0014
  (isolamento), 0015 (instalação própria). Resultado da reavaliação em
  [reavaliacao-nova-demanda.md](reavaliacao-nova-demanda.md).
- As ADRs 0005 e 0008 permanecem sem alteração no repositório da equipe autora; a revisão fica registrada nesta ADR.
- Elaborada em sala, na sessão supervisionada de 2026-12-08, com apoio de ferramenta de IA (Claude Code). A
  equipe escolheu as alternativas e assume a decisão. Registro da interação: <!-- local do registro da interação com IA -->.
