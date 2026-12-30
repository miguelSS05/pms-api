# PMS API — Patient & Project Management System (`v5.0.0-pms-production-ready`)

![Node.js](https://img.shields.io/badge/Node.js-20.x%20LTS-339933?logo=node.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7%20Strict-3178C6?logo=typescript&logoColor=white)
![Coverage](https://img.shields.io/badge/Coverage-%E2%89%A580%25%20c8-brightgreen)
![Docker](https://img.shields.io/badge/Docker-Multi--Stage%20Alpine-2496ED?logo=docker&logoColor=white)
![AWS EC2](https://img.shields.io/badge/Cloud-AWS%20EC2-FF9900?logo=amazon-aws&logoColor=white)
![Release](https://img.shields.io/badge/Release-v5.0.0--pms--production--ready-1B365D)

Backend RESTful y de eventos en tiempo real de grado productivo construido con **Node.js 20 LTS**, **TypeScript Estricto** (`"strict": true`, cero usos de `any`), **Clean Architecture**, **PostgreSQL 16 (TypeORM)**, **Redis 7 (AOF, BullMQ y Rate Limiting OWASP API4)**, **WebSockets (RFC 6455)** con *Heartbeat* cada 30 s, **Winston JSON Logger**, **PM2 Cluster Mode**, **OpenAPI 3.0 / Swagger UI** y **CI/CD automatizado en GitHub Actions**.

---

## 1. Arquitectura del Sistema (Diagrama C4 — Contenedores)

```mermaid
flowchart TB
    Client["Clientes Web / Postman / Mobile"] -->|HTTP REST :3000| API
    Client <-->|WebSocket RFC 6455 /ws/notifications| WS

    subgraph AWS["AWS EC2 (Ubuntu LTS · Docker Engine 26+ · Red Bridge pms-network)"]
        subgraph APP["pms-api (pms-backend:v5.0.0 · Node.js 20 Alpine · USER node)"]
            API["Express Pipeline\nHelmet -> CORS -> rate-limit-redis -> JWT -> RBAC -> Zod"]
            WS["WebSocketGateway (Singleton)\n/ws/notifications · Heartbeat 30s · Broadcasting"]
            CLEAN["Clean Architecture Core\ndomain/ -> application/ -> infrastructure/ -> presentation/"]
            OBS["Observabilidad\nGET /api/v1/health (Liveness/Readiness) · Winston JSON · /api/docs"]
            API --> CLEAN
            CLEAN --> WS
        end

        DB[("pms-db\nPostgreSQL 16 Alpine\nVolumen: postgres_pms_data")]
        REDIS[("pms-cache\nRedis 7 Alpine (AOF)\nVolumen: redis_pms_data")]

        APP -->|TypeORM / SQL| DB
        APP -->|Cache AOF / BullMQ / RateLimit| REDIS
    end
```

### Arquitectura Limpia (Clean Architecture — Capas y Dependencias UML)

```mermaid
classDiagram
    class Presentation_HTTP {
      +clinical-appointments.routes.ts
      +Zod .strict() DTO Validation
      +JWT & RBAC Middlewares
    }
    class Application_UseCases {
      +AdmitPatientUseCase
      +ScheduleAppointmentUseCase
    }
    class Domain_Pure {
      +ClinicalPatient
      +ClinicalAppointment
      +ClinicalPatientRepositoryPort
      +ClinicalAppointmentRepositoryPort
      +RealtimeNotifierPort
    }
    class Infrastructure_Adapters {
      +InMemoryClinicalPatientRepository
      +InMemoryClinicalAppointmentRepository
      +WebSocketRealtimeNotifierAdapter
    }

    Presentation_HTTP --> Application_UseCases
    Application_UseCases --> Domain_Pure
    Infrastructure_Adapters ..|> Domain_Pure : implements ports
```

```text
src/
├── domain/                 # Entidades puras, invariantes, errores y puertos (0 dependencias externas)
├── application/            # Casos de uso puros (AdmitPatientUseCase, ScheduleAppointmentUseCase)
├── infrastructure/         # Adaptadores de persistencia y notificador WebSocket
├── presentation/           # Controladores y rutas Express (/api/v1/appointments)
├── gateways/               # WebSocketGateway Singleton (/ws/notifications, Heartbeat 30s)
├── components/             # Módulos cohesivos (auth, patients, bookings, rooms, guests, health, users...)
├── middlewares/            # JWT HS256, RBAC comodines, Helmet/CORS, rate-limit-redis, Zod 422
├── queues/ & workers/      # BullMQ (emailQueue, reportsQueue, DLQ) y Nodemailer Ethereal
├── utils/                  # Logger estructurado JSON con Winston (logs/error.log, logs/combined.log)
└── server.ts               # http.createServer(app) + WebSocketGateway + Graceful Shutdown
```

---

## 2. Catálogo de Endpoints, WebSockets y Documentación

| Recurso / Canal | Ruta | Descripción |
| :--- | :--- | :--- |
| **Swagger UI (OpenAPI 3.0)** | `GET /api/docs` | Documentación interactiva con botón *Authorize* (`bearerAuth` JWT) |
| **Healthcheck (Liveness + Readiness)** | `GET /api/v1/health` | Verifica Event Loop lag, `SELECT 1` PostgreSQL y `PING` Redis (`200` / `503`) |
| **Autenticación JWT (`HS256`)** | `POST /api/v1/auth/login`, `/register`, `/api/users/login` | Emisión de Bearer JWT, bcrypt (10 rondas) y Rate Limit OWASP API4 |
| **Pacientes (PostgreSQL + Redis AOF)** | `POST/GET /api/v1/patients` | Persistencia transaccional, caché AOF y broadcast `patient_admitted` |
| **Citas Clínicas (Clean Architecture)** | `POST/GET /api/v1/appointments`, `PATCH /:id/cancel` | Agendamiento con triage objetivo, control de traslapes y broadcast `appointment_scheduled` |
| **Habitaciones, Reservas y Huéspedes** | `/api/v1/rooms`, `/api/v2/rooms`, `/api/v1/bookings`, `/api/v1/guests` | Controles HATEOAS (Richardson Nivel 3) y cabeceras RFC 8594 |
| **Canal WebSocket (RFC 6455)** | `ws://<HOST>:3000/ws/notifications` | Notificaciones en tiempo real con Heartbeat `ping`/`pong` cada 30 s |
| **Observabilidad de Colas** | `GET /api/admin/queues` | Panel Bull-Board protegido (JWT ADMIN o HTTP Basic) |

---

## 3. Configuración Local y Variables de Entorno

Copie la plantilla segura [`.env.example`](.env.example) (sin secretos reales):

```bash
cp .env.example .env
npm ci
npm run build
DB_ENGINE=in-memory QUEUES_ENABLED=false npm run dev
```

---

## 4. Calidad, Cobertura (≥80%), Linter y CI/CD

| Comando | Descripción |
| :--- | :--- |
| `npm run lint` | Verifica `tsc --noEmit`, cero `any` explícitos, higiene de seguridad y `ecosystem.config.js` |
| `npm run build` | Compilación estricta de TypeScript hacia `dist/` |
| `npm test` | Ejecuta la suite completa unitaria y de integración con Mocha + Chai + Sinon + Supertest |
| `npm run test:cov` | Ejecuta pruebas con compuerta estricta `c8` (**≥80%** en líneas, branches y funciones) y genera `coverage/index.html` |
| `npx pm2 start ecosystem.config.js` | Inicia el backend en modo clúster (`instances: 'max'`, `max_memory_restart: '350M'`) |

El pipeline automatizado en [`.github/workflows/ci.yml`](.github/workflows/ci.yml) valida en cada `push`, `pull_request` y etiqueta `v*`: `npm ci`, auditoría **GitLeaks**, `npm run lint`, `tsc --noEmit`, `npm run build`, `npm run test:cov` contra contenedores efímeros de PostgreSQL 16 y Redis 7, y build de la imagen Docker multi-stage verificando ejecución no-root (`USER node`).

---

## 5. Despliegue Productivo en Docker y AWS EC2

Consulte el manual operativo completo en [`DEPLOYMENT.md`](DEPLOYMENT.md). Para levantar el stack productivo multi-stage con `docker-compose.prod.yml`:

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production up --build -d
docker compose -f docker-compose.prod.yml ps
curl -s http://<IP_O_DNS_EC2>:3000/api/v1/health
```

- **Instancia AWS EC2 en vivo:** `http://34.228.70.63:3000` (`ec2-34-228-70-63.compute-1.amazonaws.com`)
- **Swagger UI:** `http://34.228.70.63:3000/api/docs`
- **WebSocket:** `ws://34.228.70.63:3000/ws/notifications`
