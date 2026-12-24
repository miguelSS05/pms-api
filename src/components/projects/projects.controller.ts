import { NextFunction, Request, Response } from 'express';
import { getValidatedData } from '../../core/middlewares';
import { IdParamDto, PaginationQueryDto } from '../../core/validation';
import { CreateProjectDto, UpdateProjectDto } from './projects.dto';
import { ProjectsService } from './projects.service';

export class ProjectsController {
  constructor(private readonly service: ProjectsService) {}

  public create = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const dto = getValidatedData(res).body as CreateProjectDto;
      const created = this.service.createProject(dto);
      res.status(201).json(created);
    } catch (error) {
      next(error);
    }
  };

  public list = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const query = getValidatedData(res).query as PaginationQueryDto;
      const result = this.service.listProjects(query);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  public getById = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const { id } = getValidatedData(res).params as IdParamDto;
      const project = this.service.getProjectById(id);
      res.status(200).json(project);
    } catch (error) {
      next(error);
    }
  };

  public update = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const validated = getValidatedData(res);
      const { id } = validated.params as IdParamDto;
      const dto = validated.body as UpdateProjectDto;
      const updated = this.service.updateProject(id, dto);
      res.status(200).json(updated);
    } catch (error) {
      next(error);
    }
  };

  public remove = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const { id } = getValidatedData(res).params as IdParamDto;
      const deleted = this.service.softDeleteProject(id);
      res.status(200).json(deleted);
    } catch (error) {
      next(error);
    }
  };
}
