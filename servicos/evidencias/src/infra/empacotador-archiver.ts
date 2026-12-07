import { once } from 'node:events';
import type { Writable } from 'node:stream';
import archiver from 'archiver';
import type { EmpacotadorZip, EntradaPacote } from '../dominio/portas';

/**
 * .zip em streaming com o archiver: um arquivo é lido e comprimido por vez, então a memória
 * não cresce com o tamanho do registro (vídeos incluídos).
 */
export class EmpacotadorArchiver implements EmpacotadorZip {
  async empacotar(entradas: EntradaPacote[], destino: Writable): Promise<void> {
    const zip = archiver('zip', { zlib: { level: 6 } });
    const concluido = new Promise<void>((ok, falha) => {
      zip.on('error', falha);
      destino.on('error', falha);
      destino.on('finish', () => ok());
      destino.on('close', () => ok());
    });
    zip.pipe(destino);
    try {
      for (const e of entradas) {
        const conteudo = await e.ler();
        const processada = once(zip, 'entry');
        zip.append(conteudo, { name: e.nome });
        await processada;
      }
      await zip.finalize();
    } catch (erro) {
      zip.abort();
      throw erro;
    }
    await concluido;
  }
}
