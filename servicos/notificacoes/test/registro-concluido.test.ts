import { describe, expect, it } from 'vitest';
import type { RegistroConcluido, TipoRegistro } from '@veridit/contratos';
import { NotificarRegistroConcluido } from '../src/aplicacao/notificar-registro-concluido';
import { ModeloRegistroConcluido } from '../src/modelos/registro-concluido';
import type { Contato, Email } from '../src/portas';

function evento(tipo: TipoRegistro, extra: Partial<RegistroConcluido['dados']> = {}): RegistroConcluido {
  return {
    id: 'ev-1',
    tipo: 'RegistroConcluido',
    versao: 1,
    ocorridoEm: '2026-12-07T15:00:00.000Z',
    correlationId: 'reg-1',
    origem: 'registros',
    dados: {
      registroId: '3f6c1a7e-0000-4000-8000-000000000001',
      usuarioId: 'u-1',
      tipo,
      titulo: 'Post <difamatório>',
      url: 'https://exemplo.com/post',
      quantidadeImagens: 3,
      quantidadeVideos: 0,
      hashManifesto: 'ab'.repeat(32),
      concluidoEm: '2026-12-07T15:00:00.000Z',
      ...extra,
    },
  } as RegistroConcluido;
}

function montar(contatos: Record<string, Contato>) {
  const enviados: Email[] = [];
  const avisos: string[] = [];
  const caso = new NotificarRegistroConcluido(
    { contato: async (id) => contatos[id] },
    new ModeloRegistroConcluido('https://app.veridit'),
    { enviar: async (e) => void enviados.push(e) },
    { info: () => undefined, warn: (m) => void avisos.push(m) },
  );
  return { caso, enviados, avisos };
}

const maria = { nome: 'Maria da Silva', email: 'maria@exemplo.com' };

describe('REQ11-B / REQ10 — e-mail de conclusão do registro', () => {
  it('envia ao e-mail do dono o aviso da captura de tela, com link para os detalhes', async () => {
    const { caso, enviados } = montar({ 'u-1': maria });
    expect(await caso.executar(evento('TELA'))).toBe(true);

    expect(enviados).toHaveLength(1);
    const e = enviados[0];
    expect(e.para).toBe('maria@exemplo.com');
    expect(e.assunto).toBe('Captura de tela concluída: Post <difamatório>');
    expect(e.texto).toContain('Olá, Maria!');
    expect(e.texto).toContain('3 imagens capturadas');
    expect(e.texto).toContain('https://app.veridit/registros/3f6c1a7e-0000-4000-8000-000000000001/detalhes');
    expect(e.texto).toContain('ab'.repeat(32));
  });

  it('escapa o título no HTML', async () => {
    const { caso, enviados } = montar({ 'u-1': maria });
    await caso.executar(evento('TELA'));
    expect(enviados[0].html).toContain('Post &lt;difamatório&gt;');
    expect(enviados[0].html).not.toContain('<difamatório>');
  });

  it('usa o texto de gravação de vídeo para registros do tipo VIDEO', async () => {
    const { caso, enviados } = montar({ 'u-1': maria });
    await caso.executar(evento('VIDEO', { quantidadeVideos: 1, quantidadeImagens: 0 }));
    expect(enviados[0].assunto).toBe('Gravação de conteúdo concluída: Post <difamatório>');
    expect(enviados[0].texto).toContain('1 vídeo gravado');
  });

  it('não envia nem falha quando o usuário não existe (repetir não adiantaria)', async () => {
    const { caso, enviados, avisos } = montar({});
    expect(await caso.executar(evento('TELA'))).toBe(false);
    expect(enviados).toHaveLength(0);
    expect(avisos).toHaveLength(1);
  });

  it('propaga a falha do Identidade para o consumidor tentar de novo (ADR-0007)', async () => {
    const caso = new NotificarRegistroConcluido(
      { contato: async () => Promise.reject(new Error('Identidade respondeu 503')) },
      new ModeloRegistroConcluido('https://app.veridit'),
      { enviar: async () => undefined },
      { info: () => undefined, warn: () => undefined },
    );
    await expect(caso.executar(evento('TELA'))).rejects.toThrow('503');
  });
});
