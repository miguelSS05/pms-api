import { JsonObject } from 'swagger-ui-express';

export const openApiSpec: JsonObject = {
  openapi: '3.0.3',
  info: {
    title: 'Project Management System (PMS) API',
    version: '1.0.0',
    description:
      'RESTful API for managing Projects and Tasks with in-memory persistence (Milestone 1 / v1.0.0). Features strict TypeScript, Zod .strict() validation (OWASP API3:2023 Mass Assignment protection), and IETF RFC 7807 Problem Details error responses.',
  },
  servers: [
    {
      url: 'http://localhost:3000',
      description: 'Local development server',
    },
  ],
  tags: [
    {
      name: 'Projects',
      description: 'CRUD operations and soft delete for Projects',
    },
    {
      name: 'Tasks',
      description: 'Task creation, listing, filtering, and atomic status updates',
    },
    {
      name: 'Health',
      description: 'Service liveness check',
    },
  ],
  paths: {
    '/ping': {
      get: {
        tags: ['Health'],
        summary: 'Health check ping',
        description: 'Returns pong to verify the server is running.',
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
        description:
          'Returns a paginated list of active projects (isActive: true) along with totalItems and totalPages metadata.',
        parameters: [
          {
            name: 'page',
            in: 'query',
            required: false,
            description: 'Page number (1-indexed)',
            schema: { type: 'integer', minimum: 1, default: 1 },
          },
          {
            name: 'limit',
            in: 'query',
            required: false,
            description: 'Items per page (1-100)',
            schema: { type: 'integer', minimum: 1, maximum: 100, default: 10 },
          },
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
        description:
          'Retrieves an active project by its ID along with all tasks associated with it. Returns 404 Not Found if the project does not exist or was soft-deleted.',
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
        description:
          'Replaces all mutable properties of an active project after strict DTO validation. Server-managed fields (id, isActive, createdAt, updatedAt) are rejected.',
        parameters: [{ $ref: '#/components/parameters/ResourceIdParam' }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/UpdateProjectDto' },
              example: {
                title: 'PMS Backend Platform v2',
                description: 'Updated scope including analytics and reporting.',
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
        description:
          'Logically deletes a project by setting isActive: false. Returns 200 OK with the updated soft-deleted project.',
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
        summary: 'Create a task linked to a project',
        description:
          'Creates a new task associated with the specified active project. Validates title, description, and priority (LOW, MEDIUM, HIGH). Initial status is always TODO.',
        parameters: [{ $ref: '#/components/parameters/ResourceIdParam' }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CreateTaskDto' },
              example: {
                title: 'Implement RFC 7807 middleware',
                description: 'Standardize all error payloads under application/problem+json.',
                priority: 'HIGH',
                userId: 'user-001',
                estimatedStartTime: '2026-02-01T09:00:00Z',
                estimatedEndTime: '2026-02-05T18:00:00Z',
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
        description:
          'Returns all tasks belonging to the specified active project, with optional filtering by status (TODO, IN_PROGRESS, COMPLETED).',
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
                schema: { $ref: '#/components/schemas/TaskListResponse' },
              },
            },
          },
          '400': { $ref: '#/components/responses/ValidationErrorResponse' },
          '404': { $ref: '#/components/responses/NotFoundResponse' },
          '500': { $ref: '#/components/responses/InternalServerErrorResponse' },
        },
      },
    },
    '/api/v1/tasks/{id}/status': {
      patch: {
        tags: ['Tasks'],
        summary: 'Atomically update a task status',
        description:
          'Atomically transitions a task status to TODO, IN_PROGRESS, or COMPLETED. Rejects any extra fields (OWASP API3:2023).',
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
    parameters: {
      ResourceIdParam: {
        name: 'id',
        in: 'path',
        required: true,
        description: 'Unique identifier (UUID) of the resource',
        schema: { type: 'string' },
      },
    },
    schemas: {
      TaskPriority: {
        type: 'string',
        enum: ['LOW', 'MEDIUM', 'HIGH'],
      },
      TaskStatus: {
        type: 'string',
        enum: ['TODO', 'IN_PROGRESS', 'COMPLETED'],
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
      CreateTaskDto: {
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
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      TaskListResponse: {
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
