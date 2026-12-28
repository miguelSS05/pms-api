import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { Comment } from '../../components/comments';
import { Patient } from '../../components/patients/patients.entity';
import { Project } from '../../components/projects';
import { Role } from '../../components/roles';
import { Task } from '../../components/tasks';
import { User } from '../../components/users';
import { DatabaseConfig, loadConfig } from '../config';

export function createAppDataSource(config: DatabaseConfig = loadConfig().database): DataSource {
  return new DataSource({
    type: 'postgres',
    host: config.host,
    port: config.port,
    username: config.username,
    password: config.password,
    database: config.name,
    synchronize: config.synchronize,
    logging: config.logging,
    entities: [Role, User, Project, Task, Comment, Patient],
    extra: {
      max: config.poolSize,
    },
  });
}

export const AppDataSource: DataSource = createAppDataSource();
