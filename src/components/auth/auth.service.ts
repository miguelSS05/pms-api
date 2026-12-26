import bcrypt from 'bcrypt';
import { randomUUID } from 'node:crypto';
import { loadConfig } from '../../core/config';
import { ConflictError, UnauthorizedError } from '../../core/errors';
import { signAccessToken } from '../../middlewares/auth.middleware';
import {
  AuthAccountRecord,
  LoginDto,
  LoginResponse,
  PublicAuthAccount,
  RegisterUserDto,
} from './auth.dto';
import { AuthRepository } from './auth.repository';

export class AuthService {
  constructor(private readonly repository: AuthRepository) {}

  public async register(dto: RegisterUserDto): Promise<PublicAuthAccount> {
    const existing = this.repository.findByEmail(dto.email);
    if (existing) {
      throw new ConflictError(`El correo '${dto.email}' ya se encuentra registrado.`);
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const created: AuthAccountRecord = {
      id: randomUUID(),
      firstName: dto.firstName,
      lastName: dto.lastName,
      email: dto.email,
      passwordHash,
      role: 'GUEST',
      rights: ['rooms:read', 'reservations:create', 'reservations:read'],
      createdAt: new Date().toISOString(),
    };

    const saved = this.repository.save(created);
    return this.toPublicAccount(saved);
  }

  public async login(dto: LoginDto): Promise<LoginResponse> {
    const account = this.repository.findByEmail(dto.email);
    if (!account) {
      throw new UnauthorizedError('Credenciales de acceso inválidas.');
    }

    const passwordMatches = await bcrypt.compare(dto.password, account.passwordHash);
    if (!passwordMatches) {
      throw new UnauthorizedError('Credenciales de acceso inválidas.');
    }

    const { jwtExpiresIn } = loadConfig();
    const accessToken = signAccessToken({
      id: account.id,
      email: account.email,
      role: account.role,
      rights: account.rights,
    });

    return {
      accessToken,
      tokenType: 'Bearer',
      expiresIn: jwtExpiresIn,
      user: this.toPublicAccount(account),
    };
  }

  private toPublicAccount(account: AuthAccountRecord): PublicAuthAccount {
    const { passwordHash: _passwordHash, ...publicAccount } = account;
    return publicAccount;
  }
}
