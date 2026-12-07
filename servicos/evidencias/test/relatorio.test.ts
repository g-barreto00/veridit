import { describe, expect, it } from 'vitest';
import { GerarRelatorio, UsuarioNaoEncontrado } from '../src/aplicacao/gerar-relatorio';
import type { ArmazenamentoEvidencias, DadosRelatorio, EvidenciaSelada, RepositorioEvidencias } from '../src/dominio/portas';
import { GeradorRelatorioPdf } from '../src/infra/relatorio-pdfkit';

// PNG 1x1 válido, para o pdfkit desenhar a pré-visualização.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
const REG = '3f6c1a7e-0000-4000-8000-000000000001';
const P = `${REG}/`;

const manifesto = {
  arquivos: [
    { nome: 'arquivos/captura-001.png', tipo: 'IMAGEM', tamanhoBytes: 1234, sha256: 'aa'.repeat(32), capturadoEm: '2026-12-07T13:00:05Z', url: 'https://exemplo.com/post' },
    { nome: 'arquivos/captura-002.png', tipo: 'IMAGEM', tamanhoBytes: 2048, sha256: 'bb'.repeat(32), capturadoEm: '2026-12-07T13:00:40Z', url: 'https://exemplo.com/comentarios' },
    { nome: 'arquivos/metadados.json', tipo: 'METADADOS', tamanhoBytes: 900, sha256: 'cc'.repeat(32), capturadoEm: '2026-12-07T13:01:00Z', url: 'https://exemplo.com/post' },
  ],
  metadadosTecnicos: [
    { urlFinal: 'https://www.exemplo.com/post', ipDestino: '93.184.216.34', horarioNtp: '2026-12-07T13:00:05Z' },
    { urlFinal: 'https://www.exemplo.com/comentarios', ipDestino: '93.184.216.34' },
  ],
};
const objetos: Record<string, Buffer> = {
  [`${P}manifesto.json`]: Buffer.from(JSON.stringify(manifesto)),
  [`${P}arquivos/captura-001.png`]: PNG,
  [`${P}arquivos/captura-002.png`]: PNG,
};

const evidencia = {
  registroId: REG,
  usuarioId: 'dono',
  titulo: 'Post ofensivo',
  urlInicial: 'https://exemplo.com/post',
  inicioCaptura: new Date('2026-12-07T13:00:00Z'),
  fimCaptura: new Date('2026-12-07T13:02:30Z'),
  hashManifesto: 'dd'.repeat(32),
  chaveAssinatura: 'alias/veridit-selagem',
  algoritmoAssinatura: 'ECDSA_SHA_256',
  carimboTsa: 'timestamp.digicert.com',
  carimboHorario: new Date('2026-12-07T13:02:32Z'),
  seladaEm: new Date('2026-12-07T13:02:33Z'),
  prefixoWorm: P,
  versoesWorm: Object.fromEntries(Object.keys(objetos).map((k) => [k, 'v1'])),
} as unknown as EvidenciaSelada;

function montar(opcoes: { usuarioExiste?: boolean; valida?: boolean } = {}) {
  const gerados: DadosRelatorio[] = [];
  const caso = new GerarRelatorio(
    { buscar: async (id: string) => (id === REG ? evidencia : undefined) } as RepositorioEvidencias,
    { lerImutavel: async (chave: string) => objetos[chave] } as ArmazenamentoEvidencias,
    {
      identificacao: async () =>
        opcoes.usuarioExiste === false
          ? undefined
          : { nome: 'Maria da Silva', cpf: '529.982.247-25', email: 'maria@exemplo.com', perfil: 'ADVOGADO', numeroOab: 'BA 12345' },
    },
    { executar: async () => ({ verificacao: { valida: opcoes.valida ?? true } }) },
    { extensao: 'pdf', tipoConteudo: 'application/pdf', gerar: async (d) => (gerados.push(d), Buffer.from('%PDF-falso')) },
    { agora: () => new Date('2026-12-07T14:00:00Z') },
  );
  return { caso, gerados };
}

describe('REQ14 — relatório do registro', () => {
  it('reúne os campos do Apêndice A', async () => {
    const { caso, gerados } = montar();
    const r = await caso.executar('dono', REG);
    expect(r!.nomeArquivo).toBe(`relatorio-${REG}.pdf`);
    const d = gerados[0];
    expect(d.titulo).toBe('Post ofensivo');
    expect(d.relatorioId).toMatch(/^[0-9a-f-]{36}$/);
    expect(d.registroId).toBe(REG);
    expect(d.usuario).toMatchObject({ nome: 'Maria da Silva', cpf: '529.982.247-25' });
    expect(d.inicio.toISOString()).toBe('2026-12-07T13:00:00.000Z');
    expect(d.fim.toISOString()).toBe('2026-12-07T13:02:30.000Z');
    expect(d.duracaoSegundos).toBe(150);
    expect(d.urlNavegada).toBe('https://exemplo.com/post');
  });

  it('lista cada imagem com site, URL navegada, nome e tamanho do arquivo, na ordem do manifesto', async () => {
    const { caso, gerados } = montar();
    await caso.executar('dono', REG);
    const [i1, i2] = gerados[0].imagens;
    expect(gerados[0].imagens).toHaveLength(2);
    expect(i1).toMatchObject({ nomeArquivo: 'arquivos/captura-001.png', tamanhoBytes: 1234, url: 'https://exemplo.com/post', urlFinal: 'https://www.exemplo.com/post', ipDestino: '93.184.216.34' });
    expect(i2).toMatchObject({ nomeArquivo: 'arquivos/captura-002.png', url: 'https://exemplo.com/comentarios' });
    expect(i1.conteudo).toEqual(PNG);
    expect(gerados[0].outrosArquivos).toEqual([expect.objectContaining({ nomeArquivo: 'arquivos/metadados.json', tipo: 'METADADOS' })]);
  });

  it('traz o selo e o resultado da verificação na emissão', async () => {
    const { caso, gerados } = montar({ valida: false });
    await caso.executar('dono', REG);
    expect(gerados[0].selo).toMatchObject({ hashManifesto: 'dd'.repeat(32), carimboAutoridade: 'timestamp.digicert.com', verificacaoValida: false });
  });

  it('não gera relatório de registro de outro usuário', async () => {
    const { caso, gerados } = montar();
    expect(await caso.executar('intruso', REG)).toBeUndefined();
    expect(gerados).toHaveLength(0);
  });

  it('falha se o Identidade não conhece o usuário', async () => {
    const { caso } = montar({ usuarioExiste: false });
    await expect(caso.executar('dono', REG)).rejects.toBeInstanceOf(UsuarioNaoEncontrado);
  });

  it('o gerador produz um PDF válido com as imagens', async () => {
    const { caso, gerados } = montar();
    await caso.executar('dono', REG);
    const pdf = await new GeradorRelatorioPdf().gerar(gerados[0]);
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.subarray(-6).toString()).toContain('%%EOF');
    const paginas = pdf.toString('latin1').match(/\/Type \/Page\b/g)?.length ?? 0;
    expect(paginas).toBeGreaterThanOrEqual(1);
    expect(paginas).toBeLessThanOrEqual(3);
  });
});
