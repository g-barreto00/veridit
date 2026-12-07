import type { RegistroConcluido, TipoRegistro } from '@veridit/contratos';
import type { Contato, Email, ModeloEmail } from '../portas';
import { escapar, primeiroNome } from './escapar';

/** O que muda no texto entre captura de tela (REQ11-B) e gravação de vídeo (REQ10). */
const POR_TIPO: Record<TipoRegistro, { assunto: string; acao: string; conteudo: (i: number, v: number) => string }> = {
  TELA: {
    assunto: 'Captura de tela concluída',
    acao: 'A captura de tela',
    conteudo: (i) => `${i} ${i === 1 ? 'imagem capturada' : 'imagens capturadas'}`,
  },
  VIDEO: {
    assunto: 'Gravação de conteúdo concluída',
    acao: 'A gravação de vídeo',
    conteudo: (i, v) =>
      `${v} ${v === 1 ? 'vídeo gravado' : 'vídeos gravados'}` + (i ? ` e ${i} ${i === 1 ? 'imagem' : 'imagens'}` : ''),
  },
};

/** E-mail de conclusão do registro (REQ10 e REQ11-B). */
export class ModeloRegistroConcluido implements ModeloEmail<RegistroConcluido, Contato> {
  constructor(
    private readonly urlWeb: string,
    private readonly fuso = 'America/Sao_Paulo',
  ) {}

  montar(evento: RegistroConcluido, contato: Contato): Email {
    const d = evento.dados;
    const t = POR_TIPO[d.tipo] ?? POR_TIPO.TELA;
    const link = `${this.urlWeb}/registros/${encodeURIComponent(d.registroId)}/detalhes`;
    const quando = new Date(d.concluidoEm).toLocaleString('pt-BR', { timeZone: this.fuso });
    const conteudo = t.conteudo(d.quantidadeImagens, d.quantidadeVideos);
    const nome = primeiroNome(contato.nome);

    return {
      para: contato.email,
      assunto: `${t.assunto}: ${d.titulo}`,
      texto: `Olá, ${nome}!

${t.acao} "${d.titulo}" foi concluída e a evidência foi selada em ${quando}.

Site: ${d.url}
Conteúdo: ${conteudo}
Hash SHA-256 do manifesto: ${d.hashManifesto}
Protocolo: ${d.registroId}

Veja os detalhes, o relatório e o pacote .zip em:
${link}`,
      html: `<p>Olá, ${escapar(nome)}!</p>
<p>${t.acao} <strong>${escapar(d.titulo)}</strong> foi concluída e a evidência foi selada em ${escapar(quando)}.</p>
<table cellpadding="4">
  <tr><td>Site</td><td>${escapar(d.url)}</td></tr>
  <tr><td>Conteúdo</td><td>${escapar(conteudo)}</td></tr>
  <tr><td>Hash SHA-256 do manifesto</td><td><code>${escapar(d.hashManifesto)}</code></td></tr>
  <tr><td>Protocolo</td><td><code>${escapar(d.registroId)}</code></td></tr>
</table>
<p><a href="${escapar(link)}">Ver detalhes, relatório e pacote .zip</a></p>`,
    };
  }
}
