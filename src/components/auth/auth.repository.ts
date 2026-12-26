import bcrypt from 'bcrypt';
import { AuthAccountRecord } from './auth.dto';

export class AuthRepository {
  private readonly accounts = new Map<string, AuthAccountRecord>();

  constructor() {
    this.seedDefaultAccounts();
  }

  private clone(account: AuthAccountRecord): AuthAccountRecord {
    return {
      ...account,
      rights: [...account.rights],
    };
  }

  public save(account: AuthAccountRecord): AuthAccountRecord {
    const copy = this.clone(account);
    this.accounts.set(copy.email.toLowerCase(), copy);
    return this.clone(copy);
  }

  public findByEmail(email: string): AuthAccountRecord | undefined {
    const found = this.accounts.get(email.toLowerCase());
    return found ? this.clone(found) : undefined;
  }

  public reset(): void {
    this.accounts.clear();
    this.seedDefaultAccounts();
  }

  private seedDefaultAccounts(): void {
    const now = new Date().toISOString();
    const adminPassword = process.env['SEED_ADMIN_PASSWORD'] ?? 'Admin123!';

    const defaults: AuthAccountRecord[] = [
      {
        id: '00000000-0000-4000-8000-000000000001',
        firstName: 'Super',
        lastName: 'Admin',
        email: 'admin@uas.edu.mx',
        passwordHash: bcrypt.hashSync(adminPassword, 10),
        role: 'SUPER_ADMIN',
        rights: ['*:*'],
        createdAt: now,
      },
      {
        id: '00000000-0000-4000-8000-000000000002',
        firstName: 'Lucia',
        lastName: 'Mendoza',
        email: 'housekeeping@pms.local',
        passwordHash: bcrypt.hashSync('House123!', 10),
        role: 'HOUSEKEEPING',
        rights: ['rooms:read', 'rooms:status_update'],
        createdAt: now,
      },
      {
        id: '00000000-0000-4000-8000-000000000003',
        firstName: 'Carlos',
        lastName: 'Vega',
        email: 'guest@pms.local',
        passwordHash: bcrypt.hashSync('Guest123!', 10),
        role: 'GUEST',
        rights: ['rooms:read', 'reservations:create', 'reservations:read'],
        createdAt: now,
      },
    ];

    for (const account of defaults) {
      this.accounts.set(account.email.toLowerCase(), account);
    }
  }
}
