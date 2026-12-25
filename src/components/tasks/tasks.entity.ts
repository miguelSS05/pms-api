import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Comment } from '../comments/comments.entity';
import { Project } from '../projects/projects.entity';
import { User } from '../users/users.entity';

/** Estados válidos en el ciclo de vida de una tarea dentro del PMS. */
export enum TaskEntityStatus {
  TODO = 'TODO',
  IN_PROGRESS = 'IN_PROGRESS',
  REVIEW = 'REVIEW',
  DONE = 'DONE',
}

/** Niveles de prioridad soportados para la clasificación de tareas. */
export enum TaskEntityPriority {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
  URGENT = 'URGENT',
}

/**
 * Entidad relacional Task mapeada a la tabla física 'tasks' en PostgreSQL.
 * Incluye claves foráneas indexadas con B-Tree hacia 'projects' (CASCADE)
 * y 'users' (SET NULL opcional), además de relación 1:N con 'comments'.
 */
@Entity({ name: 'tasks' })
export class Task {
  /** Identificador único universal (UUID v4) generado automáticamente. */
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** Título descriptivo de la tarea (máximo 150 caracteres). */
  @Column({ type: 'varchar', length: 150, nullable: false })
  title!: string;

  /** Descripción detallada opcional de la tarea. */
  @Column({ type: 'text', nullable: true })
  description!: string | null;

  /** Estado actual de ejecución almacenado como tipo ENUM nativo en PostgreSQL. */
  @Column({
    type: 'enum',
    enum: TaskEntityStatus,
    enumName: 'task_status_enum',
    default: TaskEntityStatus.TODO,
    nullable: false,
  })
  status!: TaskEntityStatus;

  /** Prioridad operativa almacenada como tipo ENUM nativo en PostgreSQL. */
  @Column({
    type: 'enum',
    enum: TaskEntityPriority,
    enumName: 'task_priority_enum',
    default: TaskEntityPriority.MEDIUM,
    nullable: false,
  })
  priority!: TaskEntityPriority;

  /**
   * Proyecto propietario de la tarea (N:1).
   * Índice B-Tree 'idx_tasks_project_id' y borrado en cascada al eliminar el proyecto.
   */
  @Index('idx_tasks_project_id')
  @ManyToOne(() => Project, (project) => project.tasks, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'project_id' })
  project!: Project;

  /**
   * Usuario responsable asignado a la tarea (N:1 opcional).
   * Índice B-Tree 'idx_tasks_assigned_to_id'; si el usuario se elimina, pasa a NULL.
   */
  @Index('idx_tasks_assigned_to_id')
  @ManyToOne(() => User, (user) => user.assignedTasks, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'assigned_to_id' })
  assignedTo!: User | null;

  /** Comentarios de seguimiento asociados a esta tarea (1:N). */
  @OneToMany(() => Comment, (comment) => comment.task)
  comments!: Comment[];

  /** Marca de tiempo de creación con zona horaria (timestamptz). */
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  /** Marca de tiempo de última actualización con zona horaria (timestamptz). */
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
