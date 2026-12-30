import { DomainConflictError, DomainValidationError } from '../errors/domain.error';

export type ClinicalTriageLevel = 'EMERGENCY' | 'URGENT' | 'STANDARD';
export type ClinicalAppointmentStatus = 'SCHEDULED' | 'CONFIRMED' | 'COMPLETED' | 'CANCELLED';

export interface ClinicalAppointmentProps {
  readonly id: string;
  readonly patientId: string;
  readonly doctorName: string;
  readonly specialty: string;
  readonly triageLevel: ClinicalTriageLevel;
  readonly scheduledAt: string;
  readonly durationMinutes: number;
  readonly status: ClinicalAppointmentStatus;
  readonly decisionReason: string;
  readonly createdAt: string;
}

const VALID_TRIAGE: ReadonlySet<string> = new Set(['EMERGENCY', 'URGENT', 'STANDARD']);

/**
 * Entidad pura de dominio para Citas Médicas (Clean Architecture).
 * Aplica reglas clínicas objetivas y explicables (sin sesgos socioeconómicos ni geográficos).
 */
export class ClinicalAppointment {
  private constructor(private readonly props: ClinicalAppointmentProps) {}

  public static schedule(input: Omit<ClinicalAppointmentProps, 'status' | 'decisionReason'>): ClinicalAppointment {
    const doctorName = input.doctorName.trim();
    const specialty = input.specialty.trim();
    const scheduledMs = Date.parse(input.scheduledAt);

    if (input.patientId.trim().length < 4) {
      throw new DomainValidationError('El identificador del paciente es obligatorio.');
    }
    if (doctorName.length < 3 || specialty.length < 3) {
      throw new DomainValidationError(
        'El nombre del médico y la especialidad deben contener al menos 3 caracteres.',
      );
    }
    if (!VALID_TRIAGE.has(input.triageLevel)) {
      throw new DomainValidationError('Nivel de triage clínico inválido.');
    }
    if (Number.isNaN(scheduledMs)) {
      throw new DomainValidationError('La fecha programada de la cita debe ser ISO 8601 válida.');
    }
    if (!Number.isInteger(input.durationMinutes) || input.durationMinutes < 15 || input.durationMinutes > 240) {
      throw new DomainValidationError('La duración de la cita debe estar entre 15 y 240 minutos.');
    }

    const decisionReason =
      input.triageLevel === 'EMERGENCY'
        ? 'Asignación inmediata por criterio clínico objetivo: triage EMERGENCY.'
        : input.triageLevel === 'URGENT'
          ? 'Asignación prioritaria por criterio clínico objetivo: triage URGENT.'
          : 'Asignación estándar por orden de disponibilidad clínica: triage STANDARD.';

    return new ClinicalAppointment({
      ...input,
      doctorName,
      specialty,
      scheduledAt: new Date(scheduledMs).toISOString(),
      status: 'SCHEDULED',
      decisionReason,
    });
  }

  public cancel(): ClinicalAppointment {
    if (this.props.status === 'COMPLETED' || this.props.status === 'CANCELLED') {
      throw new DomainConflictError(
        `No es posible cancelar una cita en estado '${this.props.status}'.`,
      );
    }
    return new ClinicalAppointment({
      ...this.props,
      status: 'CANCELLED',
    });
  }

  public complete(): ClinicalAppointment {
    if (this.props.status === 'CANCELLED' || this.props.status === 'COMPLETED') {
      throw new DomainConflictError(
        `No es posible completar una cita en estado '${this.props.status}'.`,
      );
    }
    return new ClinicalAppointment({
      ...this.props,
      status: 'COMPLETED',
    });
  }

  public overlapsWith(otherScheduledAtIso: string, otherDurationMinutes: number): boolean {
    if (this.props.status === 'CANCELLED') {
      return false;
    }
    const startA = Date.parse(this.props.scheduledAt);
    const endA = startA + this.props.durationMinutes * 60_000;
    const startB = Date.parse(otherScheduledAtIso);
    const endB = startB + otherDurationMinutes * 60_000;
    return startA < endB && endA > startB;
  }

  public get id(): string {
    return this.props.id;
  }

  public get doctorName(): string {
    return this.props.doctorName;
  }

  public get status(): ClinicalAppointmentStatus {
    return this.props.status;
  }

  public toSnapshot(): ClinicalAppointmentProps {
    return { ...this.props };
  }
}
