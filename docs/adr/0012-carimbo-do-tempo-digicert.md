# ADR-0012: Trocar a autoridade de carimbo do tempo do FreeTSA pela DigiCert

- **Status:** Aceita. Substitui a [ADR-0011](0011-carimbo-do-tempo-freetsa.md)
- **Data:** 2026-12-08
- **Decisores:** Daniel Santana, Davi Guimarães, Gabriel Barreto e Leone de Castro (equipe implementadora)
- **De acordo da equipe autora da arquitetura:** Cauã Marinho, João Ferraz, Guilherme Loiola e Davi Araújo. Concordância dada em sala, na sessão supervisionada de 2026-12-08, por Cauã Marinho
- **Características arquiteturais relacionadas:** Integridade e autenticidade das evidências (ADR-0001), Disponibilidade, Custo
- **Requisitos e restrições relacionados:** REQ11 e REQ09 (concluir captura e gravação), REQ14 e REQ15 (relatório e .zip com o carimbo); restrição do projeto: sem orçamento para serviços pagos

## Contexto

A ADR-0011 trocou a ACT credenciada na ICP-Brasil (passo 4 da ADR-0004) pelo **FreeTSA**, uma autoridade
pública e gratuita que segue a RFC 3161. Ela já listava como risco "indisponibilidade do FreeTSA impede a
selagem".

O risco se concretizou. Pelo menos desde 2026-12-07, o FreeTSA responde HTTP 200, mas **recusa todo pedido**
(`Status: Rejected — Error during serial number generation`). Testamos com o cliente da plataforma e com
`openssl ts`, com e sem nonce, em dias diferentes. Com isso, nenhuma evidência chega a "Concluído": a
selagem tenta 5 vezes (ADR-0007), publica `SelagemFalhou`, e a saga estorna os créditos. O fluxo principal
do produto (REQ09 a REQ15) fica parado por causa de um serviço externo sem SLA.

Na mesma data, três outras autoridades públicas RFC 3161 emitiram carimbos válidos para o mesmo pedido:
DigiCert (`http://timestamp.digicert.com`), Sectigo (`http://timestamp.sectigo.com`) e SSL.com
(`http://ts.ssl.com`).

## Decisão

Vamos obter o carimbo do tempo da **DigiCert** (`http://timestamp.digicert.com`) no lugar do FreeTSA.

- Continuam valendo da ADR-0011:
  - a mudança é só de configuração (`URL_CARIMBO_TEMPO`), atrás da porta `CarimboTempo`;
  - o carimbo é pedido sobre o SHA-256 do manifesto e conferido antes de aceito (status e hash carimbado);
  - os demais passos da ADR-0004 não mudam.
- O endpoint é HTTP, sem TLS. Isso não enfraquece a evidência, porque a resposta RFC 3161 é assinada pela
  autoridade. Uma resposta adulterada no caminho falha na conferência do hash e na verificação da
  assinatura.
- O `VERIFICACAO.txt` gravado com cada evidência passa a citar a autoridade que de fato emitiu o carimbo.
  Ele também explica a verificação com os certificados raiz do próprio sistema operacional: a raiz da
  DigiCert já vem neles, então ninguém precisa baixar certificados da autoridade.
- Evidências já seladas com o FreeTSA continuam válidas. O carimbo de cada uma fica no WORM e é conferido
  com a própria resposta gravada, sem consultar a autoridade.

## Alternativas consideradas

| Alternativa | Prós | Contras |
|---|---|---|
| Manter o FreeTSA e esperar ele voltar | Nenhuma mudança | Selagem parada por tempo indeterminado; inviabiliza a entrega e a apresentação |
| **DigiCert** | Autoridade comercial com alta disponibilidade; raiz nos repositórios de certificados dos sistemas operacionais; verificação com `openssl ts -verify` sem passos extras | Fora da ICP-Brasil (igual ao FreeTSA); serviço gratuito sem contrato |
| Sectigo | Mesmas vantagens da DigiCert; a resposta identifica o assinante pelo nome | Nenhuma vantagem concreta sobre a DigiCert para o projeto |
| SSL.com | Funciona | Menos conhecida; nenhuma vantagem |
| Várias autoridades em sequência (se uma falhar, tenta a próxima) | Remove o ponto único de falha | Mais código e mais casos de teste; carimbos de autoridades diferentes por evidência. Fica como evolução |
| Carimbo emitido pela própria plataforma | Sem dependência externa | Rejeitado pela ADR-0011: a plataforma estaria atestando a si mesma |

## Justificativa

A propriedade que a ADR-0004 exige (um terceiro independente, em formato RFC 3161, verificável fora da
plataforma) é preservada. A DigiCert é uma das maiores autoridades certificadoras públicas, e o serviço de
carimbo dela também é usado para assinatura de código. Por isso a expectativa de disponibilidade é bem
maior que a do FreeTSA. Como a raiz já está nos repositórios dos sistemas, a verificação por terceiros
(advogado, perito) fica mais simples do que era.

## Consequências

**Positivas**

- A selagem volta a funcionar e o registro chega a "Concluído".
- A verificação do pacote não exige baixar certificados da autoridade.
- A ADR-0011 confirmou na prática o valor da porta `CarimboTempo`: a troca mexeu só na configuração e no
  texto de verificação.

**Negativas / trade-offs**

- Continua sem a presunção de validade da ICP-Brasil (igual à ADR-0011).
- Continua dependendo de um serviço gratuito, sem SLA contratado.

**Riscos**

- Indisponibilidade ou mudança de política da DigiCert. Mitigações:
  - retentativas e estorno, sem perda de crédito (ADR-0007);
  - a troca de autoridade é configuração (Sectigo e SSL.com já foram testadas);
  - a alternativa com várias autoridades em sequência fica registrada como evolução.

## Conformidade

- Teste de unidade com uma resposta real da DigiCert (`servicos/evidencias/test/fixtures/digicert-teste.tsr`):
  confere status, hash carimbado e horário. O teste com a resposta do FreeTSA continua, como evidência de
  que respostas antigas seguem legíveis.
- Os testes ponta a ponta (`scripts/e2e-sessao.mjs` e `scripts/e2e-web.mjs`) exigem "carimbo do tempo
  confere com o manifesto" e mostram a autoridade na tela.

## Notas

- ADRs relacionadas:
  - ADR-0011, substituída por esta;
  - ADR-0004, cujo passo 4 continua substituído parcialmente;
  - ADR-0007 (retentativas e saga).
- Histórico:
  - 2026-12-08: redigida fora de sala como Proposta, a pedido da equipe implementadora, porque a
    indisponibilidade do FreeTSA impedia a selagem;
  - 2026-12-08: aceita em sala, na sessão supervisionada, com o de acordo da equipe autora (Cauã Marinho).
    A ADR-0011 passou a "Substituída pela ADR-0012".
- Redigida com apoio de ferramenta de IA (Claude Code); a equipe avaliou e assume a decisão.
