import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Task } from '../tasks/tasks.entity';
import { User } from '../users/users.entity';

/**
 * Entidad relacional Comment mapeada a la tabla física 'comments' en PostgreSQL.
 * Permite registrar mensajes de colaboración vinculados a una tarea y a su autor,
 * con índices B-Tree en ambas claves foráneas y borrado en cascada (CASCADE).
 */
@Entity({ name: 'comments' })
export class Comment {
  /** Identificador único universal (UUID v4) del comentario. */
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** Contenido textual del comentario (obligatorio). */
  @Column({ type: 'text', nullable: false })
  content!: string;

  /**
   * Tarea a la que pertenece el comentario (N:1).
   * Índice B-Tree 'idx_comments_task_id' y eliminación en cascada con la tarea.
   */
  @Index('idx_comments_task_id')
  @ManyToOne(() => Task, (task) => task.comments, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'task_id' })
  task!: Task;

  /**
   * Usuario autor del comentario (N:1).
   * Índice B-Tree 'idx_comments_author_id' y eliminación en cascada con el usuario.
   */
  @Index('idx_comments_author_id')
  @ManyToOne(() => User, (user) => user.comments, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'author_id' })
  author!: User;

  /** Fecha y hora de creación del comentario con zona horaria (timestamptz). */
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
