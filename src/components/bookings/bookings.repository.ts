import { BookingRecord } from './bookings.dto';

export class BookingsRepository {
  private readonly bookings = new Map<string, BookingRecord>();

  private clone(booking: BookingRecord): BookingRecord {
    return { ...booking };
  }

  public save(booking: BookingRecord): BookingRecord {
    const copy = this.clone(booking);
    this.bookings.set(copy.id, copy);
    return this.clone(copy);
  }

  public findById(id: string): BookingRecord | undefined {
    const found = this.bookings.get(id);
    return found ? this.clone(found) : undefined;
  }

  public findAll(): BookingRecord[] {
    return Array.from(this.bookings.values(), (item) => this.clone(item));
  }

  public clear(): void {
    this.bookings.clear();
  }
}
