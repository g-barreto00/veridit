import type { Writable } from 'node:stream';
import type { ArmazenamentoEvidencias, EmpacotadorZip, RepositorioEvidencias } from '../dominio/portas';

export interface PacoteZip {
  nomeArquivo: string;
  /** Escreve o .zip no destino, lendo um arquivo por vez do armazenamento imutável. */
  escrever(destino: Writable): Promise<void>;
}

/**
 * REQ15 — Gerar arquivo .zip do registro realizado.
 *
 * O pacote tem tudo o que foi selado (ADR-0004): os arquivos capturados, o manifesto, a
 * assinatura, o carimbo do tempo, a chave pública e as instruções de verificação. Assim
 * qualquer pessoa confere a evidência sem depender da plataforma. Cada objeto é lido pela
 * versão exata que foi selada (Object Lock).
 */
export class GerarPacoteZip {
  constructor(
    private readonly evidencias: RepositorioEvidencias,
    private readonly armazenamento: ArmazenamentoEvidencias,
    private readonly empacotador: EmpacotadorZip,
  ) {}

  async executar(usuarioId: string, registroId: string): Promise<PacoteZip | undefined> {
    const e = await this.evidencias.buscar(registroId);
    if (!e || e.usuarioId !== usuarioId) return undefined;

    // Confere antes de começar a enviar: depois dos cabeçalhos, uma falha só pode cortar o download.
    const manifesto = e.prefixoWorm + 'manifesto.json';
    await this.armazenamento.lerImutavel(manifesto, e.versoesWorm[manifesto]);

    const pasta = `veridit-${e.registroId}`;
    const entradas = Object.entries(e.versoesWorm)
      .filter(([chave]) => chave.startsWith(e.prefixoWorm))
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([chave, versao]) => ({
        nome: `${pasta}/${chave.slice(e.prefixoWorm.length)}`,
        ler: () => this.armazenamento.lerImutavel(chave, versao),
      }));

    return {
      nomeArquivo: `${pasta}.zip`,
      escrever: (destino) => this.empacotador.empacotar(entradas, destino),
    };
  }
}
