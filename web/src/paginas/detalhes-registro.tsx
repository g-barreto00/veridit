import { useEffect, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { Archive, Check, FileText, Image, Loader2, ShieldCheck, ShieldX, Video, X } from 'lucide-react';
import { ErroApi, api, type Evidencia, type ItemRegistro } from '../api/cliente';
import { Status, dataHora } from '../componentes/comuns';
import { useSessao } from '../sessao';

const EM_ANDAMENTO = ['INICIADO', 'CREDITOS_RESERVADOS', 'AGUARDANDO_SESSAO', 'EM_CAPTURA', 'SELANDO'];

const ROTULO_TIPO = { IMAGEM: 'Imagem (PNG)', VIDEO: 'Vídeo (MP4)', METADADOS: 'Metadados técnicos (JSON)' } as const;

export function tamanho(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
}

export function duracao(inicio?: string, fim?: string) {
  if (!inicio || !fim) return '—';
  const s = Math.max(0, Math.round((new Date(fim).getTime() - new Date(inicio).getTime()) / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return [h && `${h} h`, (h || m) && `${m} min`, `${s % 60} s`].filter(Boolean).join(' ');
}

function Conferencia({ ok, rotulo }: { ok: boolean; rotulo: string }) {
  return (
    <li style={{ display: 'flex', gap: 8, alignItems: 'center', color: ok ? 'var(--verde)' : 'var(--vermelho)' }}>
      {ok ? <Check size={16} /> : <X size={16} />} <span style={{ color: 'var(--texto)' }}>{rotulo}</span>
    </li>
  );
}

/** REQ13 — Visualizar detalhes do registro realizado (com REQ14: relatório e REQ15: pacote .zip). */
export function DetalhesRegistro() {
  const { id = '' } = useParams();
  const { usuario } = useSessao();
  const [registro, setRegistro] = useState<ItemRegistro>();
  const [evidencia, setEvidencia] = useState<Evidencia | null>();
  const [erro, setErro] = useState('');
  const [baixando, setBaixando] = useState('');

  useEffect(() => {
    let ativo = true;
    api
      .requisitar<ItemRegistro>('GET', `/api/registros/${id}`)
      .then(async (r) => {
        if (!ativo) return;
        setRegistro(r);
        if (r.status !== 'CONCLUIDO') return setEvidencia(null);
        const ev = await api.requisitar<Evidencia>('GET', `/api/evidencias/${id}`).catch((e) => {
          // 410: registro selado, mas os arquivos sumiram do armazenamento (LocalStack reiniciado).
          if (ativo && e instanceof ErroApi && e.status === 410) setErro(e.message);
          return null;
        });
        if (ativo) setEvidencia(ev);
      })
      .catch(() => ativo && setErro('Registro não encontrado.'));
    return () => {
      ativo = false;
    };
  }, [id]);

  async function baixar(qual: 'zip' | 'relatorio') {
    setBaixando(qual);
    setErro('');
    try {
      if (qual === 'zip') await api.baixar(`/api/evidencias/${id}/pacote.zip`, `veridit-${id}.zip`);
      else await api.baixar(`/api/evidencias/${id}/relatorio.pdf`, `relatorio-${id}.pdf`);
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : 'Não foi possível baixar o arquivo.');
    } finally {
      setBaixando('');
    }
  }

  if (erro && !registro) return <main className="pagina"><div className="alerta erro">{erro}</div></main>;
  if (!registro || evidencia === undefined) return <div className="carregando">Carregando…</div>;
  // Ainda em andamento: a tela de acompanhamento mostra o progresso.
  if (EM_ANDAMENTO.includes(registro.status)) return <Navigate to={`/registros/${id}`} replace />;

  const concluido = registro.status === 'CONCLUIDO';
  const imagens = evidencia?.quantidadeImagens ?? registro.quantidadeImagens ?? 0;
  const videos = evidencia?.quantidadeVideos ?? registro.quantidadeVideos ?? 0;
  const tipos = [...new Set((evidencia?.arquivos ?? []).map((a) => ROTULO_TIPO[a.tipo] ?? a.tipo))];
  const v = evidencia?.verificacao;

  return (
    <main className="pagina">
      <div className="trilha"><Link to="/registros">Meus registros</Link> / {registro.titulo}</div>
      <div className="pagina-topo">
        <div>
          <h1>{registro.titulo}</h1>
          <p className="subtitulo" style={{ margin: 0 }}>{registro.url}</p>
        </div>
        <div className="acoes">
          <span className="etiqueta-req">REQ13 · REQ14 · REQ15</span>
          {concluido && (
            <button className="botao secundario" disabled={!!baixando} onClick={() => void baixar('relatorio')}>
              {baixando === 'relatorio' ? <Loader2 size={18} className="girando" /> : <FileText size={18} />} Gerar relatório (PDF)
            </button>
          )}
          {concluido && (
            <button className="botao primario" disabled={!!baixando} onClick={() => void baixar('zip')}>
              {baixando === 'zip' ? <Loader2 size={18} className="girando" /> : <Archive size={18} />} Baixar pacote .zip
            </button>
          )}
        </div>
      </div>

      {erro && <div className="alerta erro">{erro}</div>}

      <div className="grade-lateral">
        <div style={{ display: 'grid', gap: 24, minWidth: 0 }}>
          <section className="cartao meta" style={{ borderTop: 0 }}>
            <h3><FileText size={20} /> Dados do registro</h3>
            <dl style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
              <div><dt>Protocolo (id do registro)</dt><dd className="mono">{registro.id}</dd></div>
              <div><dt>Status</dt><dd><Status status={registro.status} /></dd></div>
              <div><dt>Título</dt><dd>{registro.titulo}</dd></div>
              <div><dt>Usuário responsável</dt><dd>{usuario?.nome}<br /><span style={{ color: 'var(--suave)' }}>{usuario?.email}</span></dd></div>
              <div><dt>Data/hora de início</dt><dd>{dataHora(registro.inicio)}</dd></div>
              <div><dt>Data/hora de fim</dt><dd>{dataHora(registro.fim)}</dd></div>
              <div><dt>Duração</dt><dd>{duracao(registro.inicio, registro.fim)}</dd></div>
              <div><dt>Tipo de registro</dt><dd>{registro.tipo === 'VIDEO' ? 'Vídeo de navegação' : 'Captura de tela'}</dd></div>
              <div><dt>Tipos de dados registrados</dt><dd>{tipos.length ? tipos.join(', ') : '—'}</dd></div>
              <div>
                <dt>Informações dos dados</dt>
                <dd style={{ display: 'flex', gap: 16 }}>
                  <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><Image size={16} /> {imagens} {imagens === 1 ? 'imagem' : 'imagens'}</span>
                  <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><Video size={16} /> {videos} {videos === 1 ? 'vídeo' : 'vídeos'}</span>
                </dd>
              </div>
              {registro.motivoFalha && <div style={{ gridColumn: '1 / -1' }}><dt>Motivo</dt><dd>{registro.motivoFalha}</dd></div>}
            </dl>
          </section>

          {evidencia && (
            <section className="cartao tabela-cartao">
              <table className="tabela">
                <thead>
                  <tr><th>Arquivo</th><th>Tipo</th><th>Tamanho</th><th>Capturado em</th><th>SHA-256</th><th /></tr>
                </thead>
                <tbody>
                  {evidencia.arquivos.map((a) => (
                    <tr key={a.nome}>
                      <td className="titulo" title={a.url}>{a.nome}</td>
                      <td>{ROTULO_TIPO[a.tipo] ?? a.tipo}</td>
                      <td className="data">{tamanho(a.tamanhoBytes)}</td>
                      <td className="data">{dataHora(a.capturadoEm)}</td>
                      <td className="mono" title={a.sha256}>{a.sha256.slice(0, 16)}…</td>
                      <td title={a.integro ? 'Íntegro' : 'Divergente'}>
                        {a.integro ? <Check size={16} color="var(--verde)" /> : <X size={16} color="var(--vermelho)" />}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
        </div>

        <div className="cartoes-laterais">
          {evidencia && v && (
            <div className="cartao">
              <h3>
                {v.valida ? <ShieldCheck size={20} color="var(--verde)" /> : <ShieldX size={20} color="var(--vermelho)" />}
                {v.valida ? 'Evidência íntegra' : 'Evidência com divergências'}
              </h3>
              <p>Conferido agora, a partir do armazenamento imutável.</p>
              <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 16px', display: 'grid', gap: 8, fontSize: 14 }}>
                <Conferencia ok={v.arquivosIntegros} rotulo="Hashes dos arquivos (SHA-256)" />
                <Conferencia ok={v.manifestoIntegro} rotulo="Hash do manifesto" />
                <Conferencia ok={v.assinaturaValida} rotulo={`Assinatura (${evidencia.assinatura.algoritmo})`} />
                <Conferencia ok={v.carimboConfere} rotulo="Carimbo do tempo (RFC 3161)" />
              </ul>
              <div className="meta">
                <dl>
                  <div><dt>Selada em</dt><dd>{dataHora(evidencia.seladaEm)}</dd></div>
                  <div><dt>Carimbo do tempo</dt><dd>{evidencia.carimbo.autoridade} · {new Date(evidencia.carimbo.horario).toLocaleString('pt-BR')}</dd></div>
                  <div><dt>SHA-256 do manifesto</dt><dd className="mono">{evidencia.hashManifesto}</dd></div>
                </dl>
              </div>
            </div>
          )}
          {concluido && (
            <div className="cartao">
              <h3><Archive size={20} /> Pacote .zip</h3>
              <p>
                Arquivos capturados, manifesto, assinatura, carimbo do tempo, chave pública e instruções para
                conferir a evidência sem depender do Veridit.
              </p>
              <button className="botao secundario largo" disabled={!!baixando} onClick={() => void baixar('zip')}>
                <Archive size={18} /> Baixar pacote .zip
              </button>
            </div>
          )}
          {!concluido && (
            <div className="cartao">
              <h3>Registro não concluído</h3>
              <p>Não há evidência selada para este registro. Os créditos reservados voltaram para o seu saldo.</p>
              <Link to="/registros/novo" className="botao secundario">Novo registro</Link>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
