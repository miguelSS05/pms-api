import { randomUUID } from 'node:crypto';
import {
  ClinicalPatient,
  ClinicalPatientProps,
  ClinicalPatientRepositoryPort,
  DomainConflictError,
  RealtimeNotifierPort,
} from '../../domain';

export interface AdmitPatientInput {
  firstName: string;
  lastName: string;
  email: string;
  documentId: string;
  medicalRecordNumber: string;
  phone?: string | null;
}

/**
 * Caso de uso puro de aplicación: Admisión de Paciente Clínico.
 * Orquesta invariantes de dominio, unicidad y notificación reactiva sin acoplarse a frameworks.
 */
export class AdmitPatientUseCase {
  constructor(
    private readonly patientRepository: ClinicalPatientRepositoryPort,
    private readonly realtimeNotifier: RealtimeNotifierPort,
  ) {}

  public async execute(input: AdmitPatientInput): Promise<ClinicalPatientProps> {
    const candidate = ClinicalPatient.create({
      id: randomUUID(),
      firstName: input.firstName,
      lastName: input.lastName,
      email: input.email,
      documentId: input.documentId,
      medicalRecordNumber: input.medicalRecordNumber,
      phone: input.phone ?? null,
      isActive: true,
      createdAt: new Date().toISOString(),
    });

    const duplicate = await this.patientRepository.findByEmailOrMrn(
      candidate.email,
      candidate.medicalRecordNumber,
    );
    if (duplicate) {
      throw new DomainConflictError(
        `Ya existe un paciente con correo '${candidate.email}' o expediente '${candidate.medicalRecordNumber}'.`,
      );
    }

    const saved = await this.patientRepository.save(candidate);
    const snapshot = saved.toSnapshot();
    this.realtimeNotifier.notify('patient_admitted', snapshot);
    return snapshot;
  }
}
