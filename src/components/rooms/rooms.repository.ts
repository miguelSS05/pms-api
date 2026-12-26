import { RoomRecord } from './rooms.dto';

export class RoomsRepository {
  private readonly rooms = new Map<string, RoomRecord>();

  private clone(room: RoomRecord): RoomRecord {
    return { ...room };
  }

  public save(room: RoomRecord): RoomRecord {
    const copy = this.clone(room);
    this.rooms.set(copy.id, copy);
    return this.clone(copy);
  }

  public findById(id: string): RoomRecord | undefined {
    const found = this.rooms.get(id);
    return found ? this.clone(found) : undefined;
  }

  public findActiveByNumber(roomNumber: string): RoomRecord | undefined {
    const normalized = roomNumber.toLowerCase();
    for (const room of this.rooms.values()) {
      if (room.isActive && room.number.toLowerCase() === normalized) {
        return this.clone(room);
      }
    }
    return undefined;
  }

  public findAllActive(): RoomRecord[] {
    const result: RoomRecord[] = [];
    for (const room of this.rooms.values()) {
      if (room.isActive) {
        result.push(this.clone(room));
      }
    }
    return result;
  }

  public clear(): void {
    this.rooms.clear();
  }
}
