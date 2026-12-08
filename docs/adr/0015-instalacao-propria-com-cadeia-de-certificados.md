# ADR-0015: Distribuir um único software para instalação própria, com a chave de cada instalação certificada pela AC do Veridit

- **Status:** Aceita. Revisa parcialmente a ADR-0004 (passo 3, assinatura) e a ADR-0009 (implantação)
- **Data:** 2026-12-08
- **Decisores:** Daniel Santana, Davi Guimarães, Gabriel Barreto e Leone de Castro (equipe implementadora)
- **De acordo da equipe autora da arquitetura:** <!-- pendente: colher nesta sessão -->
- **Características arquiteturais relacionadas:** Integridade e autenticidade das evidências (ADR-0001),
  Segurança, Implantabilidade, Portabilidade
- **Requisitos e restrições relacionados:** [nova demanda do cliente](../nova-demanda-cliente.md), exigência 4
  (sistema na infraestrutura da instituição, operado pela TI dela; evidências com a mesma validade jurídica;
  sem versões distintas do software); REQ11, REQ09, REQ14, REQ15

## Contexto

Algumas instituições vão rodar o Veridit na própria infraestrutura. A exigência tem duas partes:

1. as evidências geradas lá devem ter **a mesma validade jurídica** das geradas no ambiente do Veridit;
2. **não pode haver versões distintas** do software.

A validade de uma evidência vem da ADR-0004: hash, manifesto **assinado com a chave da plataforma** (KMS/HSM,
nunca exportada), carimbo do tempo de terceiro (ADR-0012), WORM e custódia. Numa instalação própria, quem opera
o servidor é a TI da instituição, não o Veridit. A pergunta é: com que chave o manifesto é assinado, e como um
terceiro (juiz, perito) confia nela?

Copiar a chave do Veridit para cada cliente quebra a regra "chave nunca exportada". Criar uma chave solta por
instalação faz cada cliente ter uma verificação diferente.

## Decisão

Vamos distribuir **o mesmo software** e dar a cada instalação **uma chave própria certificada pela Autoridade
Certificadora (AC) do Veridit**.

- **Cadeia de certificados (revisa o passo 3 da ADR-0004).**
  - O Veridit mantém uma **AC raiz** offline e uma **AC intermediária** de instalações, em HSM.
  - Cada instalação, inclusive o próprio ambiente do Veridit, gera **a própria chave de assinatura** no
    HSM/KMS dela. A chave nunca sai de lá.
  - A instalação envia um pedido de certificado (CSR), e a AC intermediária emite um certificado que
    identifica a instalação (organização, ambiente) com validade limitada.
  - O pacote selado passa a levar `cadeia-certificados.pem` (certificado da instalação e intermediária). O
    `VERIFICACAO.txt` verifica a assinatura **até a raiz do Veridit**, publicada no site e no repositório.
  - O certificado de uma instalação comprometida ou encerrada é **revogado** (lista de revogação publicada).
    Evidências já seladas continuam válidas, porque o carimbo do tempo prova que a assinatura é anterior à
    revogação.
- **Carimbo do tempo:** mesma regra da ADR-0012. A autoridade é configuração (`URL_CARIMBO_TEMPO`); a
  instituição pode usar a ACT ICP-Brasil que já contrata. A instalação precisa de saída de rede só para a TSA.
- **Um software, várias configurações (revisa a ADR-0009).**
  - Um único conjunto de **imagens de contêiner versionadas e assinadas**, publicado a cada versão.
  - Dois empacotamentos do mesmo artefato: Helm chart (Kubernetes, com autoescalonamento KEDA da ADR-0009)
    e Docker Compose (instalações menores, réplicas fixas).
  - Tudo o que muda entre ambientes é **configuração**, atrás das portas que já existem: KMS/HSM
    (`Assinador`), armazenamento S3 compatível (`ArmazenamentoEvidencias`), TSA (`CarimboTempo`), e-mail
    (`EnviadorEmail`) e banco (`ResolvedorInquilino`, ADR-0014: uma instalação própria é um único silo).
  - Pagamentos (ADR-0006) ficam desligados por configuração na instalação própria: os créditos vêm do
    contrato, lançados como `AJUSTE` (ADR-0008).
- **Atualizações.** A instituição atualiza pela mesma linha de versões do SaaS, com migrações compatíveis
  (ADR-0014). Não há ramo de código por cliente.

## Alternativas consideradas

| Alternativa | Prós | Contras |
|---|---|---|
| **Chave por instalação, certificada pela AC do Veridit** | Mesma verificação para todos; a chave nunca sai do HSM da instalação; revogação por instalação | O Veridit passa a operar uma AC (raiz offline, intermediária, revogação) |
| Assinatura remota pelo Veridit central (a instalação envia o hash) | Uma única chave; simples | A instalação depende do Veridit no ar e de rede externa; o Veridit assina algo que não capturou |
| Certificado ICP-Brasil da instituição (e-CNPJ) | Validade jurídica forte no Brasil | Deixa de ser "a mesma validade do Veridit": a verificação muda por cliente, e o certificado depende de cada instituição |
| Copiar a chave do Veridit para cada instalação | Nenhuma mudança na verificação | Quebra a ADR-0004 (chave nunca exportada); um vazamento compromete todas as evidências |
| Versão separada do software para instalação própria | Liberdade para adaptar | Proibido pela exigência 4; dobra manutenção e testes |

## Justificativa

A validade de uma evidência não vem de onde o servidor roda, e sim de três coisas verificáveis: a assinatura
leva a uma raiz confiável, o carimbo do tempo é de terceiro e os arquivos batem com o manifesto. Com a cadeia de
certificados, toda evidência, do SaaS ou de uma instituição, é verificada do mesmo jeito, até a mesma raiz.
Isso é o que torna a validade "a mesma". A chave continua nunca exportada, como na ADR-0004.

A exigência de não ter versões distintas é atendida pela arquitetura que já existe: as dependências de
infraestrutura estão atrás de portas (inversão de dependência), então trocar de KMS, S3, TSA ou banco é
configuração. A troca do FreeTSA pela DigiCert (ADR-0012) mostrou isso na prática.

## Consequências

**Positivas**

- Uma única forma de verificar qualquer evidência, offline, com `openssl`.
- Comprometimento de uma instalação é contido: revoga-se só o certificado dela.
- Um único código e uma única linha de versões.

**Negativas / trade-offs**

- O Veridit passa a operar uma AC: cerimônia da raiz, emissão, renovação e lista de revogação.
- O pacote fica um pouco maior (cadeia de certificados) e a verificação ganha um passo.
- A instituição precisa de HSM ou KMS próprio, de armazenamento com Object Lock e de saída para a TSA.

**Riscos**

- A TI da instituição desliga o Object Lock ou adultera o ambiente. Mitigação: a evidência continua
  verificável pela assinatura e pelo carimbo; a instalação verifica, ao iniciar, que o bucket tem Object Lock
  em modo COMPLIANCE e se recusa a selar sem ele.
- Certificado expirado sem renovação para a selagem. Mitigação: alerta de expiração e renovação automática
  por CSR.

## Conformidade

- Teste ponta a ponta com duas instalações (duas chaves, mesma raiz): os dois pacotes verificam com o mesmo
  comando; um pacote assinado por chave não certificada falha.
- Teste de revogação: depois de revogar o certificado, uma evidência carimbada antes continua válida e uma
  nova selagem é recusada.
- Função de aptidão no CI: as imagens publicadas são as mesmas para SaaS e instalação própria (mesmo digest),
  e não há código condicionado ao cliente.

## Notas

- ADRs relacionadas: 0004 e 0009 (revisadas parcialmente), 0006 (pagamentos desligáveis), 0008 (`AJUSTE`),
  0012 (TSA configurável), 0014 (instalação própria como silo). Resultado da reavaliação em
  [reavaliacao-nova-demanda.md](reavaliacao-nova-demanda.md).
- As ADRs 0004 e 0009 permanecem sem alteração no repositório da equipe autora; a revisão fica registrada nesta ADR.
- Elaborada em sala, na sessão supervisionada de 2026-12-08, com apoio de ferramenta de IA (Claude Code). A
  equipe escolheu a alternativa (cadeia de certificados) e assume a decisão. Registro da interação: <!-- local do registro da interação com IA -->.
