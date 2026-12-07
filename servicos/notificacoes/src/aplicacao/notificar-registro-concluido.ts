import type { RegistroConcluido } from '@veridit/contratos';
import type { Contato, DiretorioUsuarios, EnviadorEmail, ModeloEmail } from '../portas';

export interface Registrador {
  info(msg: string, dados?: Record<string, unknown>): void;
  warn(msg: string, dados?: Record<string, unknown>): void;
}

/**
 * REQ10 / REQ11-B — avisa o usuário por e-mail que o registro foi concluído e selado.
 * Depende só de portas (SOLID: inversão de dependência): o teste usa dublês, a produção usa
 * o Identidade por HTTP e o SMTP.
 */
export class NotificarRegistroConcluido {
  constructor(
    private readonly diretorio: DiretorioUsuarios,
    private readonly modelo: ModeloEmail<RegistroConcluido, Contato>,
    private readonly enviador: EnviadorEmail,
    private readonly log: Registrador,
  ) {}

  async executar(evento: RegistroConcluido): Promise<boolean> {
    const { usuarioId, registroId } = evento.dados;
    const contato = await this.diretorio.contato(usuarioId);
    if (!contato) {
      // Repetir não resolve: o usuário não existe mais. Descarta sem ir para a DLQ.
      this.log.warn('e-mail de conclusão não enviado: usuário não encontrado', { usuarioId, registroId });
      return false;
    }
    await this.enviador.enviar(this.modelo.montar(evento, contato));
    this.log.info('e-mail de conclusão enviado', { usuarioId, registroId, tipo: evento.dados.tipo });
    return true;
  }
}
