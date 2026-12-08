# Registros de Decisão Arquitetural (ADRs)

As ADRs 0001 a 0010 são da equipe autora da arquitetura e ficam no repositório dela:
[cauaalmeida01/projeto2 → docs/arquitetura/adr](https://github.com/cauaalmeida01/projeto2/tree/main/docs/arquitetura/adr).
Modelo padronizado: [0000-modelo-adr.md](https://github.com/cauaalmeida01/projeto2/blob/main/docs/arquitetura/adr/0000-modelo-adr.md).

ADRs criadas na implementação (Trabalho III), com o de acordo da equipe autora:

| ADR | Decisão | Relação | Status |
|---|---|---|---|
| [0011](0011-carimbo-do-tempo-freetsa.md) | Carimbo do tempo pelo FreeTSA no lugar de ACT ICP-Brasil | Substitui parcialmente a ADR-0004 (passo 4) | Substituída pela ADR-0012 |
| [0012](0012-carimbo-do-tempo-digicert.md) | Troca o FreeTSA (fora do ar) pela DigiCert como autoridade de carimbo | Substitui a ADR-0011 | Aceita |
| [0013](0013-organizacoes-papeis-e-compartilhamento.md) | Organizações com papéis; créditos e evidências pertencem à organização | Revisa parcialmente as ADRs 0005 e 0008 | Aceita |
| [0014](0014-isolamento-hibrido-dos-dados-por-organizacao.md) | Isolamento híbrido: banco compartilhado com RLS e banco dedicado para instituições públicas | Revisa parcialmente a ADR-0010 | Aceita |
| [0015](0015-instalacao-propria-com-cadeia-de-certificados.md) | Um único software para instalação própria; chave por instalação certificada pela AC do Veridit | Revisa parcialmente as ADRs 0004 e 0009 | Aceita |

As ADRs 0013 a 0015 vêm da reavaliação diante da [nova demanda do cliente](../nova-demanda-cliente.md), feita em
sala em 2026-12-08. O resultado para cada ADR, inclusive as mantidas, está em
[reavaliacao-nova-demanda.md](reavaliacao-nova-demanda.md).

Regras da disciplina: ADRs são criadas, editadas e têm o status alterado somente em sala, nas sessões
supervisionadas, com commit durante a sessão.
