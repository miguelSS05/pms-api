import { NextFunction, Request, Response } from 'express';
import { getValidatedData } from '../../core/middlewares';
import { PaginationQueryDto } from '../../core/validation';
import { CreateReservationDto } from './reservations.dto';
import { ReservationsService } from './reservations.service';

export class ReservationsController {
  constructor(private readonly service: ReservationsService) {}

  public create = (req: Request, res: Response, next: NextFunction): void => {
    try {
      const dto = getValidatedData(res).body as CreateReservationDto;
      const created = this.service.createReservation(dto, req.user?.id);
      res.status(201).json(created);
    } catch (error) {
      next(error);
    }
  };

  public list = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const query = getValidatedData(res).query as PaginationQueryDto;
      const result = this.service.listReservations(query);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };
}
