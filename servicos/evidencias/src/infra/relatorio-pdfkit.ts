import PDFDocument from 'pdfkit';
import type { DadosRelatorio, GeradorRelatorio } from '../dominio/portas';

const COR = { marinho: '#1e3a5f', texto: '#0f172a', suave: '#64748b', borda: '#e2e8f0', verde: '#15803d', vermelho: '#b91c1c' };
const MARGEM = 50;

const tamanho = (b: number) =>
  b < 1024 ? `${b} B` : b < 1024 ** 2 ? `${(b / 1024).toFixed(1)} KB` : `${(b / 1024 ** 2).toFixed(1)} MB`;

const duracao = (s: number) => {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return [h && `${h} h`, (h || m) && `${m} min`, `${s % 60} s`].filter(Boolean).join(' ');
};

/**
 * Relatório em PDF com o pdfkit (REQ14). Só desenha: todos os dados vêm prontos do caso de uso.
 * Datas no fuso de Brasília; as fontes padrão do PDF cobrem os acentos do português.
 */
export class GeradorRelatorioPdf implements GeradorRelatorio {
  readonly extensao = 'pdf';
  readonly tipoConteudo = 'application/pdf';

  constructor(private readonly fuso = 'America/Sao_Paulo') {}

  gerar(d: DadosRelatorio): Promise<Buffer> {
    const data = (x: Date | string) =>
      new Date(x).toLocaleString('pt-BR', { timeZone: this.fuso, dateStyle: 'short', timeStyle: 'medium' });

    const doc = new PDFDocument({
      size: 'A4',
      margin: MARGEM,
      bufferPages: true,
      info: { Title: `Relatório do registro: ${d.titulo}`, Author: 'Veridit', Subject: `Registro ${d.registroId}` },
    });
    const partes: Buffer[] = [];
    doc.on('data', (p: Buffer) => partes.push(p));
    const pronto = new Promise<Buffer>((ok, falha) => {
      doc.on('end', () => ok(Buffer.concat(partes)));
      doc.on('error', falha);
    });
    const largura = doc.page.width - 2 * MARGEM;

    const secao = (titulo: string) => {
      if (doc.y > doc.page.height - 160) doc.addPage();
      doc.moveDown(0.8).font('Helvetica-Bold').fontSize(12).fillColor(COR.marinho).text(titulo);
      const y = doc.y + 2;
      doc.moveTo(MARGEM, y).lineTo(MARGEM + largura, y).strokeColor(COR.borda).lineWidth(1).stroke();
      doc.moveDown(0.5);
    };
    const campo = (rotulo: string, valor: string, mono = false) => {
      doc.font('Helvetica-Bold').fontSize(9).fillColor(COR.suave).text(rotulo, { continued: false });
      doc.font(mono ? 'Courier' : 'Helvetica').fontSize(mono ? 9 : 10.5).fillColor(COR.texto).text(valor || '—');
      doc.moveDown(0.35);
    };

    // Cabeçalho
    doc.rect(0, 0, doc.page.width, 80).fill(COR.marinho);
    doc.font('Helvetica-Bold').fontSize(18).fillColor('#ffffff').text('Veridit', MARGEM, 24);
    doc.font('Helvetica').fontSize(10).text('Relatório do registro de conteúdo', MARGEM, 48);
    doc.fontSize(9).text(`Emitido em ${data(d.emitidoEm)}`, MARGEM, 48, { width: largura, align: 'right' });
    doc.x = MARGEM;
    doc.y = 100;
    doc.font('Helvetica-Bold').fontSize(16).fillColor(COR.texto).text(d.titulo, { width: largura });

    secao('1. Identificação');
    campo('Id do relatório (gerado pelo sistema)', d.relatorioId, true);
    campo('Id do registro (gerado pelo sistema)', d.registroId, true);
    const perfil = d.usuario.perfil === 'ADVOGADO' ? `Advogado(a)${d.usuario.numeroOab ? `, OAB ${d.usuario.numeroOab}` : ''}` : 'Usuário comum';
    campo('Usuário', `${d.usuario.nome} (${perfil}) · ${d.usuario.email}`);
    campo('CPF', d.usuario.cpf);

    secao('2. Período e conteúdo navegado');
    campo('URL do site navegado', d.urlNavegada);
    campo('Data/hora de início', data(d.inicio));
    campo('Data/hora de fim', data(d.fim));
    campo('Duração', duracao(d.duracaoSegundos));
    campo('Imagens capturadas', String(d.imagens.length));

    secao(`3. Imagens capturadas (${d.imagens.length})`);
    d.imagens.forEach((img, i) => {
      const alturaImagem = 150;
      if (doc.y + alturaImagem + 150 > doc.page.height - MARGEM) doc.addPage();
      doc.font('Helvetica-Bold').fontSize(10.5).fillColor(COR.texto).text(`Imagem ${i + 1}`);
      doc.moveDown(0.3);
      const topo = doc.y;
      try {
        doc.image(img.conteudo, MARGEM, topo, { fit: [largura, alturaImagem], align: 'center' });
        doc.rect(MARGEM, topo, largura, alturaImagem).strokeColor(COR.borda).stroke();
      } catch {
        doc.font('Helvetica').fontSize(9).fillColor(COR.suave).text('(pré-visualização indisponível)', MARGEM, topo + 60, { width: largura, align: 'center' });
      }
      doc.x = MARGEM;
      doc.y = topo + alturaImagem + 8;
      campo('Nome do arquivo gerado pelo sistema', img.nomeArquivo, true);
      campo('Tamanho do arquivo', `${tamanho(img.tamanhoBytes)} (${img.tamanhoBytes} bytes)`);
      campo('Site da imagem', img.url);
      if (img.urlFinal && img.urlFinal !== img.url) campo('URL final (após redirecionamentos)', img.urlFinal);
      campo('Capturada em', `${data(img.capturadoEm)}${img.horarioNtp ? ` · horário NTP: ${data(img.horarioNtp)}` : ''}`);
      if (img.ipDestino) campo('IP do servidor do site', img.ipDestino);
      campo('SHA-256', img.sha256, true);
      doc.moveDown(0.4);
    });

    if (d.outrosArquivos.length) {
      secao('4. Outros arquivos do registro');
      for (const a of d.outrosArquivos) {
        campo(`${a.nomeArquivo} · ${a.tipo === 'METADADOS' ? 'metadados técnicos' : a.tipo.toLowerCase()} · ${tamanho(a.tamanhoBytes)}`, a.sha256, true);
      }
    }

    secao(`${d.outrosArquivos.length ? 5 : 4}. Selo da evidência`);
    campo('SHA-256 do manifesto', d.selo.hashManifesto, true);
    campo('Assinatura digital', `${d.selo.algoritmoAssinatura} · chave ${d.selo.chaveAssinatura}`);
    campo('Carimbo do tempo (RFC 3161)', `${d.selo.carimboAutoridade} · ${data(d.selo.carimboHorario)}`);
    campo('Selada em', data(d.selo.seladaEm));
    doc.font('Helvetica-Bold').fontSize(10.5).fillColor(d.selo.verificacaoValida ? COR.verde : COR.vermelho)
      .text(d.selo.verificacaoValida
        ? 'Verificação na emissão: hashes, assinatura e carimbo conferem com o armazenamento imutável.'
        : 'Verificação na emissão: foram encontradas divergências. Consulte o pacote .zip.');
    doc.moveDown(0.6);
    doc.font('Helvetica').fontSize(9).fillColor(COR.suave).text(
      'Para conferir a evidência sem depender do Veridit, baixe o pacote .zip do registro e siga o arquivo ' +
        'VERIFICACAO.txt: ele explica como recalcular os hashes, validar a assinatura e o carimbo do tempo.',
      { width: largura },
    );

    // Rodapé com numeração
    const paginas = doc.bufferedPageRange();
    for (let i = 0; i < paginas.count; i++) {
      doc.switchToPage(paginas.start + i);
      // Sem isso, escrever abaixo da margem inferior criaria uma página nova.
      doc.page.margins.bottom = 0;
      const y = doc.page.height - 35;
      doc.font('Helvetica').fontSize(8).fillColor(COR.suave)
        .text(`Registro ${d.registroId} · Relatório ${d.relatorioId}`, MARGEM, y, { width: largura, align: 'left', lineBreak: false })
        .text(`Página ${i + 1} de ${paginas.count}`, MARGEM, y, { width: largura, align: 'right', lineBreak: false });
    }
    doc.end();
    return pronto;
  }
}
