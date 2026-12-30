import { ClinicalAppointment } from '../entities/clinical-appointment.entity';
import { ClinicalPatient } from '../entities/clinical-patient.entity';

export interface ClinicalPatientRepositoryPort {
  save(patient: ClinicalPatient): Promise<ClinicalPatient>;
  findByEmailOrMrn(email: string, medicalRecordNumber: string): Promise<ClinicalPatient | null>;
  findById(id: string): Promise<ClinicalPatient | null>;
  findAll(): Promise<ClinicalPatient[]>;
}

export interface ClinicalAppointmentRepositoryPort {
  save(appointment: ClinicalAppointment): Promise<ClinicalAppointment>;
  findByDoctor(doctorName: string): Promise<ClinicalAppointment[]>;
  findById(id: string): Promise<ClinicalAppointment | null>;
  findAll(): Promise<ClinicalAppointment[]>;
}

export interface RealtimeNotifierPort {
  notify<T>(event: string, payload: T): void;
}
