import { BookingRecord, BookingStatus } from './bookings.dto';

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

  public async create(booking: BookingRecord): Promise<BookingRecord> {
    return Promise.resolve(this.save(booking));
  }

  public findById(id: string): BookingRecord | undefined {
    const found = this.bookings.get(id);
    return found ? this.clone(found) : undefined;
  }

  public findByRoomId(roomId: string): BookingRecord[] {
    return Array.from(this.bookings.values())
      .filter((item) => item.roomId === roomId)
      .map((item) => this.clone(item));
  }

  public async findOverlappingBookings(
    roomId: string,
    checkInDate: Date,
    checkOutDate: Date,
  ): Promise<BookingRecord[]> {
    const targetStart = checkInDate.getTime();
    const targetEnd = checkOutDate.getTime();

    const overlapping = Array.from(this.bookings.values())
      .filter((item) => {
        if (item.roomId !== roomId || item.status === BookingStatus.CANCELLED) {
          return false;
        }
        const existingStart = new Date(item.checkInDate).getTime();
        const existingEnd = new Date(item.checkOutDate).getTime();
        return existingStart < targetEnd && existingEnd > targetStart;
      })
      .map((item) => this.clone(item));

    return Promise.resolve(overlapping);
  }

  public findAll(): BookingRecord[] {
    return Array.from(this.bookings.values(), (item) => this.clone(item));
  }

  public clear(): void {
    this.bookings.clear();
  }
}
