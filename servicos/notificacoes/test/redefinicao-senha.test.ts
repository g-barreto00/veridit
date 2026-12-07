import { describe, expect, it } from 'vitest';
import type { RedefinicaoSenhaSolicitada } from '@veridit/contratos';
import { ModeloRedefinicaoSenha } from '../src/modelos/redefinicao-senha';

describe('REQ02 — e-mail de redefinição de senha', () => {
  it('envia ao e-mail da conta o link com o token codificado', () => {
    const email = new ModeloRedefinicaoSenha('https://app.veridit').montar({
      dados: { usuarioId: 'u-1', nome: 'João Pereira', email: 'joao@exemplo.com', tokenRedefinicao: 'a+b/c=', expiraEm: '' },
    } as RedefinicaoSenhaSolicitada);
    expect(email.para).toBe('joao@exemplo.com');
    expect(email.texto).toContain('Olá, João!');
    expect(email.texto).toContain('https://app.veridit/redefinir-senha?token=a%2Bb%2Fc%3D');
    expect(email.html).toContain('href="https://app.veridit/redefinir-senha?token=a%2Bb%2Fc%3D"');
  });
});
