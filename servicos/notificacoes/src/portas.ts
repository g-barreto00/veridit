export interface Email {
  para: string;
  assunto: string;
  texto: string;
  html: string;
}

/** Porta de envio. Hoje SMTP (Mailpit em desenvolvimento); pode virar SES, SendGrid etc. */
export interface EnviadorEmail {
  enviar(email: Email): Promise<void>;
}

export interface Contato {
  nome: string;
  email: string;
}

/**
 * Cada modelo de e-mail sabe montar a mensagem de um tipo de evento (SOLID: aberto/fechado).
 * Eventos que não trazem o e-mail (ex.: RegistroConcluido) recebem o contato do destinatário.
 */
export interface ModeloEmail<E, C = void> {
  montar(evento: E, contato: C): Email;
}

/**
 * Contato do usuário, que pertence ao serviço de Identidade (ADR-0010: sem acesso ao banco de
 * outro serviço). `undefined` quando o usuário não existe; erro quando o serviço está indisponível.
 */
export interface DiretorioUsuarios {
  contato(usuarioId: string): Promise<Contato | undefined>;
}
