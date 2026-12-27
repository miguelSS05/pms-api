import { NextFunction, Request, Response } from 'express';
import { formatRfc8288LinkHeader } from '../../core/hateoas';
import { getValidatedData } from '../../core/middlewares';
import { IdParamDto, PaginationQueryDto } from '../../core/validation';
import { CreateBookingDto, ProcessPaymentDto } from './bookings.dto';
import { BookingsService } from './bookings.service';

export class BookingsController {
  constructor(private readonly service: BookingsService) {}

  public create = (req: Request, res: Response, next: NextFunction): void => {
    try {
      const dto = getValidatedData(res).body as CreateBookingDto;
      const created = this.service.createBooking(dto, req.user?.id);
      res.setHeader('Link', formatRfc8288LinkHeader(created._links));
      res.status(201).json(created);
    } catch (error) {
      next(error);
    }
  };

  public list = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const query = getValidatedData(res).query as PaginationQueryDto;
      const result = this.service.listBookings(query);
      res.setHeader('Link', formatRfc8288LinkHeader(result._links));
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  public getById = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const { id } = getValidatedData(res).params as IdParamDto;
      const booking = this.service.getBookingById(id);
      res.setHeader('Link', formatRfc8288LinkHeader(booking._links));
      res.status(200).json(booking);
    } catch (error) {
      next(error);
    }
  };

  public cancel = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const { id } = getValidatedData(res).params as IdParamDto;
      const cancelled = this.service.cancelBooking(id);
      res.setHeader('Link', formatRfc8288LinkHeader(cancelled._links));
      res.status(200).json(cancelled);
    } catch (error) {
      next(error);
    }
  };

  public processPayment = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const validated = getValidatedData(res);
      const { id } = validated.params as IdParamDto;
      const dto = validated.body as ProcessPaymentDto;
      const completed = this.service.processPayment(id, dto);
      res.setHeader('Link', formatRfc8288LinkHeader(completed._links));
      res.status(200).json(completed);
    } catch (error) {
      next(error);
    }
  };
}
