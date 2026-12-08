#!/usr/bin/env node
/**
 * Teste ponta a ponta da sessão interativa de captura (REQ08, REQ11; ADR-0003) pelo gateway.
 * Pré-requisito: docker compose up -d   |   Uso: node scripts/e2e-sessao.mjs [url]
 */
import { randomInt } from 'node:crypto';
import WebSocket from 'ws';
import { writeFileSync } from 'node:fs';

const GW = process.env.GW ?? 'http://localhost:8080';
const MAILPIT = process.env.MAILPIT ?? 'http://localhost:8025';
const URL_ALVO = process.argv[2] ?? 'https://example.com/';
let falhas = 0;

const verificar = (nome, ok, detalhe = '') => {
  console.log(`  ${ok ? 'ok   ' : 'FALHA'} ${nome}${detalhe ? ` (${detalhe})` : ''}`);
  if (!ok) falhas++;
};
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

function gerarCpf() {
  const d = Array.from({ length: 9 }, () => randomInt(10));
  for (const p of [10, 11]) {
    const s = d.reduce((acc, v, i) => acc + v * (p - i), 0);
    const r = (s * 10) % 11;
    d.push(r === 10 ? 0 : r);
  }
  return d.join('');
}

async function api(metodo, caminho, { token, corpo } = {}) {
  const r = await fetch(GW + caminho, {
    method: metodo,
    headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
    body: corpo && JSON.stringify(corpo),
  });
  return { status: r.status, corpo: await r.json().catch(() => ({})) };
}

async function criarUsuarioLogado() {
  const email = `sessao.${Date.now()}.${randomInt(1e6)}@exemplo.com`;
  await api('POST', '/api/auth/cadastro', {
    corpo: { perfil: 'COMUM', nome: 'Teste Sessão', email, senha: 'segredo123', cpf: gerarCpf() },
  });
  for (let i = 0; i < 30; i++) {
    const busca = await (await fetch(`${MAILPIT}/api/v1/search?query=to:${email}`)).json();
    if (busca.messages?.length) {
      const msg = await (await fetch(`${MAILPIT}/api/v1/message/${busca.messages[0].ID}`)).json();
      const token = decodeURIComponent(msg.Text.match(/token=(\S+)/)[1]);
      await api('POST', '/api/auth/verificar-email', { corpo: { token } });
      break;
    }
    await esperar(300);
  }
  const login = await api('POST', '/api/auth/login', { corpo: { email, senha: 'segredo123' } });
  return login.corpo.tokenAcesso;
}

async function statusRegistro(token, id) {
  return (await api('GET', `/api/registros/${id}`, { token })).corpo.status;
}

async function aguardarStatus(token, id, alvo, ms = 90_000) {
  const fim = Date.now() + ms;
  let s;
  while (Date.now() < fim) {
    s = await statusRegistro(token, id);
    if (s === alvo) return s;
    await esperar(500);
  }
  return s;
}

function abrirWs(registroId, token) {
  return new WebSocket(`${GW.replace('http', 'ws')}/api/sessoes/${registroId}/ws?token=${encodeURIComponent(token)}`);
}

/** Tenta conectar e devolve o status HTTP da recusa (ou 101 se conectou). */
function statusConexao(registroId, token) {
  return new Promise((resolve) => {
    const ws = abrirWs(registroId, token);
    ws.on('open', () => {
      ws.close();
      resolve(101);
    });
    ws.on('unexpected-response', (_req, res) => resolve(res.statusCode));
    ws.on('error', () => resolve(0));
  });
}

console.log(`Sessão interativa de captura — ${URL_ALVO}`);
const token = await criarUsuarioLogado();
verificar('usuário logado', !!token);

const novo = await api('POST', '/api/registros', { token, corpo: { titulo: 'Teste de sessão', url: URL_ALVO, tipo: 'TELA' } });
verificar('registro iniciado', novo.status === 202, String(novo.status));
const id = novo.corpo.id;

const inicioEspera = Date.now();
const s1 = await aguardarStatus(token, id, 'EM_CAPTURA');
verificar('worker abriu o navegador isolado (EM_CAPTURA)', s1 === 'EM_CAPTURA', `${s1}, ${((Date.now() - inicioEspera) / 1000).toFixed(1)}s`);

console.log('Segurança da sessão');
const outro = await criarUsuarioLogado();
verificar('outro usuário não acessa a sessão', (await statusConexao(id, outro)) === 404);
verificar('sem token', (await statusConexao(id, '')) === 401);
verificar('token adulterado', (await statusConexao(id, token + 'x')) === 401);

console.log('Streaming e comandos');
const ws = abrirWs(id, token);
const recebidas = [];
let quadros = 0;
ws.on('message', (bruto) => {
  const m = JSON.parse(String(bruto));
  if (m.tipo === 'quadro') quadros++;
  else recebidas.push(m);
});
const aguardarMsg = async (tipo, ms = 30_000) => {
  const fim = Date.now() + ms;
  while (Date.now() < fim) {
    const i = recebidas.findIndex((m) => m.tipo === tipo);
    if (i >= 0) return recebidas.splice(i, 1)[0];
    await esperar(100);
  }
  return undefined;
};
const enviar = (m) => ws.send(JSON.stringify(m));

await new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
const pronta = await aguardarMsg('pronta');
verificar('sessão pronta', !!pronta, pronta && `${pronta.largura}x${pronta.altura}`);
await esperar(2500);
verificar('quadros da tela recebidos (screencast)', quadros > 0, `${quadros} quadros`);

enviar({ tipo: 'mouse', acao: 'move', x: 300, y: 300 });
enviar({ tipo: 'rolar', x: 300, y: 300, deltaX: 0, deltaY: 400 });
enviar({ tipo: 'tecla', acao: 'down', tecla: 'End' });
enviar({ tipo: 'tecla', acao: 'up', tecla: 'End' });
await esperar(500);

enviar({ tipo: 'concluir' });
const erroSemCaptura = await aguardarMsg('erro', 5000);
verificar('não conclui sem captura', !!erroSemCaptura, erroSemCaptura?.mensagem);

console.log('REQ11 — captura de tela');
enviar({ tipo: 'capturar' });
const c1 = await aguardarMsg('captura');
verificar('captura 1', c1?.numero === 1, c1 && `${c1.url}, ${c1.tamanhoBytes} bytes`);
enviar({ tipo: 'capturar' });
const c2 = await aguardarMsg('captura');
verificar('captura 2', c2?.numero === 2);

enviar({ tipo: 'concluir' });
const fim = await aguardarMsg('encerrada');
verificar('sessão concluída', fim?.resultado === 'concluida', fim?.mensagem);

verificar('rota da sessão removida', (await statusConexao(id, token)) === 404);

console.log('ADR-0004 — selagem');
const t0 = Date.now();
const s2 = await aguardarStatus(token, id, 'CONCLUIDO', 60_000);
verificar('registro Concluído após a selagem', s2 === 'CONCLUIDO', `${s2}, ${((Date.now() - t0) / 1000).toFixed(1)}s`);
const saldo = (await api('GET', '/api/creditos/saldo', { token })).corpo;
verificar('crédito consumido', saldo.disponivel === 4 && saldo.reservado === 0, `${saldo.disponivel}/${saldo.reservado}`);
const ev = await api('GET', `/api/evidencias/${id}`, { token });
verificar('evidência disponível', ev.status === 200);
const v = ev.corpo.verificacao ?? {};
verificar('hashes dos arquivos conferem', v.arquivosIntegros === true);
verificar('hash do manifesto confere', v.manifestoIntegro === true);
verificar('assinatura do manifesto (KMS) válida', v.assinaturaValida === true);
verificar('carimbo do tempo confere com o manifesto', v.carimboConfere === true, ev.corpo.carimbo && `${ev.corpo.carimbo.autoridade} ${ev.corpo.carimbo.horario}`);
verificar('outro usuário não vê a evidência', (await api('GET', `/api/evidencias/${id}`, { token: outro })).status === 404);
const lista = (await api('GET', '/api/registros?status=concluido', { token })).corpo;
verificar('listagem mostra o registro concluído com 2 imagens', lista.itens?.[0]?.quantidadeImagens === 2);

console.log('REQ14 — relatório');
const pdf = await fetch(`${GW}/api/evidencias/${id}/relatorio.pdf`, { headers: { authorization: `Bearer ${token}` } });
const bytesPdf = Buffer.from(await pdf.arrayBuffer());
verificar('relatório em PDF', pdf.status === 200 && pdf.headers.get('content-type') === 'application/pdf' && bytesPdf.subarray(0, 5).toString() === '%PDF-', `${pdf.status}, ${bytesPdf.length} bytes`);
if (process.env.SALVAR_RELATORIO) writeFileSync(process.env.SALVAR_RELATORIO, bytesPdf);
const pdfOutro = await fetch(`${GW}/api/evidencias/${id}/relatorio.pdf`, { headers: { authorization: `Bearer ${outro}` } });
verificar('outro usuário não gera o relatório', pdfOutro.status === 404);

console.log('REQ15 — pacote .zip');
const zip = await fetch(`${GW}/api/evidencias/${id}/pacote.zip`, { headers: { authorization: `Bearer ${token}` } });
const bytes = Buffer.from(await zip.arrayBuffer());
verificar('download do .zip', zip.status === 200 && zip.headers.get('content-type') === 'application/zip', `${zip.status}, ${bytes.length} bytes`);
verificar('arquivo é um zip', bytes.subarray(0, 2).toString() === 'PK');
const nomes = ['manifesto.json', 'manifesto.sig', 'manifesto.tsr', 'chave-publica.pem', 'VERIFICACAO.txt', ...(ev.corpo.arquivos ?? []).map((a) => a.nome)];
verificar('zip contém arquivos, manifesto, assinatura, carimbo e instruções', nomes.every((n) => bytes.includes(Buffer.from(n))), `${nomes.length} itens`);
const zipOutro = await fetch(`${GW}/api/evidencias/${id}/pacote.zip`, { headers: { authorization: `Bearer ${outro}` } });
verificar('outro usuário não baixa o .zip', zipOutro.status === 404);
verificar('zip sem token', (await fetch(`${GW}/api/evidencias/${id}/pacote.zip`)).status === 401);

console.log('REQ11-B — e-mail de conclusão');
let emailConclusao;
for (let i = 0; i < 40 && !emailConclusao; i++) {
  const busca = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`subject:"Captura de tela concluída" ${id}`)}`)).json();
  emailConclusao = busca.messages?.[0];
  if (!emailConclusao) await esperar(500);
}
verificar('e-mail "Captura de tela concluída" recebido', !!emailConclusao, emailConclusao?.Subject);
if (emailConclusao) {
  const msg = await (await fetch(`${MAILPIT}/api/v1/message/${emailConclusao.ID}`)).json();
  verificar('e-mail traz o hash do manifesto e o link dos detalhes', msg.Text.includes(ev.corpo.hashManifesto) && msg.Text.includes(`/registros/${id}/detalhes`));
}

console.log('REQ09 — vídeo de navegação');
function conectarSessao(registroId) {
  const socket = abrirWs(registroId, token);
  const msgs = [];
  socket.on('message', (b) => {
    const m = JSON.parse(String(b));
    if (m.tipo !== 'quadro') msgs.push(m);
  });
  const aguardar = async (tipo, ms = 60_000) => {
    const limite = Date.now() + ms;
    while (Date.now() < limite) {
      const i = msgs.findIndex((m) => m.tipo === tipo);
      if (i >= 0) return msgs.splice(i, 1)[0];
      await esperar(100);
    }
    return undefined;
  };
  const aberto = new Promise((r, j) => { socket.on('open', r); socket.on('error', j); });
  return { socket, aguardar, aberto, enviar: (m) => socket.send(JSON.stringify(m)) };
}
const novoVideo = await api('POST', '/api/registros', { token, corpo: { titulo: 'Vídeo de navegação de teste', url: URL_ALVO, tipo: 'VIDEO' } });
verificar('registro de vídeo iniciado', novoVideo.status === 202, String(novoVideo.status));
const idVideo = novoVideo.corpo.id;
const saldoReserva = (await api('GET', '/api/creditos/saldo', { token })).corpo;
verificar('2 créditos reservados para o vídeo', saldoReserva.disponivel === 2 && saldoReserva.reservado === 2, `${saldoReserva.disponivel}/${saldoReserva.reservado}`);
verificar('sessão de vídeo aberta', (await aguardarStatus(token, idVideo, 'EM_CAPTURA')) === 'EM_CAPTURA');

const v1 = conectarSessao(idVideo);
await v1.aberto;
const prontaVideo = await v1.aguardar('pronta');
verificar('sessão informa que está gravando', prontaVideo?.tipoRegistro === 'VIDEO' && !!prontaVideo?.gravandoDesde);
await esperar(1500);
v1.enviar({ tipo: 'rolar', x: 300, y: 300, deltaX: 0, deltaY: 300 });
await esperar(1500);
v1.socket.close();
await esperar(2000); // a gravação continua sem ninguém conectado
const v2 = conectarSessao(idVideo);
await v2.aberto;
await v2.aguardar('pronta');
v2.enviar({ tipo: 'capturar' });
verificar('captura de tela durante a gravação', !!(await v2.aguardar('captura')));
v2.enviar({ tipo: 'concluir' });
const fimVideo = await v2.aguardar('encerrada');
verificar('gravação concluída', fimVideo?.resultado === 'concluida', fimVideo?.mensagem);

const sv = await aguardarStatus(token, idVideo, 'CONCLUIDO', 90_000);
verificar('vídeo selado (Concluído)', sv === 'CONCLUIDO', sv);
const evVideo = (await api('GET', `/api/evidencias/${idVideo}`, { token })).corpo;
const arqVideo = evVideo.arquivos?.find((a) => a.tipo === 'VIDEO');
verificar('evidência tem 1 vídeo MP4 e 1 imagem', evVideo.quantidadeVideos === 1 && evVideo.quantidadeImagens === 1 && arqVideo?.nome === 'arquivos/video-001.mp4', arqVideo && `${arqVideo.tamanhoBytes} bytes`);
verificar('vídeo íntegro na verificação', evVideo.verificacao?.valida === true && arqVideo?.integro === true);
const zipVideo = Buffer.from(await (await fetch(`${GW}/api/evidencias/${idVideo}/pacote.zip`, { headers: { authorization: `Bearer ${token}` } })).arrayBuffer());
verificar('vídeo incluído no .zip', zipVideo.includes(Buffer.from('arquivos/video-001.mp4')));
const saldoFinal = (await api('GET', '/api/creditos/saldo', { token })).corpo;
verificar('2 créditos consumidos', saldoFinal.disponivel === 2 && saldoFinal.reservado === 0, `${saldoFinal.disponivel}/${saldoFinal.reservado}`);

console.log('REQ10 — e-mail de gravação concluída');
let emailVideo;
for (let i = 0; i < 40 && !emailVideo; i++) {
  const busca = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`subject:"Gravação de conteúdo concluída" ${idVideo}`)}`)).json();
  emailVideo = busca.messages?.[0];
  if (!emailVideo) await esperar(500);
}
verificar('e-mail "Gravação de conteúdo concluída" recebido', !!emailVideo, emailVideo?.Subject);
if (emailVideo) {
  const msg = await (await fetch(`${MAILPIT}/api/v1/message/${emailVideo.ID}`)).json();
  verificar('e-mail informa o vídeo gravado', msg.Text.includes('1 vídeo gravado'));
}

console.log(falhas ? `\n${falhas} cenário(s) falharam.` : '\nTodos os cenários passaram.');
console.log(`registroId=${id}`);
process.exit(falhas ? 1 : 0);
