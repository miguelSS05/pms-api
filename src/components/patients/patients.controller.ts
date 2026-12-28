import { NextFunction, Request, Response } from 'express';
import { formatRfc8288LinkHeader } from '../../core/hateoas';
import { getValidatedData } from '../../core/middlewares';
import { IdParamDto, PaginationQueryDto } from '../../core/validation';
import { CreatePatientDto } from './patients.dto';
import { PatientsService } from './patients.service';

export class PatientsController {
  constructor(private readonly service: PatientsService) {}

  public create = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const dto = getValidatedData(res).body as CreatePatientDto;
      const created = await this.service.createPatient(dto);
      res.setHeader('Link', formatRfc8288LinkHeader(created._links));
      res.status(201).json(created);
    } catch (error) {
      next(error);
    }
  };

  public list = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const query = getValidatedData(res).query as PaginationQueryDto;
      const result = await this.service.listPatients(query);
      res.setHeader('Link', formatRfc8288LinkHeader(result._links));
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  public getById = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = getValidatedData(res).params as IdParamDto;
      const patient = await this.service.getPatientById(id);
      res.setHeader('Link', formatRfc8288LinkHeader(patient._links));
      res.status(200).json(patient);
    } catch (error) {
      next(error);
    }
  };
}
