import { randomUUID } from 'node:crypto';
import type { Manifesto } from '../dominio/manifesto';
import type {
  ArmazenamentoEvidencias,
  DadosRelatorio,
  DiretorioUsuarios,
  GeradorRelatorio,
  Relogio,
  RepositorioEvidencias,
} from '../dominio/portas';

/** O que o relatório precisa da verificação (VerificarEvidencia satisfaz esta interface). */
export interface VerificadorEvidencia {
  executar(usuarioId: string, registroId: string): Promise<{ verificacao: { valida: boolean } } | undefined>;
}

export class UsuarioNaoEncontrado extends Error {}

export interface RelatorioGerado {
  nomeArquivo: string;
  tipoConteudo: string;
  conteudo: Buffer;
}

/**
 * REQ14 — Gerar relatório do registro realizado.
 *
 * Reúne os campos do Apêndice A: título, id do relatório, usuário, CPF, id do registro,
 * início, fim, duração e, para cada imagem, o site, a URL navegada, o nome e o tamanho do
 * arquivo. Inclui também o selo (hash, assinatura, carimbo) e o resultado da verificação feita
 * na hora da emissão, lida do armazenamento imutável.
 */
export class GerarRelatorio {
  constructor(
    private readonly evidencias: RepositorioEvidencias,
    private readonly armazenamento: ArmazenamentoEvidencias,
    private readonly usuarios: DiretorioUsuarios,
    private readonly verificador: VerificadorEvidencia,
    private readonly gerador: GeradorRelatorio,
    private readonly relogio: Relogio,
  ) {}

  async executar(usuarioId: string, registroId: string): Promise<RelatorioGerado | undefined> {
    const e = await this.evidencias.buscar(registroId);
    if (!e || e.usuarioId !== usuarioId) return undefined;

    const [usuario, verificacao, manifesto] = await Promise.all([
      this.usuarios.identificacao(usuarioId),
      this.verificador.executar(usuarioId, registroId),
      this.ler(e.prefixoWorm + 'manifesto.json', e.versoesWorm).then((b) => JSON.parse(b.toString('utf8')) as Manifesto),
    ]);
    if (!usuario) throw new UsuarioNaoEncontrado(`Usuário ${usuarioId} não encontrado`);

    // Na ordem do manifesto, a i-ésima imagem corresponde ao i-ésimo item de metadados técnicos.
    const imagensManifesto = manifesto.arquivos.filter((a) => a.tipo === 'IMAGEM');
    const imagens = [];
    for (const [i, a] of imagensManifesto.entries()) {
      const meta = manifesto.metadadosTecnicos?.[i];
      imagens.push({
        nomeArquivo: a.nome,
        tamanhoBytes: a.tamanhoBytes,
        sha256: a.sha256,
        capturadoEm: new Date(a.capturadoEm),
        url: a.url,
        urlFinal: meta?.urlFinal,
        ipDestino: meta?.ipDestino,
        horarioNtp: meta?.horarioNtp,
        conteudo: await this.ler(e.prefixoWorm + a.nome, e.versoesWorm),
      });
    }

    const dados: DadosRelatorio = {
      relatorioId: randomUUID(),
      emitidoEm: this.relogio.agora(),
      registroId: e.registroId,
      titulo: e.titulo || '(sem título)',
      usuario,
      urlNavegada: e.urlInicial,
      inicio: new Date(e.inicioCaptura),
      fim: new Date(e.fimCaptura),
      duracaoSegundos: Math.max(0, Math.round((new Date(e.fimCaptura).getTime() - new Date(e.inicioCaptura).getTime()) / 1000)),
      imagens,
      outrosArquivos: manifesto.arquivos
        .filter((a) => a.tipo !== 'IMAGEM')
        .map((a) => ({ nomeArquivo: a.nome, tipo: a.tipo, tamanhoBytes: a.tamanhoBytes, sha256: a.sha256 })),
      selo: {
        hashManifesto: e.hashManifesto,
        algoritmoAssinatura: e.algoritmoAssinatura,
        chaveAssinatura: e.chaveAssinatura,
        carimboAutoridade: e.carimboTsa,
        carimboHorario: new Date(e.carimboHorario),
        seladaEm: new Date(e.seladaEm),
        verificacaoValida: verificacao?.verificacao.valida ?? false,
      },
    };

    return {
      nomeArquivo: `relatorio-${e.registroId}.${this.gerador.extensao}`,
      tipoConteudo: this.gerador.tipoConteudo,
      conteudo: await this.gerador.gerar(dados),
    };
  }

  private ler(chave: string, versoes: Record<string, string>) {
    return this.armazenamento.lerImutavel(chave, versoes[chave]);
  }
}
