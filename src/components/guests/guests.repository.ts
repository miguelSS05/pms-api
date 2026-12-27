import { GuestRecord } from './guests.dto';

export class GuestsRepository {
  private readonly guests = new Map<string, GuestRecord>();

  private clone(guest: GuestRecord): GuestRecord {
    return { ...guest };
  }

  public save(guest: GuestRecord): GuestRecord {
    const copy = this.clone(guest);
    this.guests.set(copy.id, copy);
    return this.clone(copy);
  }

  public findById(id: string): GuestRecord | undefined {
    const found = this.guests.get(id);
    return found ? this.clone(found) : undefined;
  }

  public findActiveByEmail(email: string): GuestRecord | undefined {
    const normalized = email.toLowerCase();
    for (const guest of this.guests.values()) {
      if (guest.isActive && guest.email.toLowerCase() === normalized) {
        return this.clone(guest);
      }
    }
    return undefined;
  }

  public findAllActive(): GuestRecord[] {
    const result: GuestRecord[] = [];
    for (const guest of this.guests.values()) {
      if (guest.isActive) {
        result.push(this.clone(guest));
      }
    }
    return result;
  }

  public clear(): void {
    this.guests.clear();
  }
}
