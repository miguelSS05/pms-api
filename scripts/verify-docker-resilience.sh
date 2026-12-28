#!/usr/bin/env bash
set -euo pipefail

API_URL="${API_URL:-http://localhost:3000}"
ADMIN_EMAIL="${ADMIN_EMAIL:-admin@uas.edu.mx}"
ADMIN_PASSWORD="${ADMIN_PASSWORD:-Admin123!}"

echo "=================================================================="
echo "1. Verificando usuario no privilegiado (USER node) en pms-api"
echo "=================================================================="
docker exec pms-api id

echo ""
echo "=================================================================="
echo "2. Verificando /health del stack contenerizado"
echo "=================================================================="
curl -s "${API_URL}/health"
echo ""

echo ""
echo "=================================================================="
echo "3. Autenticando administrador para obtener JWT Bearer"
echo "=================================================================="
LOGIN_JSON="$(curl -s -X POST "${API_URL}/api/v1/auth/login" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"${ADMIN_EMAIL}\",\"password\":\"${ADMIN_PASSWORD}\"}")"
TOKEN="$(echo "${LOGIN_JSON}" | node -e "const d = JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(d.accessToken || '');")"

if [[ -z "${TOKEN}" ]]; then
  echo "ERROR: No se pudo obtener accessToken. Respuesta: ${LOGIN_JSON}"
  exit 1
fi
echo "JWT obtenido correctamente."

echo ""
echo "=================================================================="
echo "4. Registrando paciente real via POST /api/v1/patients (PostgreSQL + Redis AOF)"
echo "=================================================================="
STAMP="$(date +%s)"
CREATED_JSON="$(curl -s -X POST "${API_URL}/api/v1/patients" \
  -H "Authorization: Bearer ${TOKEN}" \
  -H "Content-Type: application/json" \
  -d "{
    \"firstName\": \"Valeria\",
    \"lastName\": \"Cardenas\",
    \"email\": \"valeria.cardenas.${STAMP}@pms.local\",
    \"documentId\": \"CURP-CARV950412\",
    \"phone\": \"+52-667-555-0144\",
    \"medicalRecordNumber\": \"EXP-${STAMP}\"
  }")"
echo "${CREATED_JSON}"
PATIENT_ID="$(echo "${CREATED_JSON}" | node -e "const d = JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(d.id || '');")"

echo ""
echo "=================================================================="
echo "5. Verificando llaves AOF en Redis (pms-cache) ANTES de reiniciar"
echo "=================================================================="
docker exec pms-cache redis-cli KEYS "pms:patient*"

echo ""
echo "=================================================================="
echo "6. Deteniendo contenedores con 'docker compose down' (SIN flag -v)"
echo "=================================================================="
docker compose down

echo ""
echo "=================================================================="
echo "7. Levantando nuevamente el stack con 'docker compose up -d'"
echo "=================================================================="
docker compose up -d

echo "Esperando a que pms-api esté saludable..."
for _ in $(seq 1 30); do
  if curl -sf "${API_URL}/health" >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

echo ""
echo "=================================================================="
echo "8. Re-autenticando y comprobando persistencia en PostgreSQL + Redis AOF"
echo "=================================================================="
LOGIN_AFTER="$(curl -s -X POST "${API_URL}/api/v1/auth/login" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"${ADMIN_EMAIL}\",\"password\":\"${ADMIN_PASSWORD}\"}")"
TOKEN_AFTER="$(echo "${LOGIN_AFTER}" | node -e "const d = JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(d.accessToken || '');")"

echo "--- GET /api/v1/patients (registros íntegros en PostgreSQL) ---"
curl -s "${API_URL}/api/v1/patients" -H "Authorization: Bearer ${TOKEN_AFTER}"
echo ""

echo "--- GET /api/v1/patients/${PATIENT_ID} (cacheHit: true desde Redis AOF) ---"
curl -s "${API_URL}/api/v1/patients/${PATIENT_ID}" -H "Authorization: Bearer ${TOKEN_AFTER}"
echo ""

echo "--- Llaves recuperadas en Redis AOF (pms-cache) ---"
docker exec pms-cache redis-cli KEYS "pms:patient*"
docker exec pms-cache redis-cli GET "pms:patients:latest"
