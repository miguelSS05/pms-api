import { NextFunction, Request, Response } from 'express';
import { getValidatedData } from '../../core/middlewares';
import { LoginDto, RegisterUserDto } from './auth.dto';
import { AuthService } from './auth.service';

export class AuthController {
  constructor(private readonly service: AuthService) {}

  public register = async (
    _req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const dto = getValidatedData(res).body as RegisterUserDto;
      const created = await this.service.register(dto);
      res.status(201).json(created);
    } catch (error) {
      next(error);
    }
  };

  public login = async (
    _req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const dto = getValidatedData(res).body as LoginDto;
      const session = await this.service.login(dto);
      res.status(200).json(session);
    } catch (error) {
      next(error);
    }
  };
}
