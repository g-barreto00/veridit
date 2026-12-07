import type { RedefinicaoSenhaSolicitada, RegistroConcluido, UsuarioCadastrado } from '@veridit/contratos';
import { ConsumidorEventos, GuardaSemEstado, conectarBroker, registradorConsole } from '@veridit/mensageria';
import { env } from '@veridit/plataforma';
import { NotificarRegistroConcluido } from './aplicacao/notificar-registro-concluido';
import { DiretorioIdentidadeHttp } from './infra/diretorio-identidade-http';
import { EnviadorSmtp } from './infra/enviador-smtp';
import { ModeloRedefinicaoSenha } from './modelos/redefinicao-senha';
import { ModeloRegistroConcluido } from './modelos/registro-concluido';
import { ModeloVerificacaoEmail } from './modelos/verificacao-email';

/**
 * Notificações não tem esquema próprio no banco (ADR-0010 lista identidade, creditos,
 * registros, evidencias e auditoria). Por isso usa a guarda sem estado: em caso de
 * reentrega, o pior efeito é um e-mail repetido.
 */
async function iniciar() {
  const urlWeb = env('URL_WEB');
  const enviador = new EnviadorSmtp(env('SMTP_URL'), env('EMAIL_REMETENTE', 'Veridit <nao-responda@veridit.local>'));
  const verificacao = new ModeloVerificacaoEmail(urlWeb);
  const redefinicao = new ModeloRedefinicaoSenha(urlWeb);
  const registroConcluido = new NotificarRegistroConcluido(
    new DiretorioIdentidadeHttp(env('URL_IDENTIDADE')),
    new ModeloRegistroConcluido(urlWeb),
    enviador,
    registradorConsole,
  );

  const consumidor = new ConsumidorEventos(conectarBroker(env('AMQP_URL')), {
    fila: 'notificacoes',
    guarda: new GuardaSemEstado(),
    manipuladores: {
      UsuarioCadastrado: async (evento: UsuarioCadastrado) => {
        await enviador.enviar(verificacao.montar(evento));
        registradorConsole.info('e-mail de verificação enviado', { usuarioId: evento.dados.usuarioId });
      },
      // REQ02
      RedefinicaoSenhaSolicitada: async (evento: RedefinicaoSenhaSolicitada) => {
        await enviador.enviar(redefinicao.montar(evento));
        registradorConsole.info('e-mail de redefinição de senha enviado', { usuarioId: evento.dados.usuarioId });
      },
      // REQ10 (vídeo) e REQ11-B (captura de tela)
      RegistroConcluido: async (evento: RegistroConcluido) => {
        await registroConcluido.executar(evento);
      },
    },
  });
  await consumidor.iniciar();
  registradorConsole.info('notificações no ar');
}

iniciar().catch((e) => {
  console.error(e);
  process.exit(1);
});
