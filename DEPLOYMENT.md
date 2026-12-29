# Manual Técnico de Despliegue en Producción — PMS API (AWS EC2)

> **Versión de Lanzamiento:** `v4.1.0-semana13-aws-deployed`  
> **Repositorio:** `miguelSS05/pms-api`  
> **Infraestructura Objetivo:** AWS EC2 (Ubuntu 22.04 LTS) · Docker Engine 26+ · Docker Compose v2

---

## 1. Arquitectura y Topología de Red

La arquitectura productiva del **Project Management System (PMS) API** despliega tres contenedores desacoplados sobre una red `bridge` privada de Docker (`pms-network`) dentro de una instancia **AWS EC2 Ubuntu 22.04 LTS**. El **Security Group** de la VPC limita la superficie de exposición pública exclusivamente a los puertos estrictamente necesarios, manteniendo PostgreSQL (`5432`) y Redis (`6379`) inaccesibles desde Internet.

```mermaid
flowchart TB
    Internet["Clientes HTTPS / REST / Postman"] -->|TCP 3000| SG
    Admin["Administrador DevOps"] -->|TCP 22 SSH - IP Restringida| SG

    subgraph VPC["AWS VPC (Subred Pública)"]
        SG["AWS Security Group\nAbiertos: TCP 3000 (API), TCP 22 (SSH Admin)\nCerrados públicamente: TCP 5432, TCP 6379"]

        subgraph EC2["Instancia AWS EC2 — Ubuntu 22.04 LTS (Docker Engine 26+)"]
            subgraph NET["Docker Bridge Network: pms-network"]
                API["pms-api (pms-backend:latest)\nNode.js 20 Alpine · USER node (uid=1000)\nPuerto 3000 · restart: unless-stopped"]
                DB["pms-db (postgres:16-alpine)\nPuerto interno 5432 (127.0.0.1)\nrestart: unless-stopped"]
                CACHE["pms-cache (redis:7-alpine)\nPuerto interno 6379 (127.0.0.1)\n--appendonly yes · restart: unless-stopped"]
            end

            VOL_DB[("Volumen: postgres_pms_data\n/var/lib/postgresql/data")]
            VOL_REDIS[("Volumen: redis_pms_data\n/data (Redis AOF)")]

            API -->|SQL / TypeORM| DB
            API -->|RateLimit / Cache AOF / BullMQ| CACHE
            DB --- VOL_DB
            CACHE --- VOL_REDIS
        end

        SG --> API
    end
```

### Matriz de Puertos y Reglas de Security Group (AWS)

| Capa / Servicio | Puerto | Protocolo | Origen Permitido (Inbound) | Estado Público | Propósito |
| :--- | :---: | :---: | :--- | :---: | :--- |
| **SSH (`sshd`)** | `22` | TCP | IP fija del administrador (`/32`) | Restringido | Administración remota y despliegue |
| **PMS API (`pms-api`)** | `3000` | TCP | `0.0.0.0/0` (o ALB / Reverse Proxy) | **Abierto** | Endpoints REST `/api/v1/*` y `/api/docs` |
| **PostgreSQL (`pms-db`)** | `5432` | TCP | Solo red `pms-network` / `127.0.0.1` | **Cerrado** | Persistencia transaccional relacional |
| **Redis (`pms-cache`)** | `6379` | TCP | Solo red `pms-network` / `127.0.0.1` | **Cerrado** | Caché AOF, colas BullMQ y Rate Limiting |

---

## 2. Prerrequisitos de Software

Antes de iniciar el aprovisionamiento en la instancia EC2, verifique que el servidor cumpla con las siguientes versiones mínimas soportadas:

| Componente | Versión Mínima Requerida | Comando de Verificación |
| :--- | :--- | :--- |
| **Sistema Operativo** | Ubuntu Server `22.04 LTS` (Jammy) o `24.04 LTS` | `lsb_release -a` |
| **Docker Engine** | `26.0.0+` (repositorio oficial `docker-ce`) | `docker --version` |
| **Docker Compose Plugin** | `v2.24.0+` (`docker-compose-plugin`) | `docker compose version` |
| **OpenSSH Client / Server** | `8.9p1+` (autenticación por llave `.pem`) | `ssh -V` |
| **Git** | `2.34+` | `git --version` |
| **OpenSSL** | `3.0+` (generación de secretos CSPRNG) | `openssl version` |

---

## 3. Catálogo de Variables de Entorno

El despliegue en producción consume las variables desde un archivo local `.env.production` ubicado en la raíz del proyecto dentro del servidor EC2 (con permisos `chmod 600 .env.production`, **nunca versionado en Git**).

> **Advertencia de Seguridad:** Los valores mostrados en la columna *Ejemplo Sintáctico Seguro* son únicamente referencias de formato. Nunca copie contraseñas de ejemplo ni commitee secretos reales al repositorio.

| Variable | Obligatoria | Descripción | Ejemplo Sintáctico Seguro |
| :--- | :---: | :--- | :--- |
| `NODE_ENV` | Sí | Modo de ejecución del runtime Node.js / Express | `production` |
| `PORT` | Sí | Puerto TCP de escucha interno y publicado por `pms-api` | `3000` |
| `SHUTDOWN_TIMEOUT_MS` | Sí | Tiempo máximo (ms) del protocolo Graceful Shutdown (`SIGTERM`) | `10000` |
| `POSTGRES_DB` | Sí | Nombre de la base de datos creada por el contenedor `pms-db` | `pms_db` |
| `POSTGRES_USER` | Sí | Rol propietario de la base de datos PostgreSQL | `pms_user` |
| `POSTGRES_PASSWORD` | Sí | Contraseña robusta de PostgreSQL (generada con OpenSSL, ≥ 24 chars) | `<GENERATED_STRONG_DB_PASSWORD>` |
| `DB_ENGINE` | Sí | Motor de persistencia del backend (`postgres` en producción) | `postgres` |
| `DB_HOST` | Sí | Nombre DNS interno del servicio PostgreSQL en `pms-network` | `pms-db` |
| `DB_PORT` | Sí | Puerto interno de PostgreSQL | `5432` |
| `DB_USERNAME` | Sí | Usuario de conexión TypeORM (coincide con `POSTGRES_USER`) | `pms_user` |
| `DB_PASSWORD` | Sí | Contraseña de conexión TypeORM (coincide con `POSTGRES_PASSWORD`) | `<GENERATED_STRONG_DB_PASSWORD>` |
| `DB_NAME` | Sí | Base de datos objetivo de TypeORM (coincide con `POSTGRES_DB`) | `pms_db` |
| `DB_SYNCHRONIZE` | Sí | Sincronización de esquema TypeORM (`true` en entorno inicial; `false` con migraciones) | `true` |
| `DB_LOGGING` | No | Habilita trazas SQL detalladas en consola (`false` en producción) | `false` |
| `DB_POOL_SIZE` | No | Tamaño máximo del pool de conexiones PostgreSQL | `10` |
| `DB_CLOSE_DELAY_MS` | No | Latencia máxima de drenado en cierre controlado | `150` |
| `QUEUES_ENABLED` | Sí | Activa BullMQ, Bull-Board y el almacén distribuido `rate-limit-redis` | `true` |
| `REDIS_HOST` | Sí | Nombre DNS interno del servicio Redis en `pms-network` | `pms-cache` |
| `REDIS_PORT` | Sí | Puerto interno de Redis | `6379` |
| `REDIS_PASSWORD` | No | Contraseña opcional de autenticación Redis (vacío si aislado en red privada) | `<OPTIONAL_REDIS_PASSWORD>` |
| `JWT_SECRET` | Sí | Llave criptográfica simétrica HS256 (mínimo 256 bits / 64 hex chars) | `<64_HEX_CHARS_FROM_OPENSSL_RAND>` |
| `JWT_EXPIRES_IN` | Sí | Tiempo de vida de los tokens Bearer emitidos | `1h` |
| `CLIENT_ORIGIN_WHITELIST` | Sí | Lista blanca CORS separada por comas de orígenes permitidos | `http://<PUBLIC_IP_OR_DOMAIN>:3000` |
| `RATE_LIMIT_WINDOW_MS` | No | Ventana temporal del limitador global en milisegundos (15 min) | `900000` |
| `RATE_LIMIT_GLOBAL_MAX` | No | Cuota máxima global por IP dentro de la ventana | `100` |
| `RATE_LIMIT_LOGIN_MAX` | No | Cuota estricta de intentos de login por IP | `5` |
| `SEED_ADMIN_PASSWORD` | Sí | Contraseña inicial del usuario `SuperAdmin` (`admin@uas.edu.mx`) | `<STRONG_ADMIN_PASSWORD>` |
| `ADMIN_BASIC_USER` | Sí | Usuario HTTP Basic de respaldo para `/api/admin/queues` | `admin` |
| `ADMIN_BASIC_PASSWORD` | Sí | Contraseña HTTP Basic de respaldo para `/api/admin/queues` | `<STRONG_ADMIN_PASSWORD>` |

---

## 4. Procedimiento Paso a Paso de Aprovisionamiento y Despliegue

### Paso 4.1. Conexión SSH a la instancia AWS EC2
```bash
chmod 400 ~/.ssh/tu-llave-aws.pem
ssh -i ~/.ssh/tu-llave-aws.pem ubuntu@<IP_PUBLICA_EC2>
```

### Paso 4.2. Instalación oficial de Docker Engine 26+ y Docker Compose v2
```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl gnupg git

sudo install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | \
  sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
sudo chmod a+r /etc/apt/keyrings/docker.gpg

echo \
  "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu \
  $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | \
  sudo tee /etc/apt/sources.list.d/docker.list > /dev/null

sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo systemctl enable --now docker
```

### Paso 4.3. Ejecución sin privilegios `root` (grupo `docker`)
```bash
sudo usermod -aG docker ubuntu
newgrp docker
docker --version && docker compose version
```

### Paso 4.4. Clonación del repositorio y selección del tag de lanzamiento
```bash
git clone https://github.com/miguelSS05/pms-api.git
cd pms-api
git fetch --tags
git checkout v4.1.0-semana13-aws-deployed
```

### Paso 4.5. Generación segura de `.env.production` (permisos `600`)
```bash
DB_PASS=$(openssl rand -base64 24 | tr -dc 'A-Za-z0-9' | head -c 24)
JWT_KEY=$(openssl rand -hex 32)
ADMIN_PASS="Pms!$(openssl rand -base64 12 | tr -dc 'A-Za-z0-9' | head -c 12)9"

cat <<EOF > .env.production
NODE_ENV=production
PORT=3000
SHUTDOWN_TIMEOUT_MS=10000
POSTGRES_DB=pms_db
POSTGRES_USER=pms_user
POSTGRES_PASSWORD=${DB_PASS}
DB_ENGINE=postgres
DB_HOST=pms-db
DB_PORT=5432
DB_USERNAME=pms_user
DB_PASSWORD=${DB_PASS}
DB_NAME=pms_db
DB_SYNCHRONIZE=true
DB_LOGGING=false
DB_POOL_SIZE=10
DB_CLOSE_DELAY_MS=150
QUEUES_ENABLED=true
REDIS_HOST=pms-cache
REDIS_PORT=6379
REDIS_PASSWORD=
JWT_SECRET=${JWT_KEY}
JWT_EXPIRES_IN=1h
CLIENT_ORIGIN_WHITELIST=http://localhost:3000,http://<IP_PUBLICA_EC2>:3000
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_GLOBAL_MAX=100
RATE_LIMIT_LOGIN_MAX=5
SEED_ADMIN_PASSWORD=${ADMIN_PASS}
ADMIN_BASIC_USER=admin
ADMIN_BASIC_PASSWORD=${ADMIN_PASS}
EOF

chmod 600 .env.production
ls -l .env.production
```

### Paso 4.6. Levantamiento en modo desacoplado (`-d`) y persistencia tras cerrar SSH
```bash
docker compose --env-file .env.production up --build -d
docker ps
docker exec pms-api id
```
- Los tres servicios (`pms-api`, `pms-db`, `pms-cache`) declaran `restart: unless-stopped` en `docker-compose.yml` y corren gestionados por el demonio `dockerd` (`systemd`), garantizando operación continua tras cerrar la sesión SSH (`exit`) y recuperación automática ante reinicios del host EC2.

---

## 5. Verificación de Salud (Healthcheck) y Validación de Endpoints Públicos

Ejecute las siguientes pruebas desde una terminal externa (fuera de la sesión SSH) reemplazando `<IP_O_DNS_PUBLICO>` por la IP pública IPv4 o el DNS público de la instancia EC2:

### 5.1. Verificación de Salud del Sistema, PostgreSQL y Redis (`GET /api/v1/health`)
```bash
curl -s http://<IP_O_DNS_PUBLICO>:3000/api/v1/health
```

**Respuesta esperada (`HTTP 200 OK`):**
```json
{
  "status": "ok",
  "service": "pms-api",
  "version": "4.1.0",
  "uptimeSeconds": 42,
  "timestamp": "2026-12-29T07:00:00.000Z",
  "database": {
    "engine": "postgres",
    "name": "pms_db",
    "connected": true,
    "poolSize": 10,
    "activeConnections": 10
  },
  "redis": {
    "enabled": true,
    "connected": true,
    "status": "PONG"
  }
}
```

### 5.2. Autenticación JWT (`POST /api/v1/auth/login`)
```bash
TOKEN=$(curl -s -X POST http://<IP_O_DNS_PUBLICO>:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@uas.edu.mx","password":"<SEED_ADMIN_PASSWORD>"}' \
  | node -e "console.log(JSON.parse(require('fs').readFileSync(0,'utf8')).accessToken)")

echo "JWT obtenido: ${TOKEN:0:32}..."
```

### 5.3. Consulta de Pacientes Paginada (`GET /api/v1/patients`)
```bash
curl -s "http://<IP_O_DNS_PUBLICO>:3000/api/v1/patients?page=1&limit=10" \
  -H "Authorization: Bearer ${TOKEN}"
```

---

## 6. Procedimiento de Rollback y Contingencia

En caso de detectar degradación crítica, fallo en el healthcheck (`HTTP 503`) o errores en los logs tras un despliegue, ejecute el siguiente procedimiento de reversión sin pérdida de datos transaccionales:

### 6.1. Diagnóstico rápido antes de revertir
```bash
docker compose --env-file .env.production ps
docker compose --env-file .env.production logs --tail=100 pms-api
```

### 6.2. Respaldo preventivo de la base de datos PostgreSQL
```bash
mkdir -p ~/backups
docker exec pms-db pg_dump -U pms_user -d pms_db > ~/backups/pms_db_$(date +%Y%m%d_%H%M%S).sql
```

### 6.3. Reversión a la etiqueta estable anterior (sin flag `-v`)
```bash
cd ~/pms-api
git fetch --tags

# Conmutar al último release estable verificado
git checkout v4.0.0-semana12-docker-complete

# Reconstruir y recrear únicamente el contenedor de la API preservando los volúmenes
docker compose --env-file .env.production up --build -d --force-recreate pms-api
```

### 6.4. Validación post-rollback y contingencia de base de datos
```bash
docker ps
curl -s http://localhost:3000/health
```
Si fuese necesario restaurar el respaldo lógico de PostgreSQL en un escenario de corrupción de datos:
```bash
cat ~/backups/pms_db_<TIMESTAMP>.sql | docker exec -i pms-db psql -U pms_user -d pms_db
```
