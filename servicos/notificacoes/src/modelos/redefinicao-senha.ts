import type { RedefinicaoSenhaSolicitada } from '@veridit/contratos';
import type { Email, ModeloEmail } from '../portas';
import { escapar, primeiroNome } from './escapar';

/** E-mail com o link de redefinição de senha (REQ02). */
export class ModeloRedefinicaoSenha implements ModeloEmail<RedefinicaoSenhaSolicitada> {
  constructor(private readonly urlWeb: string) {}

  montar(evento: RedefinicaoSenhaSolicitada): Email {
    const { nome, email, tokenRedefinicao } = evento.dados;
    const link = `${this.urlWeb}/redefinir-senha?token=${encodeURIComponent(tokenRedefinicao)}`;
    const n = primeiroNome(nome);
    return {
      para: email,
      assunto: 'Redefinição de senha do Veridit',
      texto: `Olá, ${n}!\n\nRecebemos um pedido para redefinir a senha da sua conta no Veridit. Para criar uma nova senha, acesse:\n${link}\n\nO link vale por 1 hora e só pode ser usado uma vez. Ao redefinir, todas as sessões abertas serão encerradas.\n\nSe você não pediu a redefinição, ignore este e-mail: sua senha continua a mesma.`,
      html: `<p>Olá, ${escapar(n)}!</p>
<p>Recebemos um pedido para redefinir a senha da sua conta no Veridit.</p>
<p><a href="${escapar(link)}">Criar nova senha</a></p>
<p>O link vale por 1 hora e só pode ser usado uma vez. Ao redefinir, todas as sessões abertas serão encerradas.</p>
<p>Se você não pediu a redefinição, ignore este e-mail: sua senha continua a mesma.</p>`,
    };
  }
}
