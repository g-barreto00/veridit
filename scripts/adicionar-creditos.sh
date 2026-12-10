#!/usr/bin/env bash
# Adiciona créditos de teste a uma conta, como lançamento AJUSTE (ADR-0008), pelo próprio caso de uso
# CreditarCarteira: o livro-razão e o saldo continuam consistentes. Só para desenvolvimento e demonstração.
# Uso: ./scripts/adicionar-creditos.sh [quantidade] [email]      Pré-requisito: docker compose up -d
set -euo pipefail
cd "$(dirname "$0")/.."
QTD=${1:-50}
EMAIL=${2:-demo@veridit.dev}
[[ "$QTD" =~ ^[0-9]+$ && "$QTD" -gt 0 ]] || { echo "Quantidade inválida: $QTD"; exit 1; }
[[ "$EMAIL" =~ ^[^\'\;[:space:]]+$ ]] || { echo "E-mail inválido: $EMAIL"; exit 1; }

USUARIO=$(docker compose exec -T postgres psql -U veridit_admin -d veridit -Atc \
  "select id from identidade.usuarios where email = lower('$EMAIL')")
[[ -n "$USUARIO" ]] || { echo "Conta $EMAIL não encontrada (rode ./scripts/criar-conta-demo.sh)"; exit 1; }

docker compose exec -T -e USUARIO="$USUARIO" -e QTD="$QTD" creditos node -e '
const { Pool } = require("pg");
const { comporCreditos } = require("./dist/composicao");
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const casos = comporCreditos(pool, new Proxy({}, { get: () => () => {} }));
(async () => {
  await casos.creditar.executar({ usuarioId: process.env.USUARIO, tipo: "AJUSTE", creditos: Number(process.env.QTD),
                                  chave: "teste-" + Date.now(), descricao: "Créditos de teste (demonstração)" });
  console.log("Saldo:", JSON.stringify(await casos.consultar.saldo(process.env.USUARIO)));
})().catch((e) => { console.error(e.message); process.exitCode = 1; }).finally(() => pool.end());
'
echo "+$QTD créditos para $EMAIL"
