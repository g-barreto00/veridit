# Requisitos implementados: entrega final (Trabalho III)

Documento de requisitos de referência: [veridit-req.md](https://github.com/cauaalmeida01/projeto2/blob/main/docs/requisitos/veridit-req.md)
(versão 01.00, REQ01–REQ15). O documento tem **16 requisitos funcionais**: o número REQ11 aparece duas
vezes, como "Concluir captura de tela" e como "Confirmar captura de tela por e-mail". Aqui o segundo se
chama REQ11-B.

## Resumo: 13 de 16 requisitos (81%)

| # | Requisito | Prioridade | Entrega | Situação |
|---|---|---|---|---|
| REQ01 | Cadastrar usuário | Alta | Sprint 1 | **Implementado** |
| REQ02 | Recuperar senha | Alta | Final | **Implementado** |
| REQ03 | Logar no sistema | Alta | Sprint 1 | **Implementado** |
| REQ04 | Sair do sistema | Alta | Sprint 1 | **Implementado** |
| REQ05 | Comprar créditos | Alta | — | Não implementado |
| REQ06 | Efetuar pagamento | Alta | — | Não implementado |
| REQ07 | Confirmar pagamento por e-mail | Média | — | Não implementado |
| REQ08 | Iniciar registro de conteúdo | Alta | Sprint 1 (tela); final (vídeo) | **Implementado** |
| REQ09 | Concluir gravação de conteúdo | Alta | Final | **Implementado** |
| REQ10 | Confirmar gravação de conteúdo por e-mail | Média | Final | **Implementado** |
| REQ11 | Concluir captura de tela | Alta | Sprint 1 | **Implementado** |
| REQ11-B | Confirmar captura de tela por e-mail | Média | Final | **Implementado** |
| REQ12 | Listar registros realizados | Alta | Sprint 1 | **Implementado** |
| REQ13 | Visualizar detalhes do registro | Alta | Final | **Implementado** |
| REQ14 | Gerar relatório do registro | Alta | Final | **Implementado** |
| REQ15 | Gerar arquivo .zip | Alta | Final | **Implementado** |

**Por que os pagamentos ficaram de fora (REQ05–REQ07).** O critério da escolha foi completar o fluxo que
dá valor ao produto: registrar, selar, consultar e entregar a evidência. Todos os requisitos desse fluxo
estão implementados. Os pagamentos dependem de uma integração externa (Mercado Pago, ADR-0006) com conta
de vendedor, credenciais e webhooks públicos, e não exercitam nenhuma característica prioritária que o
resto do sistema já não exercite. A carteira (ADR-0008) já trata o lançamento `CREDITO_COMPRA`, e o
evento `PagamentoConfirmado` está nos contratos. Enquanto a compra não existe, cada conta nova recebe
5 créditos de boas-vindas, lançados como `AJUSTE`.

O detalhamento da Sprint 1 (REQ01, 03, 04, 08, 11 e 12) continua em
[requisitos-sprint1.md](requisitos-sprint1.md). Abaixo estão os requisitos da entrega final.

---

## REQ02: Recuperar senha

- **Telas:** 03 "Recuperar senha" (link "Esqueci minha senha" na tela de login) e 04 "Redefinir senha".
- **Pedido do link:**
  - a resposta é sempre a mesma (`202`), exista a conta ou não, para não revelar quais e-mails estão
    cadastrados;
  - o link vale **1 hora** e é de uso único;
  - pedir um link novo invalida os anteriores;
  - o token é guardado só como hash (como o de verificação de e-mail, ADR-0005).
- **Redefinição:**
  - aplica a mesma política de senha do cadastro;
  - o hash é Argon2id;
  - zera o bloqueio por tentativas;
  - **encerra todas as sessões abertas** (revoga os refresh tokens);
  - também confirma o e-mail, pois quem recebeu o link prova que é dono dele.
- **Proteção:** limite por IP no gateway (5 pedidos/min e 10 redefinições/min).
- **E-mail:** o evento `RedefinicaoSenhaSolicitada` é consumido pelo serviço de Notificações.
- **Código:**
  - [`recuperar-senha.ts`](../servicos/identidade/src/aplicacao/recuperar-senha.ts);
  - [`redefinicao-senha.ts`](../servicos/notificacoes/src/modelos/redefinicao-senha.ts) (modelo do e-mail);
  - [`recuperar-senha.tsx`](../web/src/paginas/recuperar-senha.tsx).
- **Testes:**
  - unidade: [`recuperar-senha.test.ts`](../servicos/identidade/test/recuperar-senha.test.ts);
  - `e2e.sh`:
    - mesma resposta para conta existente e inexistente;
    - o e-mail chega;
    - senha fraca é recusada;
    - o link não serve duas vezes;
    - a sessão anterior é encerrada;
    - a senha antiga deixa de valer;
  - `e2e-web.mjs`: fluxo completo pela interface.

## REQ08 (complemento) e REQ09: Iniciar e concluir gravação de conteúdo (vídeo)

- **Tela 10 (novo registro):** passa a oferecer "Vídeo de navegação", que custa **2 créditos** e grava até
  **10 minutos**. A tela segue a regra "1 crédito a cada 5 min". A reserva de créditos segue a ADR-0008:
  reservada no início, consumida após a selagem e estornada em caso de falha.
- **Tela 11 (sessão):** é a mesma sessão interativa da captura de tela (ADR-0003), com:
  - indicador "Gravando mm:ss";
  - botão "Concluir gravação";
  - capturas de tela também permitidas durante o vídeo.
- **Gravação:**
  - o worker de captura usa os quadros do screencast que já alimentam a tela ao vivo;
  - repete o último quadro numa taxa fixa (10 qps), para o vídeo ter o tempo real da navegação;
  - codifica com **ffmpeg** em MP4 H.264;
  - não abre uma segunda captura do navegador.
- **Robustez:**
  - se o navegador do usuário desconectar, a gravação continua;
  - ao atingir o limite de 10 min, o registro é **concluído e selado** em vez de perdido.
- **Selagem:** o vídeo é selado junto com as imagens e os metadados (ADR-0004), com hash no manifesto,
  assinatura, carimbo do tempo e WORM, e aparece no zip e no relatório.
- **Código:**
  - [`gravador-ffmpeg.ts`](../servicos/captura/src/infra/gravador-ffmpeg.ts);
  - [`sessao-captura.ts`](../servicos/captura/src/aplicacao/sessao-captura.ts);
  - [`iniciar-registro.ts`](../servicos/registros/src/aplicacao/iniciar-registro.ts) (tipos e limites);
  - [`sessao-captura.tsx`](../web/src/paginas/sessao-captura.tsx).
- **Testes:**
  - unidade: [`gravador-ffmpeg.test.ts`](../servicos/captura/test/gravador-ffmpeg.test.ts), que roda onde há
    ffmpeg;
  - `e2e-sessao.mjs`:
    - reserva de 2 créditos;
    - desconexão durante a gravação;
    - captura durante o vídeo;
    - 1 vídeo e 1 imagem selados;
    - vídeo no zip;
    - consumo de 2 créditos;
    - e-mail de conclusão;
  - `e2e-web.mjs`: fluxo pela interface.

## REQ10 e REQ11-B: Confirmar gravação / captura de tela por e-mail

- **Disparo:** quando o registro fica *Concluído*, o Registros publica `RegistroConcluido` com:
  - título e URL;
  - tipo;
  - quantidade de imagens e de vídeos;
  - hash do manifesto.
- **Envio:** o serviço de Notificações busca o nome e o e-mail do usuário no Identidade
  (`GET /interno/usuarios/:id/contato`, rota interna que o gateway não expõe) e envia o e-mail.
- **Conteúdo do e-mail:** o mesmo modelo para os dois tipos, com textos próprios. Ele traz:
  - título, site e data;
  - o que foi capturado ("2 imagens", "1 vídeo gravado e 1 imagem");
  - o hash SHA-256 do manifesto;
  - o link para os detalhes (tela 13).
- **Garantias (ADR-0007):**
  - o consumidor é idempotente, então um evento repetido não gera e-mail duplicado;
  - uma falha temporária do Identidade gera retentativa;
  - um usuário inexistente é registrado em log e descartado.
- **Código:**
  - [`registro-concluido.ts`](../servicos/notificacoes/src/modelos/registro-concluido.ts);
  - [`notificar-registro-concluido.ts`](../servicos/notificacoes/src/aplicacao/notificar-registro-concluido.ts).
- **Testes:**
  - unidade: [`registro-concluido.test.ts`](../servicos/notificacoes/test/registro-concluido.test.ts);
  - `e2e-sessao.mjs`: o e-mail chega no Mailpit, para tela e para vídeo.

## REQ13: Visualizar detalhes do registro

*Campos do Apêndice A: título, data/hora de início e fim, endereço, status, arquivos.*

- **Tela 13** (`/registros/:id/detalhes`), aberta pela lista quando o registro está concluído. Mostra:
  - os dados do registro: protocolo, status, título, usuário responsável, início, fim, duração, tipo e
    tipos de dados registrados;
  - a lista de arquivos selados com tamanho e SHA-256;
  - os dados da selagem: quando foi selada, autoridade e horário do carimbo, hash do manifesto.
- **Verificação ao abrir:** a tela confere a evidência na hora, a partir do armazenamento imutável, e
  mostra o resultado de cada item: hashes dos arquivos, hash do manifesto, assinatura e carimbo.
- **Ações:** botões para baixar o pacote .zip (REQ15) e gerar o relatório PDF (REQ14).
- **Acesso:** cada usuário só vê os próprios registros.
- **Código:**
  - [`detalhes-registro.tsx`](../web/src/paginas/detalhes-registro.tsx);
  - [`verificar-evidencia.ts`](../servicos/evidencias/src/aplicacao/verificar-evidencia.ts).
- **Testes:** `e2e-web.mjs` (telas 13 de captura e de vídeo).

## REQ14: Gerar relatório do registro

*Relatório com os dados do registro e da evidência, no formato de laudo.*

- **Formato:** PDF A4 gerado sob demanda (`GET /api/evidencias/:id/relatorio.pdf`), com:
  - dados do solicitante (nome, e-mail, CPF completo, OAB quando houver);
  - dados do registro (título, URL, tipo, datas);
  - lista de arquivos com SHA-256;
  - metadados técnicos de cada captura (URL final, IP, DNS, TLS, horário NTP), com miniatura;
  - dados da selagem e o resultado da verificação feita no momento da geração;
  - instruções de verificação independente.
- **Fontes:** o relatório lê o manifesto e as imagens do armazenamento WORM, ou seja, das fontes seladas e
  não de cópias. O CPF completo vem do Identidade pela rota interna `/interno/usuarios/:id/identificacao`.
- **Código:**
  - [`gerar-relatorio.ts`](../servicos/evidencias/src/aplicacao/gerar-relatorio.ts);
  - [`relatorio-pdfkit.ts`](../servicos/evidencias/src/infra/relatorio-pdfkit.ts).
- **Testes:**
  - unidade: [`relatorio.test.ts`](../servicos/evidencias/test/relatorio.test.ts);
  - `e2e-sessao.mjs`: o PDF é gerado e outro usuário recebe 404.

## REQ15: Gerar arquivo .zip

- **Endpoint:** `GET /api/evidencias/:id/pacote.zip`, acionado pelo botão na tela 13.
- **Conteúdo:** todos os objetos selados do registro, lidos do WORM na **versão gravada na selagem**, dentro
  da pasta `veridit-<id>/`:
  - os arquivos capturados;
  - `manifesto.json`, `manifesto.sig`, `manifesto.tsr`, `chave-publica.pem` e `VERIFICACAO.txt`.
- **Geração:** o zip é montado em fluxo (streaming), sem guardar o pacote inteiro na memória.
- **Verificação sem a plataforma:** o pacote é verificável só com `sha256sum` e `openssl`, seguindo o
  `VERIFICACAO.txt`.
- **Código:**
  - [`gerar-pacote-zip.ts`](../servicos/evidencias/src/aplicacao/gerar-pacote-zip.ts);
  - [`empacotador-archiver.ts`](../servicos/evidencias/src/infra/empacotador-archiver.ts).
- **Testes:**
  - unidade: [`pacote-zip.test.ts`](../servicos/evidencias/test/pacote-zip.test.ts);
  - `e2e-sessao.mjs`:
    - o zip baixado contém os arquivos, o manifesto, a assinatura, o carimbo e as instruções;
    - o zip do registro em vídeo contém o MP4;
    - outro usuário recebe 404 e uma requisição sem token recebe 401.

---

## Premissas e regras de consumo

| Premissa | Valor | Onde muda |
|---|---|---|
| Créditos de boas-vindas | 5 por conta nova (`AJUSTE`), até existir a compra | `CREDITOS_BOAS_VINDAS` |
| Captura de tela | 1 crédito, sessão de até 30 min | `politica_consumo` (Créditos), `DURACAO_MAXIMA_POR_TIPO_S` (Registros) |
| Vídeo de navegação | 2 créditos, até 10 min ("1 crédito a cada 5 min") | Mesmos pontos |
| Registros simultâneos | Até 2 por usuário (ADR-0009) | `MAX_SESSOES_SIMULTANEAS` em `IniciarRegistro` |
| Autoridade de carimbo do tempo | DigiCert (ADR-0012, proposta), antes FreeTSA (ADR-0011) | `URL_CARIMBO_TEMPO` |
