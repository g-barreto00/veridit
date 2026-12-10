import { describe, expect, it } from 'vitest';
import { PassThrough } from 'node:stream';
import { inflateRawSync } from 'node:zlib';
import { GerarPacoteZip } from '../src/aplicacao/gerar-pacote-zip';
import { EvidenciaIndisponivel } from '../src/dominio/erros';
import type { ArmazenamentoEvidencias, EvidenciaSelada, RepositorioEvidencias } from '../src/dominio/portas';
import { EmpacotadorArchiver } from '../src/infra/empacotador-archiver';

/** Lê um .zip pelo diretório central (o suficiente para conferir nomes e conteúdos no teste). */
function lerZip(zip: Buffer): Record<string, Buffer> {
  const fim = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const total = zip.readUInt16LE(fim + 10);
  let p = zip.readUInt32LE(fim + 16);
  const arquivos: Record<string, Buffer> = {};
  for (let i = 0; i < total; i++) {
    const metodo = zip.readUInt16LE(p + 10);
    const comprimido = zip.readUInt32LE(p + 20);
    const nomeLen = zip.readUInt16LE(p + 28);
    const extraLen = zip.readUInt16LE(p + 30);
    const comentarioLen = zip.readUInt16LE(p + 32);
    const local = zip.readUInt32LE(p + 42);
    const nome = zip.subarray(p + 46, p + 46 + nomeLen).toString('utf8');
    const inicio = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const dados = zip.subarray(inicio, inicio + comprimido);
    arquivos[nome] = metodo === 8 ? inflateRawSync(dados) : Buffer.from(dados);
    p += 46 + nomeLen + extraLen + comentarioLen;
  }
  return arquivos;
}

const REGISTRO = '3f6c1a7e-0000-4000-8000-000000000001';
const objetos: Record<string, Buffer> = {
  [`${REGISTRO}/arquivos/captura-001.png`]: Buffer.from('png-1'),
  [`${REGISTRO}/arquivos/captura-001.json`]: Buffer.from('{"url":"https://exemplo.com"}'),
  [`${REGISTRO}/manifesto.json`]: Buffer.from('{"arquivos":[]}'),
  [`${REGISTRO}/manifesto.sig`]: Buffer.from([1, 2, 3]),
  [`${REGISTRO}/manifesto.tsr`]: Buffer.from([4, 5, 6]),
  [`${REGISTRO}/chave-publica.pem`]: Buffer.from('-----BEGIN PUBLIC KEY-----'),
  [`${REGISTRO}/VERIFICACAO.txt`]: Buffer.from('como verificar'),
};

function montar() {
  const lidos: string[] = [];
  const evidencia = {
    registroId: REGISTRO,
    usuarioId: 'dono',
    prefixoWorm: `${REGISTRO}/`,
    versoesWorm: Object.fromEntries(Object.keys(objetos).map((k) => [k, `v-${k}`])),
  } as unknown as EvidenciaSelada;
  const repositorio = { buscar: async (id: string) => (id === REGISTRO ? evidencia : undefined) } as RepositorioEvidencias;
  const armazenamento = {
    lerImutavel: async (chave: string, versao: string) => {
      expect(versao).toBe(`v-${chave}`); // sempre a versão selada
      lidos.push(chave);
      return objetos[chave];
    },
  } as ArmazenamentoEvidencias;
  return { caso: new GerarPacoteZip(repositorio, armazenamento, new EmpacotadorArchiver()), lidos };
}

async function gerar(caso: GerarPacoteZip, usuario: string) {
  const pacote = await caso.executar(usuario, REGISTRO);
  if (!pacote) return undefined;
  const destino = new PassThrough();
  const partes: Buffer[] = [];
  destino.on('data', (c) => partes.push(c));
  await pacote.escrever(destino);
  return { nome: pacote.nomeArquivo, zip: Buffer.concat(partes) };
}

describe('REQ15 — pacote .zip do registro', () => {
  it('contém todos os objetos selados, lidos pela versão do Object Lock, numa pasta do registro', async () => {
    const { caso, lidos } = montar();
    const r = await gerar(caso, 'dono');

    expect(r!.nome).toBe(`veridit-${REGISTRO}.zip`);
    const arquivos = lerZip(r!.zip);
    const pasta = `veridit-${REGISTRO}/`;
    expect(Object.keys(arquivos).sort()).toEqual(
      ['VERIFICACAO.txt', 'arquivos/captura-001.json', 'arquivos/captura-001.png', 'chave-publica.pem', 'manifesto.json', 'manifesto.sig', 'manifesto.tsr'].map(
        (n) => pasta + n,
      ),
    );
    expect(arquivos[`${pasta}arquivos/captura-001.png`].toString()).toBe('png-1');
    expect(arquivos[`${pasta}manifesto.sig`]).toEqual(Buffer.from([1, 2, 3]));
    // O manifesto é lido duas vezes: na conferência antes do envio e dentro do pacote.
    expect(new Set(lidos).size).toBe(Object.keys(objetos).length);
  });

  it('não entrega a evidência de outro usuário', async () => {
    const { caso, lidos } = montar();
    expect(await gerar(caso, 'intruso')).toBeUndefined();
    expect(lidos).toHaveLength(0);
  });

  it('propaga falha de leitura do armazenamento (o download não termina como válido)', async () => {
    const { caso } = montar();
    const pacote = await caso.executar('dono', REGISTRO);
    const quebrado = new GerarPacoteZip(
      { buscar: async () => ({ registroId: REGISTRO, usuarioId: 'dono', prefixoWorm: `${REGISTRO}/`, versoesWorm: { [`${REGISTRO}/a`]: '1', [`${REGISTRO}/manifesto.json`]: '1' } }) } as unknown as RepositorioEvidencias,
      {
        lerImutavel: async (chave: string) =>
          chave.endsWith('manifesto.json') ? Buffer.from('{}') : Promise.reject(new Error('S3 indisponível')),
      } as unknown as ArmazenamentoEvidencias,
      new EmpacotadorArchiver(),
    );
    expect(pacote).toBeDefined();
    const p = await quebrado.executar('dono', REGISTRO);
    const destino = new PassThrough();
    destino.resume();
    await expect(p!.escrever(destino)).rejects.toThrow('S3 indisponível');
  });

  it('recusa antes de enviar qualquer byte quando os arquivos sumiram do armazenamento', async () => {
    const vazio = new GerarPacoteZip(
      { buscar: async () => ({ registroId: REGISTRO, usuarioId: 'dono', prefixoWorm: `${REGISTRO}/`, versoesWorm: {} }) } as unknown as RepositorioEvidencias,
      { lerImutavel: async (chave: string) => Promise.reject(new EvidenciaIndisponivel(chave)) } as unknown as ArmazenamentoEvidencias,
      new EmpacotadorArchiver(),
    );
    await expect(vazio.executar('dono', REGISTRO)).rejects.toBeInstanceOf(EvidenciaIndisponivel);
  });
});
