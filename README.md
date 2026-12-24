# Project Management System API (PMS)

API RESTful modular para la gestión de **Usuarios**, **Proyectos** y **Tareas** construida con **Node.js v20 LTS** y **TypeScript en modo estricto**.  
Organizada bajo el patrón **Package by Component**, con enrutador centralizado versionado (`/api/v1`), validación estricta con **Zod** (mitigación OWASP API3:2023), manejo de errores bajo **IETF RFC 7807**, observabilidad mediante `requestLogger`, documentación interactiva **OpenAPI 3.0 / Swagger UI** y protocolo completo de **Apagado Seguro (*Graceful Shutdown*)**.

---

## Características Principales

- **Arquitectura Modular por Componentes (*Package by Component*)**: Cada dominio (`users`, `projects`, `tasks`) agrupa sus rutas, controladores, servicios, DTOs y repositorios en `src/components/<dominio>/` y expone únicamente un archivo `index.ts` público que encapsula sus clases internas.
- **Enrutador Centralizado y Versionado (`/api/v1`)**: `src/api.router.ts` monta estrictamente los submódulos `/api/v1/users`, `/api/v1/projects` y `/api/v1/tasks` con soporte completo para `GET`, `POST`, `PUT` y `DELETE` (además de `PATCH /api/v1/tasks/:id/status` y rutas anidadas `/api/v1/projects/:id/tasks`).
- **Protocolo de Apagado Seguro (*Graceful Shutdown*)**: `src/main.ts` captura `SIGINT` y `SIGTERM`, deja de aceptar nuevas conexiones mediante `server.close()`, finaliza las solicitudes HTTP en curso, cierra el pool de conexiones en `src/core/database/`, registra un temporizador de seguridad de 10 segundos con `.unref()` (`process.exit(1)` ante bloqueo) y finaliza limpiamente con `process.exit(0)`.
- **TypeScript Estricto (`"strict": true`)**: Cero usos de `any` implícito o explícito; compilación limpia a `dist/`.
- **Validación Zod `.strict()` (OWASP API3:2023)**: Rechaza campos no autorizados (*Mass Assignment*) en `body`, `query` y `params`.
- **Errores IETF RFC 7807**: Respuestas `application/problem+json` homogéneas con `type`, `title`, `status`, `detail`, `instance` y `errors`.
- **Swagger UI Operativo**: Disponible en `http://localhost:3000/api-docs` y especificación JSON en `/api-docs.json`.

---

## Estructura de Directorios

```text
pms-api/
├── src/
│   ├── components/                  # Dominios encapsulados (Package by Component)
│   │   ├── users/
│   │   │   ├── users.routes.ts
│   │   │   ├── users.controller.ts
│   │   │   ├── users.service.ts
│   │   │   ├── users.dto.ts
│   │   │   ├── users.repository.ts
│   │   │   └── index.ts             # Punto de entrada público del componente
│   │   ├── projects/
│   │   │   ├── projects.routes.ts
│   │   │   ├── projects.controller.ts
│   │   │   ├── projects.service.ts
│   │   │   ├── projects.dto.ts
│   │   │   ├── projects.repository.ts
│   │   │   └── index.ts             # Punto de entrada público del componente
│   │   └── tasks/
│   │       ├── tasks.routes.ts
│   │       ├── tasks.controller.ts
│   │       ├── tasks.service.ts
│   │       ├── tasks.dto.ts
│   │       ├── tasks.repository.ts
│   │       └── index.ts             # Punto de entrada público del componente
│   ├── core/                        # Infraestructura transversal
│   │   ├── config/                  # Configuración tipada de entorno y puertos
│   │   ├── database/                # Simulación de ciclo de vida del pool de BD
│   │   ├── docs/                    # Especificación OpenAPI 3.0.3 (Swagger)
│   │   ├── errors/                  # AppError, NotFoundError, ConflictError, RFC 7807
│   │   ├── middlewares/             # requestLogger, validateRequest, notFound, errorHandler
│   │   └── validation/              # Esquemas compartidos de fecha ISO y paginación
│   ├── api.router.ts                # Enrutador global versionado (/api/v1)
│   ├── server.ts                    # Fábrica de aplicación Express y middlewares globales
│   └── main.ts                      # Punto de entrada y protocolo Graceful Shutdown
├── tests/
│   └── api.test.ts                  # Pruebas de integración, CRUD y Graceful Shutdown
├── .env.example
├── package.json
└── tsconfig.json
```

---

## Endpoints RESTful (`/api/v1`)

### Módulo de Usuarios (`/api/v1/users`)
| Método | Ruta | Descripción |
| :--- | :--- | :--- |
| `POST` | `/api/v1/users` | Crea un usuario (`username`, `email`, `password` hasheada con `scrypt`, `roleId`). Devuelve `201 Created` sin exponer contraseña. |
| `GET` | `/api/v1/users` | Lista usuarios activos con paginación (`?page=1&limit=10`). |
| `GET` | `/api/v1/users/:id` | Obtiene el detalle de un usuario activo (`404` si no existe). |
| `PUT` | `/api/v1/users/:id` | Actualización completa del usuario previa validación DTO estricta. |
| `DELETE` | `/api/v1/users/:id` | Eliminación lógica (*Soft Delete*, `isActive: false`). |

### Módulo de Proyectos (`/api/v1/projects`)
| Método | Ruta | Descripción |
| :--- | :--- | :--- |
| `POST` | `/api/v1/projects` | Crea un proyecto validando título (mín. 5 chars), presupuesto (`> 0`) y fecha de entrega. Devuelve `201 Created`. |
| `GET` | `/api/v1/projects` | Lista proyectos activos con paginación (`?page=1&limit=10`) y metadatos de páginas. |
| `GET` | `/api/v1/projects/:id` | Obtiene el detalle del proyecto y sus tareas asociadas (`404` si no existe). |
| `PUT` | `/api/v1/projects/:id` | Actualización completa del proyecto previa validación DTO estricta. |
| `DELETE` | `/api/v1/projects/:id` | Eliminación lógica (*Soft Delete*, `isActive: false`). |
| `POST` | `/api/v1/projects/:id/tasks` | Crea una tarea vinculada al proyecto `:id`. |
| `GET` | `/api/v1/projects/:id/tasks` | Retorna tareas del proyecto con filtro opcional `?status=TODO\|IN_PROGRESS\|COMPLETED`. |

### Módulo de Tareas (`/api/v1/tasks`)
| Método | Ruta | Descripción |
| :--- | :--- | :--- |
| `POST` | `/api/v1/tasks` | Crea una tarea indicando `projectId`, `title`, `description` y `priority` (`LOW`, `MEDIUM`, `HIGH`). |
| `GET` | `/api/v1/tasks` | Lista tareas activas con paginación y filtros opcionales (`projectId`, `status`, `priority`). |
| `GET` | `/api/v1/tasks/:id` | Obtiene una tarea activa por ID (`404` si no existe). |
| `PUT` | `/api/v1/tasks/:id` | Actualización completa de la tarea previa validación DTO estricta. |
| `PATCH` | `/api/v1/tasks/:id/status` | Actualización atómica del estado (`TODO`, `IN_PROGRESS`, `COMPLETED`). |
| `DELETE` | `/api/v1/tasks/:id` | Eliminación lógica (*Soft Delete*, `isActive: false`). |

### Infraestructura y Documentación
- `GET /ping` — Liveness check (`pong`).
- `GET /health` — Estado del servidor y del pool de base de datos (`200` activo / `503` durante apagado).
- `GET /api-docs` — Documentación interactiva **Swagger UI**.
- `GET /api-docs.json` — Especificación OpenAPI 3.0.3 en formato JSON.

---

## Instalación y Ejecución

1. **Instalar dependencias:**
   ```bash
   npm install
   ```

2. **Configurar variables de entorno (opcional):**
   ```bash
   cp .env.example .env
   ```

3. **Ejecutar en desarrollo (con recarga automática):**
   ```bash
   npm run dev
   ```

4. **Compilar a `dist/` y ejecutar en producción:**
   ```bash
   npm run build
   npm start
   ```

5. **Verificación de tipos estrictos y pruebas automatizadas:**
   ```bash
   npm run typecheck
   npm test
   ```

---

## Prueba del Protocolo de Apagado Seguro (*Graceful Shutdown*)

Al iniciar el servidor (`npm start` o `npm run dev`) y enviar `Ctrl+C` (`SIGINT`) o `kill -TERM <pid>` (`SIGTERM`), la consola mostrará la secuencia ordenada de cierre:

```text
[Shutdown] Received SIGTERM. Initiating graceful shutdown protocol (timeout=10000ms)...
[Shutdown] Stopping HTTP server from accepting new connections...
[Shutdown] All active HTTP requests completed and HTTP server closed.
[Database] Draining and closing 10 pooled connection(s) for 'pms_in_memory'...
[Database] All database connections closed cleanly.
[Shutdown] Graceful shutdown completed successfully. Exiting with code 0.
```

Si alguna conexión permanece bloqueada más allá de los 10 segundos configurados (`SHUTDOWN_TIMEOUT_MS`), el temporizador de seguridad con `.unref()` fuerza la salida con código `1`.
