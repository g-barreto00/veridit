import type { DiretorioUsuarios, IdentificacaoUsuario } from '../dominio/portas';

/** Rota interna do Identidade (/interno/usuarios/:id/identificacao), só na rede interna. */
export class DiretorioIdentidadeHttp implements DiretorioUsuarios {
  constructor(
    private readonly urlBase: string,
    private readonly timeoutMs = 3000,
  ) {}

  async identificacao(usuarioId: string): Promise<IdentificacaoUsuario | undefined> {
    const r = await fetch(`${this.urlBase}/interno/usuarios/${encodeURIComponent(usuarioId)}/identificacao`, {
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (r.status === 404) return undefined;
    if (!r.ok) throw new Error(`Identidade respondeu ${r.status}`);
    const { nome, cpf, email, perfil, numeroOab } = (await r.json()) as IdentificacaoUsuario;
    return { nome, cpf, email, perfil, numeroOab };
  }
}
