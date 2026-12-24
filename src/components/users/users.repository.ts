import { User } from './users.dto';

export class UsersRepository {
  private readonly users = new Map<string, User>();

  private clone(user: User): User {
    return { ...user };
  }

  public save(user: User): User {
    const copy = this.clone(user);
    this.users.set(copy.id, copy);
    return this.clone(copy);
  }

  public findById(id: string): User | undefined {
    const found = this.users.get(id);
    return found ? this.clone(found) : undefined;
  }

  public findActiveByUsername(username: string): User | undefined {
    const normalized = username.toLowerCase();
    for (const user of this.users.values()) {
      if (user.isActive && user.username.toLowerCase() === normalized) {
        return this.clone(user);
      }
    }
    return undefined;
  }

  public findActiveByEmail(email: string): User | undefined {
    const normalized = email.toLowerCase();
    for (const user of this.users.values()) {
      if (user.isActive && user.email.toLowerCase() === normalized) {
        return this.clone(user);
      }
    }
    return undefined;
  }

  public findAllActive(): User[] {
    const result: User[] = [];
    for (const user of this.users.values()) {
      if (user.isActive) {
        result.push(this.clone(user));
      }
    }
    return result;
  }

  public clear(): void {
    this.users.clear();
  }
}
