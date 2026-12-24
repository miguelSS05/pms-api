# Project Management System API (PMS) — Hito 1 (`v1.0.0`)

API RESTful para la gestión de **Proyectos** y **Tareas** construida con **Node.js v20 LTS** y **TypeScript en modo estricto**.  
En este primer hito (`v1.0.0`) la persistencia opera **en memoria** (sin dependencia de PostgreSQL todavía), consolidando la arquitectura modular en capas, validación estricta con **Zod** (mitigación OWASP API3:2023), manejo de errores bajo **IETF RFC 7807** y documentación interactiva en **OpenAPI 3.0 / Swagger UI**.

---

## Características Principales

- **TypeScript Estricto (`"strict": true`)**: Cero usos de `any` implícito o explícito; transpilación limpia a `dist/`.
- **Arquitectura en Capas**: Separación física en `routes/`, `controllers/`, `services/` y `dtos/` (junto con `entities/`, `repositories/`, `errors/`, `middlewares/` y `docs/`). La capa de servicios es completamente pura y agnóstica de Express.
- **Validación con Zod y Protección contra Mass Assignment (OWASP API3:2023)**: Todos los esquemas de entrada (`body`, `query` y `params`) aplican `.strict()`, rechazando cualquier campo no autorizado.
- **Manejo de Errores IETF RFC 7807**: Todas las respuestas de error usan `Content-Type: application/problem+json` con la estructura homogénea `type`, `title`, `status`, `detail` e `instance` (y `errors` en fallos de validación).
- **Documentación OpenAPI 3.0 / Swagger UI**: Disponible interactivamente en `http://localhost:3000/api-docs` (y especificación JSON en `/api-docs.json`).
- **Apagado Seguro (*Graceful Shutdown*)**: Manejo limpio de señales `SIGINT` y `SIGTERM`.

---

## Arquitectura del Proyecto

```text
pms-api/
├── src/
│   ├── routes/                  # Definición de rutas HTTP y enlace de validadores
│   │   ├── index.ts
│   │   ├── project.routes.ts
│   │   └── task.routes.ts
│   ├── controllers/             # Adaptadores HTTP (Express Request/Response)
│   │   ├── project.controller.ts
│   │   └── task.controller.ts
│   ├── services/                # Lógica de negocio pura (100% agnóstica de Express)
│   │   ├── project.service.ts
│   │   └── task.service.ts
│   ├── dtos/                    # Esquemas Zod con .strict() y tipos inferidos
│   │   ├── date.schema.ts
│   │   ├── pagination.dto.ts
│   │   ├── project.dto.ts
│   │   └── task.dto.ts
│   ├── entities/                # Entidades de dominio (Proyecto y Tarea)
│   │   ├── project.entity.ts
│   │   └── task.entity.ts
│   ├── repositories/            # Almacenamiento en memoria desacoplado
│   │   └── in-memory.store.ts
│   ├── errors/                  # Excepciones de dominio y constructor RFC 7807
│   │   ├── app.error.ts
│   │   └── rfc7807.ts
│   ├── middlewares/             # Validación Zod, 404 y manejador global RFC 7807
│   │   ├── error-handler.middleware.ts
│   │   ├── not-found.middleware.ts
│   │   └── validate.middleware.ts
│   ├── docs/                    # Especificación OpenAPI 3.0.3
│   │   └── swagger.ts
│   ├── app.ts                   # Fábrica de la aplicación Express
│   └── server.ts                # Punto de entrada HTTP + Graceful Shutdown
├── tests/
│   └── api.test.ts              # Pruebas unitarias y de integración (node:test)
├── .env.example
├── package.json
└── tsconfig.json
```

> **Nota sobre ejecución de proceso único**: Para el Hito 1 con almacenamiento en memoria, `src/server.ts` se ejecuta en un único proceso para garantizar consistencia de estado entre peticiones. El módulo `cluster` se habilitará cuando se integre persistencia externa (PostgreSQL/Redis) en hitos posteriores.

---

## Modelo de Entidades (Base Capítulo 4)

### Entidad `Project`
| Campo | Tipo | Descripción |
| :--- | :--- | :--- |
| `id` | `string` (UUID) | Identificador único del proyecto |
| `title` | `string` | Título del proyecto (mín. 5 caracteres, máx. 100) |
| `description` | `string \| null` | Descripción detallada (opcional, máx. 500) |
| `budget` | `number` | Presupuesto asignado (`> 0`) |
| `startDate` | `string \| null` | Fecha programada de inicio en formato ISO 8601 (opcional) |
| `dueDate` | `string` | Fecha de entrega en formato ISO 8601 (obligatoria, `>= startDate`) |
| `userIds` | `string[]` | Lista de IDs de usuarios asignados al proyecto |
| `isActive` | `boolean` | Estado lógico del proyecto (`false` tras *Soft Delete*) |
| `createdAt` | `string` | Timestamp ISO 8601 de creación |
| `updatedAt` | `string` | Timestamp ISO 8601 de última modificación |

### Entidad `Task`
| Campo | Tipo | Descripción |
| :--- | :--- | :--- |
| `id` | `string` (UUID) | Identificador único de la tarea |
| `projectId` | `string` (UUID) | Referencia al proyecto propietario |
| `title` | `string` | Título de la tarea (mín. 3 caracteres, máx. 100) |
| `description` | `string` | Descripción de la tarea (obligatoria, máx. 500) |
| `priority` | `'LOW' \| 'MEDIUM' \| 'HIGH'` | Nivel de prioridad |
| `status` | `'TODO' \| 'IN_PROGRESS' \| 'COMPLETED'` | Estado actual (inicia siempre en `TODO`) |
| `userId` | `string \| null` | Usuario responsable asignado (opcional) |
| `estimatedStartTime` | `string \| null` | Fecha estimada de inicio (opcional) |
| `estimatedEndTime` | `string \| null` | Fecha estimada de fin (opcional) |
| `actualStartTime` | `string \| null` | Timestamp real de inicio (se registra al pasar a `IN_PROGRESS`) |
| `actualEndTime` | `string \| null` | Timestamp real de cierre (se registra al pasar a `COMPLETED`) |
| `supportedFiles` | `string \| null` | Referencia a archivos de soporte (opcional) |
| `createdAt` | `string` | Timestamp ISO 8601 de creación |
| `updatedAt` | `string` | Timestamp ISO 8601 de última modificación |

---

## Endpoints RESTful (`/api/v1`)

| Método | Ruta | Descripción | Código de Éxito |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/projects` | Crea un proyecto validando título (mín. 5 chars), presupuesto (`> 0`) y fecha de entrega. | `201 Created` |
| `GET` | `/api/v1/projects` | Lista proyectos activos con paginación (`?page=1&limit=10`) y metadatos de páginas. | `200 OK` |
| `GET` | `/api/v1/projects/:id` | Obtiene el detalle del proyecto y la lista de tareas asociadas. Devuelve `404` si no existe. | `200 OK` |
| `PUT` | `/api/v1/projects/:id` | Actualización completa de las propiedades del proyecto previa validación DTO estricta. | `200 OK` |
| `DELETE` | `/api/v1/projects/:id` | Eliminación lógica (*Soft Delete*) marcando `isActive: false`. | `200 OK` |
| `POST` | `/api/v1/projects/:id/tasks` | Crea una tarea vinculada al proyecto validando título, descripción y prioridad (`LOW`, `MEDIUM`, `HIGH`). | `201 Created` |
| `GET` | `/api/v1/projects/:id/tasks` | Retorna las tareas del proyecto con filtro opcional por estado (`?status=TODO\|IN_PROGRESS\|COMPLETED`). | `200 OK` |
| `PATCH` | `/api/v1/tasks/:id/status` | Actualización atómica del estado de la tarea (`TODO`, `IN_PROGRESS`, `COMPLETED`). | `200 OK` |

---

## Requisitos Previos

- **Node.js v20 LTS** (`>= 20.0.0`)
- **npm** (`>= 10.0.0`)

---

## Instalación y Ejecución

1. **Clonar el repositorio e instalar dependencias:**
   ```bash
   git clone git@github.com:miguelSS05/pms-api.git
   cd pms-api
   npm install
   ```

2. **Configurar variables de entorno (opcional):**
   ```bash
   cp .env.example .env
   ```
   Por defecto el servidor escucha en el puerto `3000`.

3. **Ejecutar en modo desarrollo (recarga automática):**
   ```bash
   npm run dev
   ```

4. **Compilar TypeScript a `dist/` y ejecutar en producción:**
   ```bash
   npm run build
   npm start
   ```

5. **Verificar tipos estrictos y ejecutar pruebas automatizadas:**
   ```bash
   npm run typecheck
   npm test
   ```

---

## Documentación Interactiva (Swagger UI)

Con el servidor activo, abre en tu navegador:

- **Swagger UI:** [http://localhost:3000/api-docs](http://localhost:3000/api-docs)
- **Esquema OpenAPI 3.0 JSON:** [http://localhost:3000/api-docs.json](http://localhost:3000/api-docs.json)
- **Healthcheck:** [http://localhost:3000/ping](http://localhost:3000/ping)

---

## Ejemplos Rápidos con `curl`

### Crear un proyecto
```bash
curl -X POST http://localhost:3000/api/v1/projects \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Plataforma PMS",
    "description": "Sistema de gestión de proyectos y tareas",
    "budget": 25000,
    "startDate": "2026-01-15",
    "dueDate": "2026-06-30",
    "userIds": ["user-001"]
  }'
```

### Ejemplo de error RFC 7807 (Mass Assignment rechazado)
```bash
curl -X POST http://localhost:3000/api/v1/projects \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Proyecto Prueba",
    "budget": 1000,
    "dueDate": "2026-12-31",
    "isActive": false
  }'
```

Respuesta (`400 Bad Request`, `Content-Type: application/problem+json`):
```json
{
  "type": "https://api.pms.local/errors/validation-error",
  "title": "Validation Error",
  "status": 400,
  "detail": "Request validation failed. Review the errors array for invalid or unauthorized fields.",
  "instance": "/api/v1/projects",
  "errors": [
    {
      "field": "isActive",
      "code": "unrecognized_key",
      "message": "Field 'isActive' is not allowed (strict schema / Mass Assignment protection)"
    }
  ]
}
```

---

## Control de Versiones

Este repositorio sigue la especificación **Conventional Commits** (`chore(...)`, `feat(...)`, `test(...)`, `docs(...)`) y publica el Hito 1 bajo el tag anotado **`v1.0.0`**.
