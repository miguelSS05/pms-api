import { randomUUID } from 'node:crypto';
import {
  ClinicalAppointment,
  ClinicalAppointmentProps,
  ClinicalAppointmentRepositoryPort,
  ClinicalTriageLevel,
  DomainConflictError,
  DomainNotFoundError,
  RealtimeNotifierPort,
} from '../../domain';

export interface ScheduleAppointmentInput {
  patientId: string;
  doctorName: string;
  specialty: string;
  triageLevel: ClinicalTriageLevel;
  scheduledAt: string;
  durationMinutes: number;
}

/**
 * Caso de uso puro de aplicación: Agendamiento y Ciclo de Vida de Citas Médicas.
 * Verifica colisiones horarias por médico y difunde eventos en tiempo real.
 */
export class ScheduleAppointmentUseCase {
  constructor(
    private readonly appointmentRepository: ClinicalAppointmentRepositoryPort,
    private readonly realtimeNotifier: RealtimeNotifierPort,
  ) {}

  public async schedule(input: ScheduleAppointmentInput): Promise<ClinicalAppointmentProps> {
    const appointment = ClinicalAppointment.schedule({
      id: randomUUID(),
      patientId: input.patientId,
      doctorName: input.doctorName,
      specialty: input.specialty,
      triageLevel: input.triageLevel,
      scheduledAt: input.scheduledAt,
      durationMinutes: input.durationMinutes,
      createdAt: new Date().toISOString(),
    });

    const doctorSchedule = await this.appointmentRepository.findByDoctor(appointment.doctorName);
    const hasConflict = doctorSchedule.some((existing) =>
      existing.overlapsWith(appointment.toSnapshot().scheduledAt, input.durationMinutes),
    );
    if (hasConflict) {
      throw new DomainConflictError(
        `El médico '${appointment.doctorName}' ya tiene una cita programada en el horario solicitado.`,
      );
    }

    const saved = await this.appointmentRepository.save(appointment);
    const snapshot = saved.toSnapshot();
    this.realtimeNotifier.notify('appointment_scheduled', snapshot);
    return snapshot;
  }

  public async list(): Promise<ClinicalAppointmentProps[]> {
    const all = await this.appointmentRepository.findAll();
    return all.map((item) => item.toSnapshot());
  }

  public async cancel(appointmentId: string): Promise<ClinicalAppointmentProps> {
    const existing = await this.appointmentRepository.findById(appointmentId);
    if (!existing) {
      throw new DomainNotFoundError(`La cita '${appointmentId}' no fue encontrada.`);
    }

    const cancelled = existing.cancel();
    const saved = await this.appointmentRepository.save(cancelled);
    const snapshot = saved.toSnapshot();
    this.realtimeNotifier.notify('appointment_updated', snapshot);
    return snapshot;
  }

  public async complete(appointmentId: string): Promise<ClinicalAppointmentProps> {
    const existing = await this.appointmentRepository.findById(appointmentId);
    if (!existing) {
      throw new DomainNotFoundError(`La cita '${appointmentId}' no fue encontrada.`);
    }

    const completed = existing.complete();
    const saved = await this.appointmentRepository.save(completed);
    const snapshot = saved.toSnapshot();
    this.realtimeNotifier.notify('appointment_updated', snapshot);
    return snapshot;
  }
}
