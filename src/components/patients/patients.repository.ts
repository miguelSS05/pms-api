import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { DatabaseConnection } from '../../core/database';
import { CreatePatientDto, PatientRecord } from './patients.dto';
import { Patient } from './patients.entity';

function toPatientRecord(entity: Patient): PatientRecord {
  return {
    id: entity.id,
    firstName: entity.firstName,
    lastName: entity.lastName,
    email: entity.email,
    documentId: entity.documentId,
    phone: entity.phone ?? null,
    medicalRecordNumber: entity.medicalRecordNumber,
    isActive: entity.isActive,
    createdAt: entity.createdAt.toISOString(),
    updatedAt: entity.updatedAt.toISOString(),
  };
}

/**
 * Repositorio dual para pacientes:
 * - Si existe un DataSource TypeORM inicializado (PostgreSQL en Docker/producción),
 *   ejecuta persistencia transaccional real en la tabla `patients`.
 * - Si se ejecuta en modo `in-memory` (pruebas aisladas), utiliza un Map en memoria.
 */
export class PatientsRepository {
  private readonly memoryStore = new Map<string, PatientRecord>();

  constructor(private readonly database?: DatabaseConnection) {}

  private getActiveDataSource(): DataSource | null {
    const ds = this.database?.getDataSource() ?? null;
    return ds && ds.isInitialized ? ds : null;
  }

  public getPersistenceEngine(): 'postgres' | 'in-memory' {
    return this.getActiveDataSource() ? 'postgres' : 'in-memory';
  }

  public async create(dto: CreatePatientDto): Promise<PatientRecord> {
    const ds = this.getActiveDataSource();
    if (ds) {
      const ormRepo = ds.getRepository(Patient);
      const entity = ormRepo.create({
        firstName: dto.firstName,
        lastName: dto.lastName,
        email: dto.email.toLowerCase(),
        documentId: dto.documentId,
        phone: dto.phone ?? null,
        medicalRecordNumber: dto.medicalRecordNumber,
        isActive: true,
      });
      const saved = await ormRepo.save(entity);
      return toPatientRecord(saved);
    }

    const now = new Date().toISOString();
    const record: PatientRecord = {
      id: randomUUID(),
      firstName: dto.firstName,
      lastName: dto.lastName,
      email: dto.email.toLowerCase(),
      documentId: dto.documentId,
      phone: dto.phone ?? null,
      medicalRecordNumber: dto.medicalRecordNumber,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };
    this.memoryStore.set(record.id, { ...record });
    return { ...record };
  }

  public async findByEmailOrMrn(
    email: string,
    medicalRecordNumber: string,
  ): Promise<PatientRecord | undefined> {
    const normalizedEmail = email.toLowerCase();
    const ds = this.getActiveDataSource();
    if (ds) {
      const ormRepo = ds.getRepository(Patient);
      const found = await ormRepo.findOne({
        where: [{ email: normalizedEmail }, { medicalRecordNumber }],
      });
      return found ? toPatientRecord(found) : undefined;
    }

    for (const item of this.memoryStore.values()) {
      if (
        item.email.toLowerCase() === normalizedEmail ||
        item.medicalRecordNumber === medicalRecordNumber
      ) {
        return { ...item };
      }
    }
    return undefined;
  }

  public async findById(id: string): Promise<PatientRecord | undefined> {
    const ds = this.getActiveDataSource();
    if (ds) {
      const ormRepo = ds.getRepository(Patient);
      const found = await ormRepo.findOne({ where: { id, isActive: true } });
      return found ? toPatientRecord(found) : undefined;
    }

    const found = this.memoryStore.get(id);
    return found && found.isActive ? { ...found } : undefined;
  }

  public async findAllActive(): Promise<PatientRecord[]> {
    const ds = this.getActiveDataSource();
    if (ds) {
      const ormRepo = ds.getRepository(Patient);
      const rows = await ormRepo.find({
        where: { isActive: true },
        order: { createdAt: 'DESC' },
      });
      return rows.map(toPatientRecord);
    }

    return Array.from(this.memoryStore.values())
      .filter((item) => item.isActive)
      .map((item) => ({ ...item }));
  }

  public clear(): void {
    this.memoryStore.clear();
  }
}
