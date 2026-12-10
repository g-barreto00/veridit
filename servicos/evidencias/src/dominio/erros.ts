/** Falha que não adianta repetir (ex.: origem não autêntica, arquivo adulterado). */
export class FalhaDefinitiva extends Error {}

export class OrigemNaoAutentica extends FalhaDefinitiva {
  constructor() {
    super('Evento de captura sem assinatura de origem válida');
  }
}

/**
 * O registro está selado no banco, mas os arquivos não existem mais no armazenamento. Em
 * desenvolvimento acontece quando o LocalStack reinicia: a versão gratuita não guarda arquivos.
 */
export class EvidenciaIndisponivel extends Error {
  constructor(chave: string) {
    super(`Arquivo ${chave} não encontrado no armazenamento de evidências`);
  }
}

export class ArquivoDivergente extends FalhaDefinitiva {
  constructor(nome: string, esperado: string, obtido: string) {
    super(`Arquivo ${nome} foi alterado após a captura (esperado ${esperado.slice(0, 12)}…, obtido ${obtido.slice(0, 12)}…)`);
  }
}
