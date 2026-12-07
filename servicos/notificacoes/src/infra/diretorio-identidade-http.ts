import type { Contato, DiretorioUsuarios } from '../portas';

/**
 * Busca o contato na rota interna do Identidade (/interno/usuarios/:id/contato), com timeout.
 * Falha de rede ou 5xx vira exceção: o consumidor devolve a mensagem para nova tentativa
 * e, esgotadas as tentativas, ela vai para a DLQ (ADR-0007).
 */
export class DiretorioIdentidadeHttp implements DiretorioUsuarios {
  constructor(
    private readonly urlBase: string,
    private readonly timeoutMs = 3000,
  ) {}

  async contato(usuarioId: string): Promise<Contato | undefined> {
    const r = await fetch(`${this.urlBase}/interno/usuarios/${encodeURIComponent(usuarioId)}/contato`, {
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (r.status === 404) return undefined;
    if (!r.ok) throw new Error(`Identidade respondeu ${r.status}`);
    const { nome, email } = (await r.json()) as Contato;
    return { nome, email };
  }
}
