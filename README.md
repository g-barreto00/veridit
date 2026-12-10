# Veridit — Trabalho III (Engenharia de Software I, UFBA)

Implementação de **13 dos 16 requisitos (81%)** do Veridit, plataforma que registra conteúdo da web
(capturas de tela e vídeos de navegação feitos num navegador isolado no servidor) como evidência selada
com hash, assinatura digital e carimbo do tempo. A plataforma entrega a evidência em pacote .zip
verificável e em relatório PDF.

**Requisitos implementados:**
- REQ01 a REQ04: cadastro, recuperação de senha, login e logout;
- REQ08 a REQ15:
  - registro por captura de tela e por vídeo;
  - e-mails de conclusão;
  - lista e detalhes dos registros;
  - relatório em PDF e pacote .zip.

Ficaram de fora os pagamentos (REQ05–REQ07). Detalhes e critério em
[docs/requisitos-entrega-final.md](docs/requisitos-entrega-final.md).

A implementação segue a arquitetura definida por outra equipe no Trabalho II:
[cauaalmeida01/projeto2](https://github.com/cauaalmeida01/projeto2) (documento arquitetural e ADRs 0001–0010).

| Documento | Conteúdo |
|---|---|
| [docs/requisitos-entrega-final.md](docs/requisitos-entrega-final.md) | **Lista dos requisitos implementados** (13/16), como cada um funciona e onde está testado |
| [docs/requisitos-sprint1.md](docs/requisitos-sprint1.md) | Detalhamento dos 6 requisitos da Sprint 1 |
| [docs/arquitetura-implementada.md](docs/arquitetura-implementada.md) | Como cada ADR foi implementada, desvios e decisões de implementação |
| [docs/adr/](docs/adr/README.md) | ADR-0011 (carimbo do tempo pelo FreeTSA, substituída) e ADR-0012 (troca pela DigiCert, aceita); reavaliação diante da nova demanda do cliente e ADRs 0013 a 0015 (organizações, isolamento, instalação própria) |
| [docs/solid.md](docs/solid.md) | Onde cada princípio SOLID foi aplicado e por quê |
| [docs/telas-implementadas/](docs/telas-implementadas/) | Capturas das telas, geradas pelo teste em navegador real |

---

## Como rodar

### Pré-requisitos

- **Docker Desktop** (ou Docker Engine + Compose v2) em execução, com ~6 GB de memória disponíveis.
- **Acesso à internet** (imagens Docker, sites capturados, servidor NTP e autoridade de carimbo do tempo).
- Opcional, só para rodar os testes fora do Docker: **Node.js 20+** e **Python 3**.

### Subir o sistema

```bash
git clone https://github.com/g-barreto00/veridit.git
cd veridit
docker compose up -d --build        # primeira vez: alguns minutos (baixa e constrói as imagens)
./scripts/criar-conta-demo.sh       # cria a conta demo@veridit.dev / Veridit2026, já confirmada
./scripts/adicionar-creditos.sh 50  # opcional: +50 créditos de teste (lançamento AJUSTE) na conta demo
```

Abra **http://localhost:5173** no **Chrome** e entre com `demo@veridit.dev` / `Veridit2026`.

> Use `localhost` (não o IP da máquina). O cookie de sessão é `Secure`, e o navegador só o aceita
> em HTTP puro quando o endereço é `localhost`; fora disso, recarregar a página desloga.

| Endereço | O quê |
|---|---|
| http://localhost:5173 | Aplicação web |
| http://localhost:8025 | Mailpit: caixa de e-mail de teste (confirmação de cadastro, redefinição de senha, conclusão de registro) |
| http://localhost:15672 | Painel do RabbitMQ (usuário `veridit`, senha `veridit_dev`) |
| http://localhost:8080/api | API Gateway |

### Roteiro de demonstração

1. **Criar conta** (REQ01):
   - escolha Advogado ou Usuário comum, informe um CPF válido e aceite os termos;
   - o e-mail de confirmação chega no **Mailpit** (http://localhost:8025); clique no link.
2. **Entrar** (REQ03). A conta nova tem 5 créditos de boas-vindas.
   - **Esqueci minha senha** (REQ02): o link de redefinição chega no Mailpit e vale 1 hora. Trocar a
     senha encerra as outras sessões.
3. **Novo registro** (REQ08): informe um site e um título e escolha o tipo:
   - **Captura de tela**: 1 crédito;
   - **Vídeo de navegação**: 2 créditos, até 10 min.
4. **Sessão**: o site abre num Chromium isolado no servidor e aparece ao vivo na tela.
   - Navegue, role, clique, e use **Capturar tela** quantas vezes quiser (REQ11).
   - O painel mostra IP, DNS, certificado TLS e horário NTP de cada captura.
   - No vídeo, o indicador **Gravando** mostra o tempo, e **Concluir gravação** encerra (REQ09).
5. **Selagem** (ADR-0004): em poucos segundos o registro fica *Concluído*, com hash, assinatura e
   carimbo do tempo conferidos, e os créditos são consumidos. O aviso de conclusão chega no Mailpit
   (REQ10 / REQ11-B).
6. **Meus registros** (REQ12): busca, filtros e status. Clique num registro concluído para abrir os
   **detalhes** (REQ13), que mostram:
   - os dados do registro;
   - os arquivos com SHA-256;
   - a verificação feita na hora.
   
   Nos detalhes há os botões:
   - **Gerar relatório (PDF)** (REQ14);
   - **Baixar pacote .zip** (REQ15). O `VERIFICACAO.txt` dentro dele explica como conferir tudo só com
     `openssl`.
7. **Sair** (REQ04).

### Desligar

```bash
docker compose down        # para tudo e mantém os dados do banco
docker compose down -v     # para tudo e apaga os dados (recomeça do zero)
```

O S3 é emulado pelo LocalStack gratuito, que **não guarda arquivos entre reinícios**: as imagens e
evidências seladas antes de um `down` deixam de existir (os registros continuam no banco).

---

## Testes

Com o sistema no ar (`docker compose up -d`):

```bash
npm install                          # uma vez
npm test --workspaces --if-present   # testes de unidade e integração (PostgreSQL e RabbitMQ reais)

./scripts/e2e.sh                     # API: cadastro, e-mail, login, recuperação de senha, segurança
                                     #      do gateway, créditos, registros, renovação e logout
node scripts/e2e-sessao.mjs          # sessão via WebSocket: captura de tela e vídeo, selagem,
                                     #      verificação, e-mails, detalhes, relatório PDF e .zip
./scripts/teste-isolamento.sh        # ADR-0003: o navegador de captura não alcança a rede interna
./scripts/e2e-web.sh                 # interface em navegador real (Playwright), salva as telas
```

Destaques:

- **ADR-0008 (conformidade):** 20 reservas simultâneas com saldo para 1 resultam em exatamente 1 sucesso.
- **ADR-0004:** o pacote selado é verificável **fora da plataforma** só com `openssl`
  (instruções no `VERIFICACAO.txt` gravado junto de cada evidência); alterar 1 byte é detectado.
- **ADR-0003:** o contêiner do navegador não alcança PostgreSQL, RabbitMQ, Redis nem os serviços,
  nem pelo IP, nem pelo proxy de saída (`localhost`, `127.0.0.1.nip.io`, `169.254.169.254`, `[::1]`…).
- **ADR-0002:** a imagem do worker de captura não contém driver nem credenciais de banco.
- **REQ09:** a gravação continua mesmo se o navegador do usuário desconectar; o vídeo selado é um MP4
  H.264 com a duração real da sessão.

> Os testes da API respeitam o limite de tentativas por IP do gateway. Rodar as suítes várias vezes
> seguidas pode gerar `429`. Para zerar os contadores de desenvolvimento:
> `docker compose exec -T redis sh -c "redis-cli --scan --pattern 'limite:*' | xargs -r redis-cli del"`.

---

## Arquitetura (resumo)

Estilo **baseado em serviços** com mensageria assíncrona (ADR-0002):

```
 Navegador ──► web (nginx) ──► gateway ──┬─► identidade ─────────────┐
   (React)        :5173      JWT/JWKS,   ├─► creditos (carteira)     │  PostgreSQL
                             revogação,  ├─► registros (saga) ───────┤  (um esquema por serviço)
                             WebSocket   ├─► evidencias (selagem) ───┘
                                         │
                      RabbitMQ ◄─────────┴── outbox ── eventos ── notificacoes ──► Mailpit
                          │
                          ▼
              captura × 2 (workers) ──► navegador efêmero por sessão ──► proxy-saida ──► internet
                          │                (rede-captura, sem rota interna)
                          ▼
              LocalStack: S3 (temporário e WORM com Object Lock) + KMS (assinatura)
```

| Pasta | Componente (documento arquitetural) |
|---|---|
| `web/` | C01 Aplicação Web |
| `servicos/gateway/` | C02 API Gateway |
| `servicos/identidade/` | C03 Cadastro, C04 Autenticação e Sessão |
| `servicos/creditos/` | C09 Carteira de Créditos (C06/C07/C08, pagamentos, não implementados) |
| `servicos/registros/` | C10 Gestão de Registros, C11 Orquestrador de Captura |
| `servicos/captura/` | C12 Motor de Captura (tela e vídeo com ffmpeg) |
| `servicos/evidencias/` | C13 Selagem, C14 Repositório de Evidências, relatório PDF e pacote .zip |
| `servicos/notificacoes/` | C17 Notificações (verificação de e-mail, redefinição de senha, conclusão de registro) |
| `compartilhado/contratos/` | Eventos versionados e topologia das filas |
| `compartilhado/mensageria/` | Outbox, consumidor idempotente, retentativas e DLQ (ADR-0007) |
| `compartilhado/plataforma/` | Configuração, migrações e criptografia de campo (ADR-0010) |
| `infra/` | Banco, LocalStack, imagem do navegador e proxy de saída |

**Tecnologias:** Node.js 22, TypeScript, NestJS, React + Vite, PostgreSQL 16, RabbitMQ, Redis,
Playwright/Chromium, ffmpeg, pdfkit, archiver, LocalStack (S3 e KMS), carimbo do tempo RFC 3161
(DigiCert; ver ADR-0012), Docker Compose. Pela premissa P5 do
documento arquitetural, as tecnologias citadas lá são exemplos substituíveis por equivalentes.

---

## Uso de ferramentas de IA

A equipe está na condição **com ferramentas de IA** no Trabalho III. O código foi desenvolvido com
apoio do Claude Code; as decisões foram avaliadas e assumidas pela equipe. A ADR-0011 foi criada em
sala. A ADR-0012 foi redigida fora de sala, como **Proposta**, porque a indisponibilidade do FreeTSA
impedia a selagem, e foi aceita em sala em 2026-12-08, com o de acordo da equipe autora.

## Equipe

- Daniel Santana
- Davi Guimarães
- Gabriel Barreto
- Leone de Castro
