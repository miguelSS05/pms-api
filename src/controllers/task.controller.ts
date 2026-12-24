import { NextFunction, Request, Response } from 'express';
import { IdParamDto } from '../dtos/pagination.dto';
import {
  CreateTaskDto,
  TaskFilterQueryDto,
  UpdateTaskStatusDto,
} from '../dtos/task.dto';
import { getValidatedData } from '../middlewares/validate.middleware';
import { TaskService } from '../services/task.service';

export class TaskController {
  constructor(private readonly taskService: TaskService) {}

  public createForProject = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const validated = getValidatedData(res);
      const { id: projectId } = validated.params as IdParamDto;
      const dto = validated.body as CreateTaskDto;
      const created = this.taskService.createTask(projectId, dto);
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
      const result = this.taskService.listTasksByProject(projectId, filter);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  public updateStatus = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const validated = getValidatedData(res);
      const { id: taskId } = validated.params as IdParamDto;
      const dto = validated.body as UpdateTaskStatusDto;
      const updated = this.taskService.updateTaskStatus(taskId, dto);
      res.status(200).json(updated);
    } catch (error) {
      next(error);
    }
  };
}
