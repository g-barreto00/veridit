import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Gravacao, GravadorVideo } from '../portas';

/**
 * Gravação de vídeo com ffmpeg (REQ09).
 *
 * O Chromium envia um quadro (JPEG) do screencast só quando a tela muda. Para o vídeo ter o
 * tempo real da navegação, um relógio repete o último quadro recebido numa taxa fixa e
 * entrega ao ffmpeg, que codifica em H.264 num MP4 (formato aceito por qualquer player).
 * O screencast é o mesmo que a tela ao vivo usa, então não há uma segunda captura do navegador.
 */
export class GravadorFfmpeg implements GravadorVideo {
  readonly extensao = 'mp4';
  readonly tipoConteudo = 'video/mp4';

  constructor(
    private readonly binario = 'ffmpeg',
    private readonly quadrosPorSegundo = 10,
  ) {}

  iniciar(largura: number, altura: number): Gravacao {
    let pasta: string | undefined;
    let ultimo: Buffer | undefined;
    let quadrosEscritos = 0;
    let encerrada = false;
    const pronta = mkdtemp(join(tmpdir(), 'veridit-video-')).then((p) => (pasta = p));

    const saida = pronta.then((p) => join(p, `video.${this.extensao}`));
    const processo = saida.then((arquivo) => {
      const ff = spawn(this.binario, [
        '-hide_banner', '-loglevel', 'error',
        '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(this.quadrosPorSegundo), '-i', '-',
        // Dimensões pares (exigência do yuv420p) e no máximo o tamanho da sessão.
        '-vf', `scale=${largura}:${altura}:force_original_aspect_ratio=decrease,pad=ceil(iw/2)*2:ceil(ih/2)*2`,
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28', '-pix_fmt', 'yuv420p',
        '-movflags', '+faststart', '-y', arquivo,
      ], { stdio: ['pipe', 'ignore', 'pipe'] });
      let erros = '';
      ff.stderr.on('data', (d) => (erros += String(d)));
      ff.stdin.on('error', () => undefined); // ffmpeg encerrado antes: o erro aparece no 'close'
      const fim = new Promise<void>((ok, falha) => {
        ff.on('error', falha);
        ff.on('close', (codigo) => (codigo === 0 ? ok() : falha(new Error(`ffmpeg saiu com código ${codigo}: ${erros.trim()}`))));
      });
      return { ff, fim };
    });

    const relogio = setInterval(() => {
      if (!ultimo || encerrada) return;
      const quadro = ultimo;
      void processo.then(({ ff }) => {
        if (!ff.stdin.destroyed && ff.stdin.writableLength < 8_000_000) {
          ff.stdin.write(quadro);
          quadrosEscritos++;
        }
      });
    }, 1000 / this.quadrosPorSegundo);

    const limpar = () => {
      clearInterval(relogio);
      void pronta
        .then(async () => {
          if (pasta) await rm(pasta, { recursive: true, force: true });
        })
        .catch(() => undefined);
    };

    return {
      quadro: (jpeg) => {
        ultimo = jpeg;
      },
      finalizar: async () => {
        encerrada = true;
        clearInterval(relogio);
        try {
          const { ff, fim } = await processo;
          if (quadrosEscritos === 0 && ultimo) {
            ff.stdin.write(ultimo); // sessão curtíssima: garante ao menos um quadro
            quadrosEscritos++;
          }
          ff.stdin.end();
          await fim;
          const conteudo = await readFile(await saida);
          return { conteudo, duracaoSegundos: quadrosEscritos / this.quadrosPorSegundo };
        } finally {
          limpar();
        }
      },
      abortar: () => {
        encerrada = true;
        void processo.then(({ ff }) => ff.kill('SIGKILL')).catch(() => undefined);
        limpar();
      },
    };
  }
}
