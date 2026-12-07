import { beforeEach, describe, expect, it } from 'vitest';
import type { RedefinicaoSenhaSolicitada } from '@veridit/contratos';
import { AutenticarUsuario } from '../src/aplicacao/autenticar-usuario';
import { CadastrarUsuario } from '../src/aplicacao/cadastrar-usuario';
import { EmissorSessao } from '../src/aplicacao/emissor-sessao';
import { RedefinirSenha, SolicitarRedefinicaoSenha } from '../src/aplicacao/recuperar-senha';
import { RenovarSessao } from '../src/aplicacao/renovar-sessao';
import { ErroContaBloqueada, ErroCredenciais, ErroValidacao } from '../src/dominio/erros';
import { CatalogoPerfis, RegraAdvogado, RegraUsuarioComum } from '../src/dominio/regras-perfil';
import {
  EventosMemoria,
  RefreshMemoria,
  RelogioFixo,
  TokensVerificacaoMemoria,
  UsuariosMemoria,
  emissorFalso,
  geradorTokens,
  hasherFalso,
  transacaoFalsa,
} from './dubles';

const conta = {
  perfil: 'COMUM',
  nome: 'João Pereira',
  email: 'joao@exemplo.com',
  senha: 'senhaAntiga1',
  cpf: '529.982.247-25',
};

let usuarios: UsuariosMemoria;
let redefinicao: TokensVerificacaoMemoria;
let refresh: RefreshMemoria;
let eventos: EventosMemoria;
let relogio: RelogioFixo;
let autenticar: AutenticarUsuario;
let renovar: RenovarSessao;
let solicitar: SolicitarRedefinicaoSenha;
let redefinir: RedefinirSenha;
let usuarioId: string;

beforeEach(async () => {
  usuarios = new UsuariosMemoria();
  redefinicao = new TokensVerificacaoMemoria();
  refresh = new RefreshMemoria();
  eventos = new EventosMemoria();
  relogio = new RelogioFixo();
  const emissor = new EmissorSessao(emissorFalso, refresh, geradorTokens, relogio);
  const cadastrar = new CadastrarUsuario(
    new CatalogoPerfis([new RegraAdvogado(), new RegraUsuarioComum()]),
    usuarios, new TokensVerificacaoMemoria(), hasherFalso, geradorTokens, new EventosMemoria(), transacaoFalsa, relogio,
  );
  autenticar = new AutenticarUsuario(usuarios, hasherFalso, emissor, transacaoFalsa, relogio);
  renovar = new RenovarSessao(refresh, usuarios, geradorTokens, emissor, transacaoFalsa, relogio);
  solicitar = new SolicitarRedefinicaoSenha(usuarios, redefinicao, geradorTokens, eventos, transacaoFalsa, relogio);
  redefinir = new RedefinirSenha(usuarios, redefinicao, refresh, hasherFalso, geradorTokens, transacaoFalsa, relogio);

  usuarioId = (await cadastrar.executar(conta)).id;
  usuarios.dados.get(usuarioId)!.emailVerificadoEm = relogio.agora();
});

const ultimoToken = () => (eventos.emitidos.at(-1) as RedefinicaoSenhaSolicitada).dados.tokenRedefinicao;

describe('REQ02 — recuperar senha', () => {
  it('pedido gera evento com o link para o e-mail cadastrado e guarda só o hash do token', async () => {
    await solicitar.executar('  JOAO@exemplo.com ');
    const e = eventos.emitidos[0] as RedefinicaoSenhaSolicitada;
    expect(e.tipo).toBe('RedefinicaoSenhaSolicitada');
    expect(e.dados.email).toBe('joao@exemplo.com');
    expect(redefinicao.dados.has(e.dados.tokenRedefinicao)).toBe(false);
    expect(redefinicao.dados.has(geradorTokens.hash(e.dados.tokenRedefinicao))).toBe(true);
    expect(new Date(e.dados.expiraEm).getTime() - relogio.agora().getTime()).toBe(60 * 60 * 1000);
  });

  it('e-mail desconhecido: mesma resposta e nenhum evento (não revela quem tem conta)', async () => {
    await expect(solicitar.executar('ninguem@exemplo.com')).resolves.toBeUndefined();
    expect(eventos.emitidos).toHaveLength(0);
  });

  it('redefine a senha: a nova funciona e a antiga não', async () => {
    await solicitar.executar(conta.email);
    await redefinir.executar(ultimoToken(), 'senhaNova2026');
    await expect(autenticar.executar(conta.email, 'senhaNova2026')).resolves.toBeDefined();
    await expect(autenticar.executar(conta.email, conta.senha)).rejects.toBeInstanceOf(ErroCredenciais);
  });

  it('o link é de uso único', async () => {
    await solicitar.executar(conta.email);
    const token = ultimoToken();
    await redefinir.executar(token, 'senhaNova2026');
    await expect(redefinir.executar(token, 'outraSenha2026')).rejects.toBeInstanceOf(ErroValidacao);
  });

  it('o link expira em 1 hora', async () => {
    await solicitar.executar(conta.email);
    relogio.avancarMinutos(61);
    await expect(redefinir.executar(ultimoToken(), 'senhaNova2026')).rejects.toThrow('inválido ou expirado');
  });

  it('um pedido novo invalida o link anterior', async () => {
    await solicitar.executar(conta.email);
    const antigo = ultimoToken();
    await solicitar.executar(conta.email);
    await expect(redefinir.executar(antigo, 'senhaNova2026')).rejects.toBeInstanceOf(ErroValidacao);
    await expect(redefinir.executar(ultimoToken(), 'senhaNova2026')).resolves.toBeUndefined();
  });

  it('senha fraca é recusada sem gastar o link', async () => {
    await solicitar.executar(conta.email);
    const erro = await redefinir.executar(ultimoToken(), 'curta').catch((e) => e);
    expect(erro).toBeInstanceOf(ErroValidacao);
    expect(erro.detalhes).toHaveProperty('senha');
    await expect(redefinir.executar(ultimoToken(), 'senhaNova2026')).resolves.toBeUndefined();
  });

  it('encerra as sessões abertas (refresh tokens revogados)', async () => {
    const { sessao } = await autenticar.executar(conta.email, conta.senha);
    await solicitar.executar(conta.email);
    await redefinir.executar(ultimoToken(), 'senhaNova2026');
    await expect(renovar.executar(sessao.refreshToken)).rejects.toBeDefined();
  });

  it('desfaz o bloqueio por tentativas de login', async () => {
    for (let i = 0; i < 5; i++) await autenticar.executar(conta.email, 'errada').catch(() => undefined);
    await expect(autenticar.executar(conta.email, conta.senha)).rejects.toBeInstanceOf(ErroContaBloqueada);
    await solicitar.executar(conta.email);
    await redefinir.executar(ultimoToken(), 'senhaNova2026');
    await expect(autenticar.executar(conta.email, 'senhaNova2026')).resolves.toBeDefined();
  });
});
