import { ReservationRecord } from './reservations.dto';

export class ReservationsRepository {
  private readonly reservations = new Map<string, ReservationRecord>();

  private clone(reservation: ReservationRecord): ReservationRecord {
    return { ...reservation };
  }

  public save(reservation: ReservationRecord): ReservationRecord {
    const copy = this.clone(reservation);
    this.reservations.set(copy.id, copy);
    return this.clone(copy);
  }

  public findById(id: string): ReservationRecord | undefined {
    const found = this.reservations.get(id);
    return found ? this.clone(found) : undefined;
  }

  public findAll(): ReservationRecord[] {
    return Array.from(this.reservations.values(), (item) => this.clone(item));
  }

  public clear(): void {
    this.reservations.clear();
  }
}
