-- REQ02 — Recuperar senha. Mesmo modelo dos tokens de verificação de e-mail (ADR-0005):
-- só o SHA-256 do token é guardado, ele vale por pouco tempo e é de uso único.
CREATE TABLE tokens_redefinicao_senha (
  token_hash  text PRIMARY KEY,
  usuario_id  uuid        NOT NULL REFERENCES usuarios(id),
  expira_em   timestamptz NOT NULL,
  usado_em    timestamptz,
  criado_em   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tokens_redefinicao_senha_usuario ON tokens_redefinicao_senha (usuario_id);
