import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { KeyRound, Lock, Mail, MailCheck } from 'lucide-react';
import { ErroApi, api } from '../api/cliente';
import { Campo, LayoutAcesso } from '../componentes/comuns';

/** REQ02 — Recuperar senha, passo 1: pedir o link por e-mail. */
export function EsqueciSenha() {
  const [email, setEmail] = useState('');
  const [enviado, setEnviado] = useState(false);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    setEnviando(true);
    try {
      await api.publico('POST', '/api/auth/esqueci-senha', { email });
      setEnviado(true);
    } catch (err) {
      setErro(err instanceof ErroApi ? err.message : 'Não foi possível enviar o pedido agora.');
    } finally {
      setEnviando(false);
    }
  }

  if (enviado) {
    return (
      <LayoutAcesso etiqueta="REQ02 · Segurança" estreito>
        <MailCheck size={44} color="var(--verde)" />
        <h1 style={{ marginTop: 16 }}>Verifique seu e-mail</h1>
        <p className="subtitulo">
          Se houver uma conta com <strong>{email}</strong>, enviamos um link para criar uma nova senha. O link vale por
          1 hora e só pode ser usado uma vez.
        </p>
        <Link to="/entrar" className="botao secundario largo">Voltar ao login</Link>
      </LayoutAcesso>
    );
  }

  return (
    <LayoutAcesso etiqueta="REQ02 · Segurança" estreito>
      <h1>Recuperar senha</h1>
      <p className="subtitulo">Informe o e-mail da sua conta. Enviaremos um link para você criar uma nova senha.</p>
      {erro && <div className="alerta erro" role="alert">{erro}</div>}
      <form onSubmit={enviar}>
        <Campo rotulo="E-mail" name="email" type="email" required autoComplete="email" icone={<Mail size={18} />} value={email} onChange={(e) => setEmail(e.target.value)} />
        <button className="botao primario largo" disabled={enviando} style={{ marginTop: 8 }}>
          {enviando ? 'Enviando…' : 'Enviar link'}
        </button>
      </form>
      <p style={{ textAlign: 'center', marginTop: 20 }}><Link to="/entrar">Lembrou a senha? Entrar</Link></p>
    </LayoutAcesso>
  );
}

/** REQ02 — Recuperar senha, passo 2: página aberta pelo link do e-mail. */
export function RedefinirSenha() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [senha, setSenha] = useState('');
  const [confirmacao, setConfirmacao] = useState('');
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState('');
  const [concluido, setConcluido] = useState(false);
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    setErros({});
    if (senha !== confirmacao) return setErros({ confirmacao: 'As senhas não conferem' });
    setEnviando(true);
    try {
      await api.publico('POST', '/api/auth/redefinir-senha', { token, senha });
      setConcluido(true);
    } catch (err) {
      if (err instanceof ErroApi && Object.keys(err.campos).length) setErros(err.campos);
      else setErro(err instanceof ErroApi ? err.message : 'Não foi possível redefinir a senha agora.');
    } finally {
      setEnviando(false);
    }
  }

  if (concluido) {
    return (
      <LayoutAcesso etiqueta="REQ02 · Segurança" estreito>
        <KeyRound size={44} color="var(--verde)" />
        <h1 style={{ marginTop: 16 }}>Senha redefinida</h1>
        <p className="subtitulo">Sua nova senha já vale. Por segurança, as sessões abertas em outros dispositivos foram encerradas.</p>
        <Link to="/entrar" className="botao primario largo">Entrar</Link>
      </LayoutAcesso>
    );
  }

  return (
    <LayoutAcesso etiqueta="REQ02 · Segurança" estreito>
      <h1>Criar nova senha</h1>
      <p className="subtitulo">Use pelo menos 10 caracteres, com letras e números.</p>
      {!token && <div className="alerta erro">Link incompleto. Abra o link exatamente como recebido no e-mail.</div>}
      {erro && (
        <div className="alerta erro" role="alert">
          {erro} <Link to="/esqueci-senha">Pedir um novo link</Link>
        </div>
      )}
      <form onSubmit={enviar}>
        <Campo rotulo="Nova senha" name="senha" type="password" required autoComplete="new-password" icone={<Lock size={18} />} erro={erros.senha} value={senha} onChange={(e) => setSenha(e.target.value)} />
        <Campo rotulo="Confirme a nova senha" name="confirmacao" type="password" required autoComplete="new-password" icone={<Lock size={18} />} erro={erros.confirmacao} value={confirmacao} onChange={(e) => setConfirmacao(e.target.value)} />
        <button className="botao primario largo" disabled={enviando || !token} style={{ marginTop: 8 }}>
          {enviando ? 'Salvando…' : 'Salvar nova senha'}
        </button>
      </form>
    </LayoutAcesso>
  );
}
