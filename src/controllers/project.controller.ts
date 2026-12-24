import { NextFunction, Request, Response } from 'express';
import { IdParamDto, PaginationQueryDto } from '../dtos/pagination.dto';
import { CreateProjectDto, UpdateProjectDto } from '../dtos/project.dto';
import { getValidatedData } from '../middlewares/validate.middleware';
import { ProjectService } from '../services/project.service';

export class ProjectController {
  constructor(private readonly projectService: ProjectService) {}

  public create = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const dto = getValidatedData(res).body as CreateProjectDto;
      const created = this.projectService.createProject(dto);
      res.status(201).json(created);
    } catch (error) {
      next(error);
    }
  };

  public list = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const query = getValidatedData(res).query as PaginationQueryDto;
      const result = this.projectService.listProjects(query);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  public getById = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const { id } = getValidatedData(res).params as IdParamDto;
      const project = this.projectService.getProjectById(id);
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
      const updated = this.projectService.updateProject(id, dto);
      res.status(200).json(updated);
    } catch (error) {
      next(error);
    }
  };

  public remove = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const { id } = getValidatedData(res).params as IdParamDto;
      const deleted = this.projectService.softDeleteProject(id);
      res.status(200).json(deleted);
    } catch (error) {
      next(error);
    }
  };
}
