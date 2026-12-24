import { NextFunction, Request, Response } from 'express';
import { getValidatedData } from '../../core/middlewares';
import { IdParamDto, PaginationQueryDto } from '../../core/validation';
import { CreateUserDto, UpdateUserDto } from './users.dto';
import { UsersService } from './users.service';

export class UsersController {
  constructor(private readonly service: UsersService) {}

  public create = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const dto = getValidatedData(res).body as CreateUserDto;
      const created = this.service.createUser(dto);
      res.status(201).json(created);
    } catch (error) {
      next(error);
    }
  };

  public list = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const query = getValidatedData(res).query as PaginationQueryDto;
      const result = this.service.listUsers(query);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  public getById = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const { id } = getValidatedData(res).params as IdParamDto;
      const user = this.service.getUserById(id);
      res.status(200).json(user);
    } catch (error) {
      next(error);
    }
  };

  public update = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const validated = getValidatedData(res);
      const { id } = validated.params as IdParamDto;
      const dto = validated.body as UpdateUserDto;
      const updated = this.service.updateUser(id, dto);
      res.status(200).json(updated);
    } catch (error) {
      next(error);
    }
  };

  public remove = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const { id } = getValidatedData(res).params as IdParamDto;
      const deleted = this.service.softDeleteUser(id);
      res.status(200).json(deleted);
    } catch (error) {
      next(error);
    }
  };
}
