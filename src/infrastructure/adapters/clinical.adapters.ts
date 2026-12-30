import {
  ClinicalAppointment,
  ClinicalAppointmentRepositoryPort,
  ClinicalPatient,
  ClinicalPatientRepositoryPort,
  RealtimeNotifierPort,
} from '../../domain';
import { WebSocketGateway } from '../../gateways';

export class InMemoryClinicalPatientRepository implements ClinicalPatientRepositoryPort {
  private readonly store = new Map<string, ClinicalPatient>();

  public async save(patient: ClinicalPatient): Promise<ClinicalPatient> {
    this.store.set(patient.id, patient);
    return Promise.resolve(patient);
  }

  public async findByEmailOrMrn(
    email: string,
    medicalRecordNumber: string,
  ): Promise<ClinicalPatient | null> {
    const normalized = email.toLowerCase();
    for (const item of this.store.values()) {
      if (item.email === normalized || item.medicalRecordNumber === medicalRecordNumber) {
        return Promise.resolve(item);
      }
    }
    return Promise.resolve(null);
  }

  public async findById(id: string): Promise<ClinicalPatient | null> {
    return Promise.resolve(this.store.get(id) ?? null);
  }

  public async findAll(): Promise<ClinicalPatient[]> {
    return Promise.resolve(Array.from(this.store.values()));
  }

  public clear(): void {
    this.store.clear();
  }
}

export class InMemoryClinicalAppointmentRepository implements ClinicalAppointmentRepositoryPort {
  private readonly store = new Map<string, ClinicalAppointment>();

  public async save(appointment: ClinicalAppointment): Promise<ClinicalAppointment> {
    this.store.set(appointment.id, appointment);
    return Promise.resolve(appointment);
  }

  public async findByDoctor(doctorName: string): Promise<ClinicalAppointment[]> {
    const normalized = doctorName.trim().toLowerCase();
    const matches = Array.from(this.store.values()).filter(
      (item) => item.doctorName.toLowerCase() === normalized,
    );
    return Promise.resolve(matches);
  }

  public async findById(id: string): Promise<ClinicalAppointment | null> {
    return Promise.resolve(this.store.get(id) ?? null);
  }

  public async findAll(): Promise<ClinicalAppointment[]> {
    return Promise.resolve(Array.from(this.store.values()));
  }

  public clear(): void {
    this.store.clear();
  }
}

/**
 * Adaptador de infraestructura que conecta el puerto RealtimeNotifierPort
 * del dominio con el servidor WebSocketGateway (RFC 6455).
 */
export class WebSocketRealtimeNotifierAdapter implements RealtimeNotifierPort {
  public notify<T>(event: string, payload: T): void {
    WebSocketGateway.getInstance().broadcast(event, payload);
  }
}
