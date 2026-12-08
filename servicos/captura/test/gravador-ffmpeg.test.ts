import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { GravadorFfmpeg } from '../src/infra/gravador-ffmpeg';

const FFMPEG = process.env.FFMPEG ?? 'ffmpeg';
const temFfmpeg = spawnSync(FFMPEG, ['-version']).status === 0;

/** Gera um JPEG de teste com o próprio ffmpeg (cor sólida). */
function jpeg(cor: string): Buffer {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', `color=c=${cor}:s=320x180`, '-frames:v', '1', '-f', 'mjpeg', '-']);
  return r.stdout;
}

const esperar = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

// Roda onde houver ffmpeg (no contêiner de captura sempre há); localmente é pulado sem ele.
describe.skipIf(!temFfmpeg)('REQ09 — gravação de vídeo com ffmpeg', () => {
  it('grava um MP4 com a duração real da sessão, repetindo o último quadro', async () => {
    const gravacao = new GravadorFfmpeg(FFMPEG, 10).iniciar(320, 180);
    gravacao.quadro(jpeg('red'));
    await esperar(600);
    gravacao.quadro(jpeg('blue')); // a tela só manda quadro quando muda
    await esperar(900);
    const { conteudo, duracaoSegundos } = await gravacao.finalizar();

    expect(conteudo.subarray(4, 8).toString()).toBe('ftyp'); // contêiner MP4
    expect(duracaoSegundos).toBeGreaterThan(1);
    expect(duracaoSegundos).toBeLessThan(2.5);
    const sonda = spawnSync(FFMPEG, ['-hide_banner', '-i', 'pipe:0', '-f', 'null', '-'], { input: conteudo });
    expect(String(sonda.stderr)).toContain('h264');
  });

  it('sessão curtíssima ainda gera um vídeo válido', async () => {
    const gravacao = new GravadorFfmpeg(FFMPEG, 10).iniciar(320, 180);
    gravacao.quadro(jpeg('green'));
    const { conteudo } = await gravacao.finalizar();
    expect(conteudo.subarray(4, 8).toString()).toBe('ftyp');
  });

  it('abortar descarta a gravação sem deixar processo pendurado', async () => {
    const gravacao = new GravadorFfmpeg(FFMPEG, 10).iniciar(320, 180);
    gravacao.quadro(jpeg('red'));
    await esperar(300);
    gravacao.abortar();
    await esperar(200);
  });

  it('sem nenhum quadro, finalizar falha (não há o que selar)', async () => {
    const gravacao = new GravadorFfmpeg(FFMPEG, 10).iniciar(320, 180);
    await expect(gravacao.finalizar()).rejects.toThrow();
  });
});
