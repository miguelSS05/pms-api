import { randomBytes, randomUUID, scryptSync } from 'node:crypto';
import { ConflictError, NotFoundError } from '../../core/errors';
import {
  buildPaginatedResponse,
  PaginatedResponse,
  PaginationQueryDto,
} from '../../core/validation';
import { CreateUserDto, PublicUser, UpdateUserDto, User } from './users.dto';
import { UsersRepository } from './users.repository';

export class UsersService {
  constructor(private readonly repository: UsersRepository) {}

  public createUser(dto: CreateUserDto): PublicUser {
    this.assertUniqueCredentials(dto.username, dto.email);

    const now = new Date().toISOString();
    const user: User = {
      id: randomUUID(),
      fullname: dto.fullname ?? null,
      username: dto.username,
      email: dto.email,
      passwordHash: this.hashPassword(dto.password),
      roleId: dto.roleId,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };

    return this.toPublicUser(this.repository.save(user));
  }

  public listUsers(query: PaginationQueryDto): PaginatedResponse<PublicUser> {
    const activeUsers = this.repository.findAllActive().map((user) => this.toPublicUser(user));
    return buildPaginatedResponse(activeUsers, query.page, query.limit);
  }

  public getUserById(id: string): PublicUser {
    const user = this.findActiveOrThrow(id);
    return this.toPublicUser(user);
  }

  public updateUser(id: string, dto: UpdateUserDto): PublicUser {
    const existing = this.findActiveOrThrow(id);
    this.assertUniqueCredentials(dto.username, dto.email, existing.id);

    const updated: User = {
      ...existing,
      fullname: dto.fullname ?? null,
      username: dto.username,
      email: dto.email,
      passwordHash: dto.password ? this.hashPassword(dto.password) : existing.passwordHash,
      roleId: dto.roleId,
      updatedAt: new Date().toISOString(),
    };

    return this.toPublicUser(this.repository.save(updated));
  }

  public softDeleteUser(id: string): PublicUser {
    const existing = this.findActiveOrThrow(id);
    const deleted: User = {
      ...existing,
      isActive: false,
      updatedAt: new Date().toISOString(),
    };

    return this.toPublicUser(this.repository.save(deleted));
  }

  public isActiveUser(id: string): boolean {
    const user = this.repository.findById(id);
    return Boolean(user && user.isActive);
  }

  private findActiveOrThrow(id: string): User {
    const user = this.repository.findById(id);
    if (!user || !user.isActive) {
      throw new NotFoundError(`User with id '${id}' was not found.`);
    }
    return user;
  }

  private assertUniqueCredentials(
    username: string,
    email: string,
    excludeUserId?: string,
  ): void {
    const existingByUsername = this.repository.findActiveByUsername(username);
    if (existingByUsername && existingByUsername.id !== excludeUserId) {
      throw new ConflictError(`Username '${username}' is already in use.`);
    }

    const existingByEmail = this.repository.findActiveByEmail(email);
    if (existingByEmail && existingByEmail.id !== excludeUserId) {
      throw new ConflictError(`Email '${email}' is already registered.`);
    }
  }

  private hashPassword(rawPassword: string): string {
    const salt = randomBytes(16).toString('hex');
    const derived = scryptSync(rawPassword, salt, 64).toString('hex');
    return `${salt}:${derived}`;
  }

  private toPublicUser(user: User): PublicUser {
    const { passwordHash: _passwordHash, ...publicUser } = user;
    return publicUser;
  }
}
