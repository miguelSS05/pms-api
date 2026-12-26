import { NextFunction, Request, Response } from 'express';
import { getValidatedData } from '../../core/middlewares';
import { IdParamDto, PaginationQueryDto } from '../../core/validation';
import { CreateRoomDto, UpdateRoomStatusDto } from './rooms.dto';
import { RoomsService } from './rooms.service';

export class RoomsController {
  constructor(private readonly service: RoomsService) {}

  public create = (req: Request, res: Response, next: NextFunction): void => {
    try {
      const dto = getValidatedData(res).body as CreateRoomDto;
      const created = this.service.createRoom(dto, req.user?.id);
      res.status(201).json(created);
    } catch (error) {
      next(error);
    }
  };

  public list = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const query = getValidatedData(res).query as PaginationQueryDto;
      const result = this.service.listRooms(query);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  public getById = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const { id } = getValidatedData(res).params as IdParamDto;
      const room = this.service.getRoomById(id);
      res.status(200).json(room);
    } catch (error) {
      next(error);
    }
  };

  public updateStatus = (req: Request, res: Response, next: NextFunction): void => {
    try {
      const validated = getValidatedData(res);
      const { id } = validated.params as IdParamDto;
      const dto = validated.body as UpdateRoomStatusDto;
      const updated = this.service.updateRoomStatus(id, dto, req.user?.id);
      res.status(200).json(updated);
    } catch (error) {
      next(error);
    }
  };
}
