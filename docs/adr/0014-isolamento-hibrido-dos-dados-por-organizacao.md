# ADR-0014: Isolar os dados por organização em modelo híbrido: banco compartilhado com RLS e banco dedicado para instituições públicas

- **Status:** Aceita. Revisa parcialmente a ADR-0010 (persistência)
- **Data:** 2026-12-08
- **Decisores:** Daniel Santana, Davi Guimarães, Gabriel Barreto e Leone de Castro (equipe implementadora)
- **De acordo da equipe autora da arquitetura:** <!-- pendente: colher nesta sessão -->
- **Características arquiteturais relacionadas:** Segurança (ADR-0001), Custo, Escalabilidade
- **Requisitos e restrições relacionados:** [nova demanda do cliente](../nova-demanda-cliente.md), exigência 3
  (dados de cada organização isolados; instituições públicas fora do banco das demais; custo por cliente
  próximo do atual para individuais e pequenos escritórios); exigência 4 (mesmo software em todas as instalações)

## Contexto

A ADR-0010 define uma instância PostgreSQL com um esquema e um usuário de banco por serviço, e buckets S3
compartilhados. O isolamento hoje é **entre serviços**, não entre clientes: todas as organizações ficam nas
mesmas tabelas, separadas só pelo filtro da aplicação.

A exigência 3 traz duas forças opostas:

- instituições públicas exigem que os dados delas **não fiquem no mesmo banco** de outras organizações;
- para individuais e pequenos escritórios, o **custo por cliente** deve continuar próximo do atual.

Um único modelo não atende às duas: banco por cliente é caro para os pequenos, e banco compartilhado não serve
às instituições.

## Decisão

Vamos adotar um modelo **híbrido de inquilinos** (*pool* e *silo*), escolhido por organização:

- **Pool (padrão: individuais e pequenos escritórios).** Continuam na instância compartilhada da ADR-0010,
  com o mesmo esquema por serviço. Toda tabela com dado de cliente ganha `organizacao_id`, e o PostgreSQL
  aplica **Row-Level Security (RLS)**: cada transação define `app.organizacao_id`, e a política só deixa ver e
  alterar linhas dessa organização. O filtro deixa de depender só do código.
- **Silo (instituições públicas e quem contratar).** A organização tem um **banco PostgreSQL dedicado**, com
  os mesmos esquemas e migrações, e **buckets dedicados** (temporário, evidências com Object Lock e
  relatórios), com chave de criptografia própria.
- **Catálogo de inquilinos.** O serviço de Identidade guarda, por organização, o modelo (`POOL` ou `SILO`) e a
  referência à conexão e aos buckets. As credenciais ficam no cofre de segredos, nunca no catálogo.
- **Roteamento.** Cada serviço obtém a conexão por uma porta `ResolvedorInquilino` a partir do `org` do token
  ou do `organizacaoId` do evento (ADR-0013). O código de domínio é o mesmo nos dois modelos. Migrações rodam
  em todos os bancos a cada versão.
- **Mudança de modelo.** Uma organização pode passar de pool para silo por um procedimento de migração de
  dados (cópia, verificação, troca da referência no catálogo). As evidências já seladas são copiadas com as
  versões e a custódia intactas.
- **Inalterado na ADR-0010:** esquema e usuário de banco por serviço, sem *joins* entre esquemas, CPF
  cifrado em nível de campo, Object Lock no bucket de evidências.

## Alternativas consideradas

| Alternativa | Prós | Contras |
|---|---|---|
| **Híbrido: pool com RLS e silo dedicado** | Atende às duas forças da exigência 3; o mesmo código serve aos dois modelos | Mais de um banco para operar; roteamento e migrações em vários bancos |
| Banco dedicado para toda organização | Isolamento máximo e uniforme | Custo por cliente muito acima do atual para individuais e pequenos; milhares de bancos para operar |
| Esquema por organização no mesmo banco | Isolamento lógico forte | Não atende às instituições públicas (mesmo banco); multiplica esquemas (já há um por serviço) |
| Só a coluna `organizacao_id` filtrada pela aplicação | Mais simples | Um esquecimento de filtro vaza dados; não atende às instituições públicas |

## Justificativa

O modelo híbrido é o único que atende às duas metades da exigência 3. O pool mantém o custo atual, porque é a
mesma instância, e o RLS move a garantia de isolamento do código para o banco, alinhado à segurança como
primeira prioridade (ADR-0001). O silo dá à instituição pública um banco e buckets próprios, sem criar uma
segunda versão do software. A escolha é feita por organização, no catálogo.

Isolar o acesso pela porta `ResolvedorInquilino` aplica a mesma inversão de dependência que os serviços já
usam. A mesma porta atende à instalação própria (ADR-0015), em que há um único silo.

## Consequências

**Positivas**

- O isolamento no pool deixa de depender de cada consulta lembrar o filtro.
- Instituições públicas ganham banco, buckets e chave próprios.
- O mesmo binário serve ao pool, ao silo e à instalação própria.

**Negativas / trade-offs**

- Mais bancos para monitorar, fazer backup e migrar. As migrações precisam ser compatíveis com versões
  anteriores, porque os bancos são atualizados um a um.
- Consultas de operação sobre todas as organizações (métricas, invariantes da carteira) passam a iterar pelos
  bancos.
- Custo extra do silo, repassado no contrato da instituição.

**Riscos**

- Esquecer de definir `app.organizacao_id` numa conexão. Mitigação: o pool de conexões define o valor na
  abertura de cada transação, e a política nega tudo quando ele falta.
- Migração que falha em um silo. Mitigação: migração por banco, com registro de versão, e implantação que só
  avança quando todos os bancos estão na versão.

## Conformidade

- Teste de isolamento no pool: com `app.organizacao_id` da organização A, um `SELECT` direto sem filtro não
  retorna linhas de B; sem o valor definido, não retorna nada.
- Teste de silo: uma organização silo não tem nenhuma linha no banco compartilhado (consulta por
  `organizacao_id` em todas as tabelas).
- Função de aptidão no CI: toda tabela nova com dado de cliente tem `organizacao_id` e política RLS (verificado
  no catálogo do PostgreSQL).

## Notas

- ADRs relacionadas: 0010 (revisada parcialmente), 0001, 0013 (organizações), 0015 (instalação própria).
  Resultado da reavaliação em [reavaliacao-nova-demanda.md](reavaliacao-nova-demanda.md).
- A ADR-0010 permanece sem alteração no repositório da equipe autora; a revisão fica registrada nesta ADR.
- Elaborada em sala, na sessão supervisionada de 2026-12-08, com apoio de ferramenta de IA (Claude Code). A
  equipe escolheu a alternativa (híbrido) e assume a decisão. Registro da interação: <!-- local do registro da interação com IA -->.
