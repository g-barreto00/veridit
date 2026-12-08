# Reavaliação das ADRs diante da nova demanda do cliente

- **Data:** 2026-12-08, sessão supervisionada em sala
- **Equipe:** Daniel Santana, Davi Guimarães, Gabriel Barreto e Leone de Castro
- **Demanda:** [nova-demanda-cliente.md](../nova-demanda-cliente.md). O Veridit passa a atender grandes
  escritórios e instituições públicas, mantendo os usuários individuais. São quatro exigências:
  1. organizações com vários usuários e papéis;
  2. créditos e evidências compartilhados na organização;
  3. dados isolados por organização, com instituições públicas em banco próprio e custo baixo para os
     pequenos;
  4. instalação na infraestrutura do cliente, com a mesma validade jurídica e sem versões distintas.

## Resultado

Quatro decisões foram revisadas parcialmente, por três ADRs novas. As demais foram mantidas, com a
justificativa abaixo.

| ADR | Decisão | Exigências que a afetam | Resultado | Justificativa |
|---|---|---|---|---|
| 0001 | Top 4: segurança, integridade, confiabilidade, escalabilidade | 3, 4 | **Mantida** | O isolamento entre organizações é segurança, que já é a prioridade 1. A instalação própria pede implantabilidade e portabilidade, mas elas são atendidas por táticas (portas e configuração, ADR-0015) e não mudam o estilo. O cenário de segurança passa a ler "cada usuário só acessa os registros da própria organização, conforme o papel" (ADR-0013) |
| 0002 | Estilo baseado em serviços com mensageria | 1, 4 | **Mantida** | Os mesmos serviços atendem às novas exigências: organizações e papéis ficam no serviço de Identidade e Acesso, e não é preciso um serviço novo. O mesmo conjunto de serviços é distribuído para a instalação própria (ADR-0015) |
| 0003 | Captura em navegador remoto isolado | 4 | **Mantida** | O isolamento do navegador independe de quem opera o servidor. Na instalação própria, a TI da instituição roda a mesma imagem e a mesma rede de captura com proxy de saída |
| 0004 | Selagem: hash, manifesto assinado, carimbo, WORM, custódia | 2, 4 | **Revisada parcialmente** pela [ADR-0015](0015-instalacao-propria-com-cadeia-de-certificados.md) | Passo 3: cada instalação assina com a própria chave, certificada pela AC do Veridit, e o pacote leva a cadeia. A custódia passa a registrar qual membro acessou (ADR-0013). Os outros passos não mudam |
| 0005 | JWT curto, refresh revogável, Argon2id | 1 | **Revisada parcialmente** pela [ADR-0013](0013-organizacoes-papeis-e-compartilhamento.md) | O token passa a levar organização ativa e papel; a autorização passa a ser por organização e papel. Tokens, revogação, senhas e recuperação não mudam |
| 0006 | Pagamentos via Mercado Pago | 2, 4 | **Mantida** | A compra credita a carteira da organização (ADR-0013); só o `ADMIN` compra. Na instalação própria, os pagamentos ficam desligados por configuração, e os créditos vêm do contrato (ADR-0015) |
| 0007 | Outbox, filas duráveis, DLQ, saga | 1, 2 | **Mantida** | O mecanismo não muda. Os eventos ganham `organizacaoId` numa nova versão do envelope, aceita junto com a anterior durante a migração |
| 0008 | Carteira como livro-razão com reserva | 2 | **Revisada parcialmente** pela [ADR-0013](0013-organizacoes-papeis-e-compartilhamento.md) | O titular da carteira passa a ser a organização, e cada lançamento guarda o usuário que o originou. Livro-razão, reserva, idempotência e concorrência não mudam |
| 0009 | Workers de captura sem estado com autoescalonamento | 3, 4 | **Revisada parcialmente** pela [ADR-0015](0015-instalacao-propria-com-cadeia-de-certificados.md) | Os workers continuam sem estado e sem banco. A implantação passa a ser um artefato único (imagens versionadas) com dois empacotamentos: Helm com KEDA e Docker Compose. O limite de sessões simultâneas passa a valer também por organização |
| 0010 | PostgreSQL com esquema por serviço, objetos em S3 | 3 | **Revisada parcialmente** pela [ADR-0014](0014-isolamento-hibrido-dos-dados-por-organizacao.md) | Isolamento por organização em modelo híbrido: banco compartilhado com RLS para individuais e pequenos, banco e buckets dedicados para instituições públicas. Esquema por serviço e criptografia de campo continuam |
| 0011 | Carimbo do tempo pelo FreeTSA | — | **Sem efeito** | Já substituída pela ADR-0012 nesta mesma sessão, por outro motivo (FreeTSA fora do ar) |
| 0012 | Carimbo do tempo pela DigiCert | 4 | **Mantida** | A autoridade já é configuração. A instalação própria pode usar a mesma TSA ou a ACT ICP-Brasil que a instituição contratar (ADR-0015) |

## Novas ADRs

| ADR | Decisão | Exigências |
|---|---|---|
| [0013](0013-organizacoes-papeis-e-compartilhamento.md) | Organização como titular dos recursos, com papéis `ADMIN`, `MEMBRO` e `CONSULTA`; individual vira organização pessoal | 1, 2 |
| [0014](0014-isolamento-hibrido-dos-dados-por-organizacao.md) | Isolamento híbrido: pool com Row-Level Security e silo com banco e buckets dedicados | 3 |
| [0015](0015-instalacao-propria-com-cadeia-de-certificados.md) | Um único software; chave de assinatura por instalação, certificada pela AC do Veridit | 4 |

## Situação da implementação

A nova demanda foi apresentada depois que a entrega final já estava em andamento. As ADRs 0013 a 0015 registram
a arquitetura atualizada. A implementação delas não faz parte dos requisitos REQ01–REQ15 entregues (ver
[requisitos-entrega-final.md](../requisitos-entrega-final.md)), e as portas existentes (`Assinador`,
`ArmazenamentoEvidencias`, `CarimboTempo`, `EnviadorEmail`) já são os pontos de extensão que ela vai usar.

## Notas

- Elaborada em sala, na sessão supervisionada de 2026-12-08, com apoio de ferramenta de IA (Claude Code). A
  equipe escolheu as alternativas das ADRs 0014 e 0015 e assume as decisões. Registro da interação:
  <!-- local do registro da interação com IA -->.
