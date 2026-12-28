# ==============================================================================
# Stage 1 (Builder): Compilación estricta de TypeScript a JavaScript (dist/)
# ==============================================================================
FROM node:20-alpine AS builder

WORKDIR /app

# Copiar manifiestos primero para maximizar el aprovechamiento de caché de capas
COPY package.json package-lock.json ./

# Instalar dependencias completas (incluye devDependencies: typescript, @types/*)
RUN npm ci

# Copiar configuración de compilación y código fuente
COPY tsconfig.json ./
COPY src ./src

# Compilación limpia y estricta de TypeScript hacia /app/dist
RUN npm run build

# ==============================================================================
# Stage 2 (Runner / Producción): Imagen mínima, sin privilegios y endurecida
# ==============================================================================
FROM node:20-alpine AS runner

# Hardening de paquetes base del sistema operativo (mitigación de CVEs en Trivy)
RUN apk update && apk upgrade --no-cache

WORKDIR /app

ENV NODE_ENV=production

# Copiar únicamente manifiestos para instalar dependencias de producción
COPY package.json package-lock.json ./

# Instalar exclusivamente dependencias de producción sin ejecutar scripts arbitrarios
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

# Copiar únicamente artefactos transpilados desde builder:/app/dist y especificación OpenAPI
COPY --from=builder /app/dist ./dist
COPY docs/openapi.yaml ./docs/openapi.yaml

# Principio de Mínimo Privilegio: asignar propiedad a usuario no privilegiado 'node'
RUN chown -R node:node /app
USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/health || exit 1

CMD ["node", "dist/server.js"]
