import { NextFunction, Request, Response } from 'express';
import { getValidatedData } from '../../core/middlewares';
import { IdParamDto } from '../../core/validation';
import {
  CreateProjectTaskDto,
  CreateTaskDto,
  ListTasksQueryDto,
  TaskFilterQueryDto,
  UpdateTaskDto,
  UpdateTaskStatusDto,
} from './tasks.dto';
import { TasksService } from './tasks.service';

export class TasksController {
  constructor(private readonly service: TasksService) {}

  public create = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const dto = getValidatedData(res).body as CreateTaskDto;
      const created = this.service.createTask(dto);
      res.status(201).json(created);
    } catch (error) {
      next(error);
    }
  };

  public list = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const query = getValidatedData(res).query as ListTasksQueryDto;
      const result = this.service.listTasks(query);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  public getById = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const { id } = getValidatedData(res).params as IdParamDto;
      const task = this.service.getTaskById(id);
      res.status(200).json(task);
    } catch (error) {
      next(error);
    }
  };

  public update = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const validated = getValidatedData(res);
      const { id } = validated.params as IdParamDto;
      const dto = validated.body as UpdateTaskDto;
      const updated = this.service.updateTask(id, dto);
      res.status(200).json(updated);
    } catch (error) {
      next(error);
    }
  };

  public updateStatus = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const validated = getValidatedData(res);
      const { id } = validated.params as IdParamDto;
      const dto = validated.body as UpdateTaskStatusDto;
      const updated = this.service.updateTaskStatus(id, dto);
      res.status(200).json(updated);
    } catch (error) {
      next(error);
    }
  };

  public remove = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const { id } = getValidatedData(res).params as IdParamDto;
      const deleted = this.service.softDeleteTask(id);
      res.status(200).json(deleted);
    } catch (error) {
      next(error);
    }
  };

  public createForProject = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const validated = getValidatedData(res);
      const { id: projectId } = validated.params as IdParamDto;
      const dto = validated.body as CreateProjectTaskDto;
      const created = this.service.createTaskForProject(projectId, dto);
      res.status(201).json(created);
    } catch (error) {
      next(error);
    }
  };

  public listByProject = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const validated = getValidatedData(res);
      const { id: projectId } = validated.params as IdParamDto;
      const filter = validated.query as TaskFilterQueryDto;
      const result = this.service.listTasksByProject(projectId, filter);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };
}
