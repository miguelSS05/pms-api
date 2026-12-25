import bcrypt from 'bcrypt';
import { DataSource } from 'typeorm';
import { Comment } from '../../components/comments';
import { Project } from '../../components/projects';
import { Role } from '../../components/roles';
import { Task, TaskEntityPriority, TaskEntityStatus } from '../../components/tasks';
import { User } from '../../components/users';

/** Resumen estadístico retornado tras ejecutar el sembrado idempotente. */
export interface SeedSummary {
  rolesCreated: number;
  rolesExisting: number;
  superAdminCreated: boolean;
  projectCreated: boolean;
  tasksCreated: number;
  tasksExisting: number;
  commentsCreated: number;
  commentsExisting: number;
}

interface RoleSeedSpec {
  name: string;
  description: string;
}

interface TaskSeedSpec {
  title: string;
  description: string;
  status: TaskEntityStatus;
  priority: TaskEntityPriority;
}

/** Roles base del sistema exigidos para control de acceso en el PMS. */
const DEFAULT_ROLES: readonly RoleSeedSpec[] = [
  {
    name: 'SuperAdmin',
    description: 'Full administrative access across all PMS modules, roles, and settings.',
  },
  {
    name: 'ProjectManager',
    description: 'Can create and manage projects, assign tasks, and coordinate teams.',
  },
  {
    name: 'TeamMember',
    description: 'Can execute assigned tasks, update task progress, and post comments.',
  },
];

const SUPER_ADMIN_EMAIL = 'admin@uas.edu.mx';
const WELCOME_PROJECT_NAME = 'Proyecto de Bienvenida PMS';

/** Tres tareas demostrativas vinculadas al proyecto inicial para pruebas relacionales. */
const DEFAULT_TASKS: readonly TaskSeedSpec[] = [
  {
    title: 'Configurar esquema relacional en PostgreSQL',
    description:
      'Validar las 5 tablas normalizadas (roles, users, projects, tasks, comments) e índices B-Tree.',
    status: TaskEntityStatus.DONE,
    priority: TaskEntityPriority.HIGH,
  },
  {
    title: 'Verificar carga idempotente de datos semilla',
    description:
      'Confirmar que npm run seed pueda ejecutarse múltiples veces sin duplicados ni excepciones.',
    status: TaskEntityStatus.IN_PROGRESS,
    priority: TaskEntityPriority.URGENT,
  },
  {
    title: 'Documentar consultas relacionales con TypeORM',
    description:
      'Validar relaciones ManyToOne/OneToMany entre proyectos, tareas, responsables y comentarios.',
    status: TaskEntityStatus.REVIEW,
    priority: TaskEntityPriority.MEDIUM,
  },
];

const WELCOME_COMMENT_CONTENT =
  'Comentario inicial generado por DDLUtil.seedDefaultData para validar la relación Comment -> Task -> Project -> User.';

/**
 * Utilidad de sembrado inicial (DDL/Seeding) completamente idempotente.
 * Cada método estático verifica la existencia previa de los registros mediante
 * claves naturales (nombre de rol, correo electrónico, título de tarea) antes de insertar.
 */
export class DDLUtil {
  /**
   * Orquesta el sembrado completo de datos por defecto en orden referencial:
   * Roles -> SuperAdmin -> Proyecto de Bienvenida -> 3 Tareas -> Comentario inicial.
   */
  public static async seedDefaultData(dataSource: DataSource): Promise<SeedSummary> {
    if (!dataSource.isInitialized) {
      throw new Error('DataSource must be initialized before running DDLUtil.seedDefaultData.');
    }

    const { roleMap, createdCount: rolesCreated, existingCount: rolesExisting } =
      await DDLUtil.seedRoles(dataSource);

    const superAdminRole = roleMap.get('SuperAdmin');
    if (!superAdminRole) {
      throw new Error("Required system role 'SuperAdmin' could not be resolved.");
    }

    const { user: superAdmin, created: superAdminCreated } = await DDLUtil.seedSuperAdmin(
      dataSource,
      superAdminRole,
    );

    const { project, created: projectCreated } = await DDLUtil.seedWelcomeProject(
      dataSource,
      superAdmin,
    );

    const {
      tasks,
      createdCount: tasksCreated,
      existingCount: tasksExisting,
    } = await DDLUtil.seedDefaultTasks(dataSource, project, superAdmin);

    const firstTask = tasks[0];
    let commentsCreated = 0;
    let commentsExisting = 0;

    if (firstTask) {
      const commentOutcome = await DDLUtil.seedDefaultComment(dataSource, firstTask, superAdmin);
      commentsCreated = commentOutcome.created ? 1 : 0;
      commentsExisting = commentOutcome.created ? 0 : 1;
    }

    return {
      rolesCreated,
      rolesExisting,
      superAdminCreated,
      projectCreated,
      tasksCreated,
      tasksExisting,
      commentsCreated,
      commentsExisting,
    };
  }

  /** Inserta los roles del sistema solo si no existen previamente por nombre único. */
  public static async seedRoles(dataSource: DataSource): Promise<{
    roleMap: Map<string, Role>;
    createdCount: number;
    existingCount: number;
  }> {
    const roleRepository = dataSource.getRepository(Role);
    const roleMap = new Map<string, Role>();
    let createdCount = 0;
    let existingCount = 0;

    for (const spec of DEFAULT_ROLES) {
      const existing = await roleRepository.findOne({ where: { name: spec.name } });
      if (existing) {
        roleMap.set(existing.name, existing);
        existingCount += 1;
        continue;
      }

      const created = roleRepository.create({
        name: spec.name,
        description: spec.description,
      });
      const saved = await roleRepository.save(created);
      roleMap.set(saved.name, saved);
      createdCount += 1;
    }

    return { roleMap, createdCount, existingCount };
  }

  /**
   * Crea el usuario SuperAdmin (admin@uas.edu.mx) si no existe,
   * encriptando la contraseña con bcrypt y factor de costo 10.
   */
  public static async seedSuperAdmin(
    dataSource: DataSource,
    superAdminRole: Role,
  ): Promise<{ user: User; created: boolean }> {
    const userRepository = dataSource.getRepository(User);
    const existing = await userRepository.findOne({
      where: { email: SUPER_ADMIN_EMAIL },
      relations: { role: true },
    });

    if (existing) {
      return { user: existing, created: false };
    }

    const rawPassword = process.env['SEED_ADMIN_PASSWORD'] ?? 'Admin123!';
    const hashedPassword = await bcrypt.hash(rawPassword, 10);

    const created = userRepository.create({
      email: SUPER_ADMIN_EMAIL,
      password: hashedPassword,
      firstName: 'Super',
      lastName: 'Admin',
      role: superAdminRole,
    });

    const saved = await userRepository.save(created);
    return { user: saved, created: true };
  }

  /** Inserta el proyecto de bienvenida vinculado al SuperAdmin si no existe. */
  public static async seedWelcomeProject(
    dataSource: DataSource,
    owner: User,
  ): Promise<{ project: Project; created: boolean }> {
    const projectRepository = dataSource.getRepository(Project);
    const existing = await projectRepository.findOne({
      where: {
        name: WELCOME_PROJECT_NAME,
        owner: { id: owner.id },
      },
      relations: { owner: true },
    });

    if (existing) {
      return { project: existing, created: false };
    }

    const created = projectRepository.create({
      name: WELCOME_PROJECT_NAME,
      description:
        'Proyecto inicial sembrado automáticamente para validar las relaciones en PostgreSQL con TypeORM.',
      status: 'ACTIVE',
      owner,
    });

    const saved = await projectRepository.save(created);
    return { project: saved, created: true };
  }

  /** Inserta las 3 tareas demostrativas vinculadas al proyecto sin generar duplicados. */
  public static async seedDefaultTasks(
    dataSource: DataSource,
    project: Project,
    assignee: User,
  ): Promise<{ tasks: Task[]; createdCount: number; existingCount: number }> {
    const taskRepository = dataSource.getRepository(Task);
    const tasks: Task[] = [];
    let createdCount = 0;
    let existingCount = 0;

    for (const spec of DEFAULT_TASKS) {
      const existing = await taskRepository.findOne({
        where: {
          title: spec.title,
          project: { id: project.id },
        },
        relations: { project: true, assignedTo: true },
      });

      if (existing) {
        tasks.push(existing);
        existingCount += 1;
        continue;
      }

      const created = taskRepository.create({
        title: spec.title,
        description: spec.description,
        status: spec.status,
        priority: spec.priority,
        project,
        assignedTo: assignee,
      });

      const saved = await taskRepository.save(created);
      tasks.push(saved);
      createdCount += 1;
    }

    return { tasks, createdCount, existingCount };
  }

  /** Inserta un comentario demostrativo idempotente en la primera tarea sembrada. */
  public static async seedDefaultComment(
    dataSource: DataSource,
    task: Task,
    author: User,
  ): Promise<{ comment: Comment; created: boolean }> {
    const commentRepository = dataSource.getRepository(Comment);
    const existing = await commentRepository.findOne({
      where: {
        content: WELCOME_COMMENT_CONTENT,
        task: { id: task.id },
        author: { id: author.id },
      },
    });

    if (existing) {
      return { comment: existing, created: false };
    }

    const created = commentRepository.create({
      content: WELCOME_COMMENT_CONTENT,
      task,
      author,
    });

    const saved = await commentRepository.save(created);
    return { comment: saved, created: true };
  }

  /** Ejecuta una consulta relacional completa para verificar el grafo de entidades. */
  public static async verifyRelationalQuery(dataSource: DataSource): Promise<Project | null> {
    const projectRepository = dataSource.getRepository(Project);
    return projectRepository.findOne({
      where: { name: WELCOME_PROJECT_NAME },
      relations: {
        owner: { role: true },
        tasks: {
          assignedTo: true,
          comments: { author: true },
        },
      },
    });
  }
}
