import { criarEvento } from '@veridit/mensageria';
import { ErroValidacao } from '../dominio/erros';
import { violacoesSenha } from '../dominio/politica-senha';
import type {
  ExecutorTransacao,
  GeradorTokens,
  HasherSenha,
  RegistradorEventos,
  RepositorioRefreshTokens,
  RepositorioTokensRedefinicao,
  RepositorioUsuarios,
  Relogio,
} from '../dominio/portas';
import { normalizarEmail } from '../dominio/usuario';

export const VALIDADE_REDEFINICAO_MS = 60 * 60 * 1000;

/**
 * REQ02 — Recuperar senha, passo 1: pedir o link por e-mail.
 *
 * A resposta é sempre a mesma, exista ou não a conta: a tela não revela quais e-mails estão
 * cadastrados (mesma regra do login, ADR-0005). Um pedido novo invalida os links anteriores.
 */
export class SolicitarRedefinicaoSenha {
  constructor(
    private readonly usuarios: RepositorioUsuarios,
    private readonly tokensRedefinicao: RepositorioTokensRedefinicao,
    private readonly tokens: GeradorTokens,
    private readonly eventos: RegistradorEventos,
    private readonly transacao: ExecutorTransacao,
    private readonly relogio: Relogio,
  ) {}

  async executar(email: string): Promise<void> {
    const usuario = await this.usuarios.buscarPorEmail(normalizarEmail(email));
    if (!usuario) return;

    const agora = this.relogio.agora();
    const expiraEm = new Date(agora.getTime() + VALIDADE_REDEFINICAO_MS);
    const token = this.tokens.gerar();
    await this.transacao.executar(async (tx) => {
      await this.tokensRedefinicao.invalidarDoUsuario(tx, usuario.id, agora);
      await this.tokensRedefinicao.salvar(tx, this.tokens.hash(token), usuario.id, expiraEm);
      // Mesmo commit: token e evento (outbox, ADR-0007).
      await this.eventos.registrar(
        tx,
        criarEvento(
          'RedefinicaoSenhaSolicitada',
          { usuarioId: usuario.id, nome: usuario.nome, email: usuario.email, tokenRedefinicao: token, expiraEm: expiraEm.toISOString() },
          { correlationId: usuario.id, origem: 'identidade' },
        ),
      );
    });
  }
}

/**
 * REQ02 — Recuperar senha, passo 2: definir a nova senha com o token do e-mail.
 *
 * O token é de uso único. A troca também desfaz o bloqueio por tentativas, confirma o e-mail
 * (quem recebeu o link é dono da caixa) e revoga todas as sessões abertas: quem tinha a senha
 * antiga perde o acesso ao renovar (o token de acesso expira em até 15 min).
 */
export class RedefinirSenha {
  constructor(
    private readonly usuarios: RepositorioUsuarios,
    private readonly tokensRedefinicao: RepositorioTokensRedefinicao,
    private readonly refreshTokens: RepositorioRefreshTokens,
    private readonly hasher: HasherSenha,
    private readonly tokens: GeradorTokens,
    private readonly transacao: ExecutorTransacao,
    private readonly relogio: Relogio,
  ) {}

  async executar(token: string, novaSenha: string): Promise<void> {
    // Valida a senha antes de consumir o token: um erro de digitação não gasta o link.
    const violacoes = violacoesSenha(novaSenha);
    if (violacoes.length) throw new ErroValidacao('Dados inválidos', { senha: `A senha deve ${violacoes.join(', ')}` });
    const senhaHash = await this.hasher.gerar(novaSenha);

    const agora = this.relogio.agora();
    const usuarioId = await this.transacao.executar(async (tx) => {
      const id = await this.tokensRedefinicao.consumir(tx, this.tokens.hash(token ?? ''), agora);
      if (!id) return undefined;
      await this.usuarios.atualizarSenha(tx, id, senhaHash);
      await this.usuarios.marcarEmailVerificado(tx, id, agora);
      return id;
    });
    if (!usuarioId) throw new ErroValidacao('Link de redefinição inválido ou expirado');
    await this.refreshTokens.revogarTodosDoUsuario(usuarioId);
  }
}
