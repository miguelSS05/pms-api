import { JsonObject } from 'swagger-ui-express';

export const openApiSpec: JsonObject = {
  openapi: '3.0.3',
  info: {
    title: 'Project Management System (PMS) API',
    version: '1.1.0',
    description:
      'Modular Package-by-Component RESTful API for managing Users, Projects, and Tasks under /api/v1. Features strict TypeScript, Zod .strict() validation (OWASP API3:2023 Mass Assignment protection), IETF RFC 7807 Problem Details errors, request logging, and Graceful Shutdown.',
  },
  servers: [
    {
      url: 'http://localhost:3000',
      description: 'Local development server',
    },
  ],
  tags: [
    {
      name: 'Auth',
      description: 'User registration and rate-limited JWT login (/api/v1/auth)',
    },
    {
      name: 'Users',
      description: 'CRUD operations and soft delete for Users (/api/v1/users)',
    },
    {
      name: 'Rooms',
      description: 'RBAC-protected Room management and status updates (/api/v1/rooms)',
    },
    {
      name: 'Reservations',
      description: 'RBAC & strict date-validated Reservations (/api/v1/reservations)',
    },
    {
      name: 'Projects',
      description: 'CRUD operations and soft delete for Projects (/api/v1/projects)',
    },
    {
      name: 'Tasks',
      description: 'Full CRUD, filtering, and atomic status updates for Tasks (/api/v1/tasks)',
    },
    {
      name: 'Health',
      description: 'Service liveness and readiness endpoints',
    },
  ],
  paths: {
    '/ping': {
      get: {
        tags: ['Health'],
        summary: 'Health check ping',
        responses: {
          '200': {
            description: 'Server is alive',
            content: {
              'text/plain': {
                schema: { type: 'string', example: 'pong' },
              },
            },
          },
        },
      },
    },
    '/health': {
      get: {
        tags: ['Health'],
        summary: 'Server and database pool status',
        responses: {
          '200': {
            description: 'Health summary',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'ok' },
                    database: {
                      type: 'object',
                      properties: {
                        engine: { type: 'string', example: 'in-memory' },
                        name: { type: 'string', example: 'pms_in_memory' },
                        connected: { type: 'boolean', example: true },
                        poolSize: { type: 'integer', example: 10 },
                        activeConnections: { type: 'integer', example: 10 },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/api/v1/auth/register': {
      post: {
        tags: ['Auth'],
        summary: 'Register a new account (RFC 5322 email + alphanumeric password >= 8)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              example: {
                firstName: 'Elena',
                lastName: 'Ruiz',
                email: 'elena.ruiz@pms.local',
                password: 'Password2026',
              },
            },
          },
        },
        responses: {
          '201': { description: 'Account registered successfully' },
          '409': { $ref: '#/components/responses/ConflictResponse' },
          '422': { $ref: '#/components/responses/UnprocessableEntityResponse' },
        },
      },
    },
    '/api/v1/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Authenticate and receive HS256 JWT (max 5 attempts / 15 min per IP)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              example: {
                email: 'admin@uas.edu.mx',
                password: 'Admin123!',
              },
            },
          },
        },
        responses: {
          '200': { description: 'Authenticated with HS256 JWT' },
          '401': { $ref: '#/components/responses/UnauthorizedResponse' },
          '422': { $ref: '#/components/responses/UnprocessableEntityResponse' },
          '429': { $ref: '#/components/responses/TooManyRequestsResponse' },
        },
      },
    },
    '/api/v1/reservations': {
      post: {
        tags: ['Reservations'],
        summary: 'Create a reservation (RBAC: reservations:create, checkOutDate > checkInDate)',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              example: {
                hotelId: '550e8400-e29b-41d4-a716-446655440000',
                roomId: '550e8400-e29b-41d4-a716-446655440101',
                guestName: 'Elena Ruiz',
                guestEmail: 'elena.ruiz@pms.local',
                guestsCount: 2,
                checkInDate: '2026-07-10T15:00:00Z',
                checkOutDate: '2026-07-14T11:00:00Z',
              },
            },
          },
        },
        responses: {
          '201': { description: 'Reservation created successfully' },
          '401': { $ref: '#/components/responses/UnauthorizedResponse' },
          '403': { $ref: '#/components/responses/ForbiddenResponse' },
          '422': { $ref: '#/components/responses/UnprocessableEntityResponse' },
          '429': { $ref: '#/components/responses/TooManyRequestsResponse' },
        },
      },
    },
    '/api/v1/users': {
      post: {
        tags: ['Users'],
        summary: 'Create a new user',
        description:
          'Creates a user validating username, email, password (min 8 chars, securely hashed and never returned), and roleId. Rejects unrecognized fields.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CreateUserDto' },
              example: {
                fullname: 'Ana Morales',
                username: 'ana.morales',
                email: 'ana.morales@pms.local',
                password: 'SecurePassword123!',
                roleId: 'PROJECT_MANAGER',
              },
            },
          },
        },
        responses: {
          '201': {
            description: 'User created successfully',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/PublicUser' },
              },
            },
          },
          '400': { $ref: '#/components/responses/ValidationErrorResponse' },
          '409': { $ref: '#/components/responses/ConflictResponse' },
          '500': { $ref: '#/components/responses/InternalServerErrorResponse' },
        },
      },
      get: {
        tags: ['Users'],
        summary: 'List active users with pagination (RBAC: users:read)',
        security: [{ bearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/PageQueryParam' },
          { $ref: '#/components/parameters/LimitQueryParam' },
        ],
        responses: {
          '200': {
            description: 'Paginated list of active users',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/PaginatedUsersResponse' },
              },
            },
          },
          '400': { $ref: '#/components/responses/ValidationErrorResponse' },
          '401': { $ref: '#/components/responses/UnauthorizedResponse' },
          '403': { $ref: '#/components/responses/ForbiddenResponse' },
          '500': { $ref: '#/components/responses/InternalServerErrorResponse' },
        },
      },
    },
    '/api/v1/rooms': {
      post: {
        tags: ['Rooms'],
        summary: 'Create a new room (RBAC: rooms:create)',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CreateRoomDto' },
              example: {
                number: '101',
                type: 'DELUXE',
                floor: 1,
                capacity: 2,
                ratePerNight: 149.99,
              },
            },
          },
        },
        responses: {
          '201': {
            description: 'Room created successfully',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Room' },
              },
            },
          },
          '400': { $ref: '#/components/responses/ValidationErrorResponse' },
          '401': { $ref: '#/components/responses/UnauthorizedResponse' },
          '403': { $ref: '#/components/responses/ForbiddenResponse' },
          '409': { $ref: '#/components/responses/ConflictResponse' },
          '500': { $ref: '#/components/responses/InternalServerErrorResponse' },
        },
      },
      get: {
        tags: ['Rooms'],
        summary: 'List active rooms with pagination (RBAC: rooms:read)',
        security: [{ bearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/PageQueryParam' },
          { $ref: '#/components/parameters/LimitQueryParam' },
        ],
        responses: {
          '200': {
            description: 'Paginated list of rooms',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/PaginatedRoomsResponse' },
              },
            },
          },
          '401': { $ref: '#/components/responses/UnauthorizedResponse' },
          '403': { $ref: '#/components/responses/ForbiddenResponse' },
        },
      },
    },
    '/api/v1/rooms/{id}/status': {
      patch: {
        tags: ['Rooms'],
        summary: 'Update room operational status (RBAC: rooms:status_update)',
        security: [{ bearerAuth: [] }],
        parameters: [{ $ref: '#/components/parameters/ResourceIdParam' }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/UpdateRoomStatusDto' },
              example: { status: 'CLEANING' },
            },
          },
        },
        responses: {
          '200': {
            description: 'Room status updated successfully',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Room' },
              },
            },
          },
          '400': { $ref: '#/components/responses/ValidationErrorResponse' },
          '401': { $ref: '#/components/responses/UnauthorizedResponse' },
          '403': { $ref: '#/components/responses/ForbiddenResponse' },
          '404': { $ref: '#/components/responses/NotFoundResponse' },
        },
      },
    },
    '/api/v1/users/{id}': {
      get: {
        tags: ['Users'],
        summary: 'Get active user by ID',
        parameters: [{ $ref: '#/components/parameters/ResourceIdParam' }],
        responses: {
          '200': {
            description: 'User details',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/PublicUser' },
              },
            },
          },
          '404': { $ref: '#/components/responses/NotFoundResponse' },
          '500': { $ref: '#/components/responses/InternalServerErrorResponse' },
        },
      },
      put: {
        tags: ['Users'],
        summary: 'Full update of an active user',
        parameters: [{ $ref: '#/components/parameters/ResourceIdParam' }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/UpdateUserDto' },
              example: {
                fullname: 'Ana Morales Perez',
                username: 'ana.morales',
                email: 'ana.morales@pms.local',
                roleId: 'ADMIN',
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'User updated successfully',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/PublicUser' },
              },
            },
          },
          '400': { $ref: '#/components/responses/ValidationErrorResponse' },
          '404': { $ref: '#/components/responses/NotFoundResponse' },
          '409': { $ref: '#/components/responses/ConflictResponse' },
          '500': { $ref: '#/components/responses/InternalServerErrorResponse' },
        },
      },
      delete: {
        tags: ['Users'],
        summary: 'Soft delete a user',
        parameters: [{ $ref: '#/components/parameters/ResourceIdParam' }],
        responses: {
          '200': {
            description: 'User soft-deleted (isActive set to false)',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/PublicUser' },
              },
            },
          },
          '404': { $ref: '#/components/responses/NotFoundResponse' },
          '500': { $ref: '#/components/responses/InternalServerErrorResponse' },
        },
      },
    },
    '/api/v1/projects': {
      post: {
        tags: ['Projects'],
        summary: 'Create a new project',
        description:
          'Creates a project validating title (min 5 chars), budget (> 0), and dueDate (valid ISO 8601 date). Rejects unrecognized fields (OWASP API3:2023).',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CreateProjectDto' },
              example: {
                title: 'PMS Backend Platform',
                description: 'Core RESTful API for managing projects and team tasks.',
                budget: 25000,
                startDate: '2026-01-15',
                dueDate: '2026-06-30',
                userIds: ['user-001', 'user-002'],
              },
            },
          },
        },
        responses: {
          '201': {
            description: 'Project created successfully',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Project' },
              },
            },
          },
          '400': { $ref: '#/components/responses/ValidationErrorResponse' },
          '500': { $ref: '#/components/responses/InternalServerErrorResponse' },
        },
      },
      get: {
        tags: ['Projects'],
        summary: 'List active projects with pagination',
        parameters: [
          { $ref: '#/components/parameters/PageQueryParam' },
          { $ref: '#/components/parameters/LimitQueryParam' },
        ],
        responses: {
          '200': {
            description: 'Paginated list of active projects',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/PaginatedProjectsResponse' },
              },
            },
          },
          '400': { $ref: '#/components/responses/ValidationErrorResponse' },
          '500': { $ref: '#/components/responses/InternalServerErrorResponse' },
        },
      },
    },
    '/api/v1/projects/{id}': {
      get: {
        tags: ['Projects'],
        summary: 'Get project details and associated tasks',
        parameters: [{ $ref: '#/components/parameters/ResourceIdParam' }],
        responses: {
          '200': {
            description: 'Project details with associated tasks',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ProjectWithTasks' },
              },
            },
          },
          '404': { $ref: '#/components/responses/NotFoundResponse' },
          '500': { $ref: '#/components/responses/InternalServerErrorResponse' },
        },
      },
      put: {
        tags: ['Projects'],
        summary: 'Full update of a project',
        parameters: [{ $ref: '#/components/parameters/ResourceIdParam' }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/UpdateProjectDto' },
              example: {
                title: 'PMS Backend Platform v2',
                description: 'Updated scope including modular architecture.',
                budget: 35000,
                startDate: '2026-01-15',
                dueDate: '2026-09-30',
                userIds: ['user-001', 'user-003'],
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'Project updated successfully',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Project' },
              },
            },
          },
          '400': { $ref: '#/components/responses/ValidationErrorResponse' },
          '404': { $ref: '#/components/responses/NotFoundResponse' },
          '500': { $ref: '#/components/responses/InternalServerErrorResponse' },
        },
      },
      delete: {
        tags: ['Projects'],
        summary: 'Soft delete a project',
        parameters: [{ $ref: '#/components/parameters/ResourceIdParam' }],
        responses: {
          '200': {
            description: 'Project soft-deleted (isActive set to false)',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Project' },
              },
            },
          },
          '404': { $ref: '#/components/responses/NotFoundResponse' },
          '500': { $ref: '#/components/responses/InternalServerErrorResponse' },
        },
      },
    },
    '/api/v1/projects/{id}/tasks': {
      post: {
        tags: ['Tasks'],
        summary: 'Create a task linked to a project (nested route)',
        parameters: [{ $ref: '#/components/parameters/ResourceIdParam' }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CreateProjectTaskDto' },
              example: {
                title: 'Implement RFC 7807 middleware',
                description: 'Standardize all error payloads under application/problem+json.',
                priority: 'HIGH',
                userId: 'user-001',
              },
            },
          },
        },
        responses: {
          '201': {
            description: 'Task created successfully',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Task' },
              },
            },
          },
          '400': { $ref: '#/components/responses/ValidationErrorResponse' },
          '404': { $ref: '#/components/responses/NotFoundResponse' },
          '500': { $ref: '#/components/responses/InternalServerErrorResponse' },
        },
      },
      get: {
        tags: ['Tasks'],
        summary: 'List tasks belonging to a project',
        parameters: [
          { $ref: '#/components/parameters/ResourceIdParam' },
          {
            name: 'status',
            in: 'query',
            required: false,
            description: 'Filter tasks by status',
            schema: { $ref: '#/components/schemas/TaskStatus' },
          },
        ],
        responses: {
          '200': {
            description: 'List of project tasks',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ProjectTaskListResponse' },
              },
            },
          },
          '400': { $ref: '#/components/responses/ValidationErrorResponse' },
          '404': { $ref: '#/components/responses/NotFoundResponse' },
          '500': { $ref: '#/components/responses/InternalServerErrorResponse' },
        },
      },
    },
    '/api/v1/tasks': {
      post: {
        tags: ['Tasks'],
        summary: 'Create a task directly under /api/v1/tasks',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CreateTaskDto' },
              example: {
                projectId: '00000000-0000-4000-8000-000000000001',
                title: 'Configure graceful shutdown',
                description: 'Handle SIGINT and SIGTERM with a 10s safety timer.',
                priority: 'HIGH',
              },
            },
          },
        },
        responses: {
          '201': {
            description: 'Task created successfully',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Task' },
              },
            },
          },
          '400': { $ref: '#/components/responses/ValidationErrorResponse' },
          '404': { $ref: '#/components/responses/NotFoundResponse' },
          '500': { $ref: '#/components/responses/InternalServerErrorResponse' },
        },
      },
      get: {
        tags: ['Tasks'],
        summary: 'List active tasks with pagination and filters',
        parameters: [
          { $ref: '#/components/parameters/PageQueryParam' },
          { $ref: '#/components/parameters/LimitQueryParam' },
          {
            name: 'projectId',
            in: 'query',
            required: false,
            schema: { type: 'string' },
          },
          {
            name: 'status',
            in: 'query',
            required: false,
            schema: { $ref: '#/components/schemas/TaskStatus' },
          },
          {
            name: 'priority',
            in: 'query',
            required: false,
            schema: { $ref: '#/components/schemas/TaskPriority' },
          },
        ],
        responses: {
          '200': {
            description: 'Paginated list of active tasks',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/PaginatedTasksResponse' },
              },
            },
          },
          '400': { $ref: '#/components/responses/ValidationErrorResponse' },
          '404': { $ref: '#/components/responses/NotFoundResponse' },
          '500': { $ref: '#/components/responses/InternalServerErrorResponse' },
        },
      },
    },
    '/api/v1/tasks/{id}': {
      get: {
        tags: ['Tasks'],
        summary: 'Get active task by ID',
        parameters: [{ $ref: '#/components/parameters/ResourceIdParam' }],
        responses: {
          '200': {
            description: 'Task details',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Task' },
              },
            },
          },
          '404': { $ref: '#/components/responses/NotFoundResponse' },
          '500': { $ref: '#/components/responses/InternalServerErrorResponse' },
        },
      },
      put: {
        tags: ['Tasks'],
        summary: 'Full update of an active task',
        parameters: [{ $ref: '#/components/parameters/ResourceIdParam' }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/UpdateTaskDto' },
              example: {
                title: 'Configure graceful shutdown v2',
                description: 'Handle SIGINT and SIGTERM and drain DB pool cleanly.',
                priority: 'MEDIUM',
                status: 'IN_PROGRESS',
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'Task updated successfully',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Task' },
              },
            },
          },
          '400': { $ref: '#/components/responses/ValidationErrorResponse' },
          '404': { $ref: '#/components/responses/NotFoundResponse' },
          '500': { $ref: '#/components/responses/InternalServerErrorResponse' },
        },
      },
      delete: {
        tags: ['Tasks'],
        summary: 'Soft delete a task',
        parameters: [{ $ref: '#/components/parameters/ResourceIdParam' }],
        responses: {
          '200': {
            description: 'Task soft-deleted (isActive set to false)',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Task' },
              },
            },
          },
          '404': { $ref: '#/components/responses/NotFoundResponse' },
          '500': { $ref: '#/components/responses/InternalServerErrorResponse' },
        },
      },
    },
    '/api/v1/tasks/{id}/status': {
      patch: {
        tags: ['Tasks'],
        summary: 'Atomically update a task status',
        parameters: [{ $ref: '#/components/parameters/ResourceIdParam' }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/UpdateTaskStatusDto' },
              example: {
                status: 'IN_PROGRESS',
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'Task status updated successfully',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Task' },
              },
            },
          },
          '400': { $ref: '#/components/responses/ValidationErrorResponse' },
          '404': { $ref: '#/components/responses/NotFoundResponse' },
          '500': { $ref: '#/components/responses/InternalServerErrorResponse' },
        },
      },
    },
  },
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
    },
    parameters: {
      ResourceIdParam: {
        name: 'id',
        in: 'path',
        required: true,
        description: 'Unique identifier (UUID) of the resource',
        schema: { type: 'string' },
      },
      PageQueryParam: {
        name: 'page',
        in: 'query',
        required: false,
        description: 'Page number (1-indexed)',
        schema: { type: 'integer', minimum: 1, default: 1 },
      },
      LimitQueryParam: {
        name: 'limit',
        in: 'query',
        required: false,
        description: 'Items per page (1-100)',
        schema: { type: 'integer', minimum: 1, maximum: 100, default: 10 },
      },
    },
    schemas: {
      RoomStatus: {
        type: 'string',
        enum: ['AVAILABLE', 'OCCUPIED', 'MAINTENANCE'],
      },
      RoomType: {
        type: 'string',
        enum: ['STANDARD', 'DELUXE', 'SUITE', 'CONFERENCE'],
      },
      CreateRoomDto: {
        type: 'object',
        additionalProperties: false,
        required: ['hotelId', 'number', 'type', 'floor', 'capacity', 'pricePerNight'],
        properties: {
          hotelId: { type: 'string', format: 'uuid' },
          number: { type: 'string', minLength: 1, maxLength: 20 },
          type: { $ref: '#/components/schemas/RoomType' },
          floor: { type: 'integer', minimum: 0 },
          capacity: { type: 'integer', minimum: 1 },
          pricePerNight: { type: 'number', exclusiveMinimum: 0 },
          status: { $ref: '#/components/schemas/RoomStatus' },
        },
      },
      UpdateRoomStatusDto: {
        type: 'object',
        additionalProperties: false,
        required: ['status'],
        properties: {
          status: { $ref: '#/components/schemas/RoomStatus' },
        },
      },
      Room: {
        type: 'object',
        required: [
          'id',
          'number',
          'type',
          'floor',
          'capacity',
          'ratePerNight',
          'status',
          'updatedBy',
          'isActive',
          'createdAt',
          'updatedAt',
        ],
        properties: {
          id: { type: 'string', format: 'uuid' },
          number: { type: 'string' },
          type: { $ref: '#/components/schemas/RoomType' },
          floor: { type: 'integer' },
          capacity: { type: 'integer' },
          ratePerNight: { type: 'number' },
          status: { $ref: '#/components/schemas/RoomStatus' },
          updatedBy: { type: 'string', nullable: true },
          isActive: { type: 'boolean' },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      PaginatedRoomsResponse: {
        type: 'object',
        required: ['data', 'meta'],
        properties: {
          data: {
            type: 'array',
            items: { $ref: '#/components/schemas/Room' },
          },
          meta: { $ref: '#/components/schemas/PaginationMeta' },
        },
      },
      TaskPriority: {
        type: 'string',
        enum: ['LOW', 'MEDIUM', 'HIGH'],
      },
      TaskStatus: {
        type: 'string',
        enum: ['TODO', 'IN_PROGRESS', 'COMPLETED'],
      },
      CreateUserDto: {
        type: 'object',
        additionalProperties: false,
        required: ['username', 'email', 'password'],
        properties: {
          fullname: { type: 'string', minLength: 2, maxLength: 50, nullable: true },
          username: { type: 'string', minLength: 3, maxLength: 30 },
          email: { type: 'string', format: 'email', maxLength: 60 },
          password: { type: 'string', minLength: 8, maxLength: 128 },
          roleId: { type: 'string', minLength: 1, maxLength: 64, default: 'MEMBER' },
        },
      },
      UpdateUserDto: {
        type: 'object',
        additionalProperties: false,
        required: ['username', 'email', 'roleId'],
        properties: {
          fullname: { type: 'string', minLength: 2, maxLength: 50, nullable: true },
          username: { type: 'string', minLength: 3, maxLength: 30 },
          email: { type: 'string', format: 'email', maxLength: 60 },
          password: { type: 'string', minLength: 8, maxLength: 128 },
          roleId: { type: 'string', minLength: 1, maxLength: 64 },
        },
      },
      PublicUser: {
        type: 'object',
        required: ['id', 'fullname', 'username', 'email', 'roleId', 'isActive', 'createdAt', 'updatedAt'],
        properties: {
          id: { type: 'string', format: 'uuid' },
          fullname: { type: 'string', nullable: true },
          username: { type: 'string' },
          email: { type: 'string', format: 'email' },
          roleId: { type: 'string' },
          isActive: { type: 'boolean' },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      PaginatedUsersResponse: {
        type: 'object',
        required: ['data', 'meta'],
        properties: {
          data: {
            type: 'array',
            items: { $ref: '#/components/schemas/PublicUser' },
          },
          meta: { $ref: '#/components/schemas/PaginationMeta' },
        },
      },
      CreateProjectDto: {
        type: 'object',
        additionalProperties: false,
        required: ['title', 'budget', 'dueDate'],
        properties: {
          title: { type: 'string', minLength: 5, maxLength: 100 },
          description: { type: 'string', maxLength: 500, nullable: true },
          budget: { type: 'number', exclusiveMinimum: 0 },
          startDate: { type: 'string', format: 'date-time', nullable: true },
          dueDate: { type: 'string', format: 'date-time' },
          userIds: {
            type: 'array',
            items: { type: 'string', minLength: 1 },
          },
        },
      },
      UpdateProjectDto: {
        type: 'object',
        additionalProperties: false,
        required: ['title', 'budget', 'dueDate'],
        properties: {
          title: { type: 'string', minLength: 5, maxLength: 100 },
          description: { type: 'string', maxLength: 500, nullable: true },
          budget: { type: 'number', exclusiveMinimum: 0 },
          startDate: { type: 'string', format: 'date-time', nullable: true },
          dueDate: { type: 'string', format: 'date-time' },
          userIds: {
            type: 'array',
            items: { type: 'string', minLength: 1 },
          },
        },
      },
      Project: {
        type: 'object',
        required: [
          'id',
          'title',
          'description',
          'budget',
          'startDate',
          'dueDate',
          'userIds',
          'isActive',
          'createdAt',
          'updatedAt',
        ],
        properties: {
          id: { type: 'string', format: 'uuid' },
          title: { type: 'string' },
          description: { type: 'string', nullable: true },
          budget: { type: 'number' },
          startDate: { type: 'string', nullable: true },
          dueDate: { type: 'string' },
          userIds: { type: 'array', items: { type: 'string' } },
          isActive: { type: 'boolean' },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      ProjectWithTasks: {
        allOf: [
          { $ref: '#/components/schemas/Project' },
          {
            type: 'object',
            required: ['tasks'],
            properties: {
              tasks: {
                type: 'array',
                items: { $ref: '#/components/schemas/Task' },
              },
            },
          },
        ],
      },
      PaginationMeta: {
        type: 'object',
        required: [
          'page',
          'limit',
          'totalItems',
          'totalPages',
          'hasNextPage',
          'hasPreviousPage',
        ],
        properties: {
          page: { type: 'integer', example: 1 },
          limit: { type: 'integer', example: 10 },
          totalItems: { type: 'integer', example: 25 },
          totalPages: { type: 'integer', example: 3 },
          hasNextPage: { type: 'boolean', example: true },
          hasPreviousPage: { type: 'boolean', example: false },
        },
      },
      PaginatedProjectsResponse: {
        type: 'object',
        required: ['data', 'meta'],
        properties: {
          data: {
            type: 'array',
            items: { $ref: '#/components/schemas/Project' },
          },
          meta: { $ref: '#/components/schemas/PaginationMeta' },
        },
      },
      CreateProjectTaskDto: {
        type: 'object',
        additionalProperties: false,
        required: ['title', 'description', 'priority'],
        properties: {
          title: { type: 'string', minLength: 3, maxLength: 100 },
          description: { type: 'string', minLength: 1, maxLength: 500 },
          priority: { $ref: '#/components/schemas/TaskPriority' },
          userId: { type: 'string', minLength: 1, nullable: true },
          estimatedStartTime: { type: 'string', format: 'date-time', nullable: true },
          estimatedEndTime: { type: 'string', format: 'date-time', nullable: true },
          supportedFiles: { type: 'string', maxLength: 500, nullable: true },
        },
      },
      CreateTaskDto: {
        type: 'object',
        additionalProperties: false,
        required: ['projectId', 'title', 'description', 'priority'],
        properties: {
          projectId: { type: 'string', minLength: 1 },
          title: { type: 'string', minLength: 3, maxLength: 100 },
          description: { type: 'string', minLength: 1, maxLength: 500 },
          priority: { $ref: '#/components/schemas/TaskPriority' },
          userId: { type: 'string', minLength: 1, nullable: true },
          estimatedStartTime: { type: 'string', format: 'date-time', nullable: true },
          estimatedEndTime: { type: 'string', format: 'date-time', nullable: true },
          supportedFiles: { type: 'string', maxLength: 500, nullable: true },
        },
      },
      UpdateTaskDto: {
        type: 'object',
        additionalProperties: false,
        required: ['title', 'description', 'priority', 'status'],
        properties: {
          title: { type: 'string', minLength: 3, maxLength: 100 },
          description: { type: 'string', minLength: 1, maxLength: 500 },
          priority: { $ref: '#/components/schemas/TaskPriority' },
          status: { $ref: '#/components/schemas/TaskStatus' },
          userId: { type: 'string', minLength: 1, nullable: true },
          estimatedStartTime: { type: 'string', format: 'date-time', nullable: true },
          estimatedEndTime: { type: 'string', format: 'date-time', nullable: true },
          supportedFiles: { type: 'string', maxLength: 500, nullable: true },
        },
      },
      UpdateTaskStatusDto: {
        type: 'object',
        additionalProperties: false,
        required: ['status'],
        properties: {
          status: { $ref: '#/components/schemas/TaskStatus' },
        },
      },
      Task: {
        type: 'object',
        required: [
          'id',
          'projectId',
          'title',
          'description',
          'priority',
          'status',
          'userId',
          'estimatedStartTime',
          'estimatedEndTime',
          'actualStartTime',
          'actualEndTime',
          'supportedFiles',
          'isActive',
          'createdAt',
          'updatedAt',
        ],
        properties: {
          id: { type: 'string', format: 'uuid' },
          projectId: { type: 'string', format: 'uuid' },
          title: { type: 'string' },
          description: { type: 'string' },
          priority: { $ref: '#/components/schemas/TaskPriority' },
          status: { $ref: '#/components/schemas/TaskStatus' },
          userId: { type: 'string', nullable: true },
          estimatedStartTime: { type: 'string', nullable: true },
          estimatedEndTime: { type: 'string', nullable: true },
          actualStartTime: { type: 'string', nullable: true },
          actualEndTime: { type: 'string', nullable: true },
          supportedFiles: { type: 'string', nullable: true },
          isActive: { type: 'boolean' },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      PaginatedTasksResponse: {
        type: 'object',
        required: ['data', 'meta'],
        properties: {
          data: {
            type: 'array',
            items: { $ref: '#/components/schemas/Task' },
          },
          meta: { $ref: '#/components/schemas/PaginationMeta' },
        },
      },
      ProjectTaskListResponse: {
        type: 'object',
        required: ['data', 'meta'],
        properties: {
          data: {
            type: 'array',
            items: { $ref: '#/components/schemas/Task' },
          },
          meta: {
            type: 'object',
            required: ['projectId', 'totalItems', 'statusFilter'],
            properties: {
              projectId: { type: 'string', format: 'uuid' },
              totalItems: { type: 'integer' },
              statusFilter: {
                allOf: [{ $ref: '#/components/schemas/TaskStatus' }],
                nullable: true,
              },
            },
          },
        },
      },
      ProblemDetailErrorItem: {
        type: 'object',
        required: ['field', 'code', 'message'],
        properties: {
          field: { type: 'string', example: 'budget' },
          code: { type: 'string', example: 'too_small' },
          message: { type: 'string', example: 'budget must be greater than 0' },
        },
      },
      ProblemDetails: {
        type: 'object',
        required: ['type', 'title', 'status', 'detail', 'instance'],
        properties: {
          type: {
            type: 'string',
            format: 'uri',
            example: 'https://api.pms.local/errors/validation-error',
          },
          title: { type: 'string', example: 'Validation Error' },
          status: { type: 'integer', example: 400 },
          detail: {
            type: 'string',
            example:
              'Request validation failed. Review the errors array for invalid or unauthorized fields.',
          },
          instance: { type: 'string', example: '/api/v1/projects' },
          errors: {
            type: 'array',
            items: { $ref: '#/components/schemas/ProblemDetailErrorItem' },
          },
        },
      },
    },
    responses: {
      UnauthorizedResponse: {
        description: 'Unauthorized - Missing, expired, or invalid JWT (RFC 7807)',
        content: {
          'application/problem+json': {
            schema: { $ref: '#/components/schemas/ProblemDetails' },
          },
        },
      },
      ForbiddenResponse: {
        description: 'Forbidden - Insufficient RBAC rights (RFC 7807)',
        content: {
          'application/problem+json': {
            schema: { $ref: '#/components/schemas/ProblemDetails' },
          },
        },
      },
      UnprocessableEntityResponse: {
        description: 'Unprocessable Entity - Strict Zod validation / Mass Assignment failure (RFC 7807)',
        content: {
          'application/problem+json': {
            schema: { $ref: '#/components/schemas/ProblemDetails' },
          },
        },
      },
      TooManyRequestsResponse: {
        description: 'Too Many Requests - Rate limit exceeded (RFC 7807 + Retry-After)',
        content: {
          'application/problem+json': {
            schema: { $ref: '#/components/schemas/ProblemDetails' },
          },
        },
      },
      ValidationErrorResponse: {
        description: 'Bad Request / Validation Error (RFC 7807)',
        content: {
          'application/problem+json': {
            schema: { $ref: '#/components/schemas/ProblemDetails' },
          },
        },
      },
      NotFoundResponse: {
        description: 'Resource Not Found (RFC 7807)',
        content: {
          'application/problem+json': {
            schema: { $ref: '#/components/schemas/ProblemDetails' },
          },
        },
      },
      ConflictResponse: {
        description: 'Resource Conflict (RFC 7807)',
        content: {
          'application/problem+json': {
            schema: { $ref: '#/components/schemas/ProblemDetails' },
          },
        },
      },
      InternalServerErrorResponse: {
        description: 'Internal Server Error (RFC 7807)',
        content: {
          'application/problem+json': {
            schema: { $ref: '#/components/schemas/ProblemDetails' },
          },
        },
      },
    },
  },
};
