import { NextFunction, Request, Response } from 'express';
import { formatRfc8288LinkHeader } from '../../core/hateoas';
import { getValidatedData } from '../../core/middlewares';
import { IdParamDto, PaginationQueryDto } from '../../core/validation';
import { CreateGuestDto, UpdateGuestDto } from './guests.dto';
import { GuestsService } from './guests.service';

export class GuestsController {
  constructor(private readonly service: GuestsService) {}

  public create = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const dto = getValidatedData(res).body as CreateGuestDto;
      const created = this.service.createGuest(dto);
      res.setHeader('Link', formatRfc8288LinkHeader(created._links));
      res.status(201).json(created);
    } catch (error) {
      next(error);
    }
  };

  public list = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const query = getValidatedData(res).query as PaginationQueryDto;
      const result = this.service.listGuests(query);
      res.setHeader('Link', formatRfc8288LinkHeader(result._links));
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  public getById = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const { id } = getValidatedData(res).params as IdParamDto;
      const guest = this.service.getGuestById(id);
      res.setHeader('Link', formatRfc8288LinkHeader(guest._links));
      res.status(200).json(guest);
    } catch (error) {
      next(error);
    }
  };

  public update = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const validated = getValidatedData(res);
      const { id } = validated.params as IdParamDto;
      const dto = validated.body as UpdateGuestDto;
      const updated = this.service.updateGuest(id, dto);
      res.setHeader('Link', formatRfc8288LinkHeader(updated._links));
      res.status(200).json(updated);
    } catch (error) {
      next(error);
    }
  };

  public remove = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const { id } = getValidatedData(res).params as IdParamDto;
      const deleted = this.service.softDeleteGuest(id);
      res.setHeader('Link', formatRfc8288LinkHeader(deleted._links));
      res.status(200).json(deleted);
    } catch (error) {
      next(error);
    }
  };
}
