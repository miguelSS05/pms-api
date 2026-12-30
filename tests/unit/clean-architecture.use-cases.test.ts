import { expect } from 'chai';
import sinon from 'sinon';
import { AdmitPatientUseCase, ScheduleAppointmentUseCase } from '../../src/application';
import {
  ClinicalAppointment,
  ClinicalPatient,
  DomainConflictError,
  DomainNotFoundError,
  DomainValidationError,
  RealtimeNotifierPort,
} from '../../src/domain';
import {
  InMemoryClinicalAppointmentRepository,
  InMemoryClinicalPatientRepository,
} from '../../src/infrastructure';

describe('Unit | Clean Architecture Domain Entities & Application Use Cases', () => {
  let patientRepo: InMemoryClinicalPatientRepository;
  let appointmentRepo: InMemoryClinicalAppointmentRepository;
  let notifySpy: sinon.SinonSpy;
  let notifier: RealtimeNotifierPort;

  beforeEach(() => {
    patientRepo = new InMemoryClinicalPatientRepository();
    appointmentRepo = new InMemoryClinicalAppointmentRepository();
    notifySpy = sinon.spy();
    notifier = {
      notify: <T>(event: string, payload: T): void => {
        notifySpy(event, payload);
      },
    };
  });

  afterEach(() => {
    sinon.restore();
    patientRepo.clear();
    appointmentRepo.clear();
  });

  describe('AdmitPatientUseCase & ClinicalPatient Entity', () => {
    it('admite un paciente válido, lo persiste en el puerto repositorio y emite patient_admitted', async () => {
      const useCase = new AdmitPatientUseCase(patientRepo, notifier);

      const admitted = await useCase.execute({
        firstName: 'Camila',
        lastName: 'Vargas',
        email: 'CAMILA.VARGAS@clinica.local',
        documentId: 'CURP-VARC960812',
        medicalRecordNumber: 'EXP-CA-001',
        phone: '+52-668-555-0101',
      });

      expect(admitted.email).to.equal('camila.vargas@clinica.local');
      expect(admitted.isActive).to.equal(true);
      expect(notifySpy.calledOnceWith('patient_admitted', admitted)).to.equal(true);

      const stored = await patientRepo.findById(admitted.id);
      expect(stored?.fullName).to.equal('Camila Vargas');
      expect(await patientRepo.findAll()).to.have.lengthOf(1);
    });

    it('rechaza correo o expediente duplicado con DomainConflictError (409)', async () => {
      const useCase = new AdmitPatientUseCase(patientRepo, notifier);
      await useCase.execute({
        firstName: 'Camila',
        lastName: 'Vargas',
        email: 'camila@clinica.local',
        documentId: 'CURP-VARC960812',
        medicalRecordNumber: 'EXP-CA-002',
      });

      let err: unknown;
      try {
        await useCase.execute({
          firstName: 'Otra',
          lastName: 'Persona',
          email: 'camila@clinica.local',
          documentId: 'CURP-OTRA990101',
          medicalRecordNumber: 'EXP-CA-003',
        });
      } catch (captured: unknown) {
        err = captured;
      }

      expect(err).to.be.instanceOf(DomainConflictError);
      expect((err as DomainConflictError).httpStatus).to.equal(409);
    });

    it('valida invariantes de dominio (nombre corto, email inválido y documento corto)', () => {
      expect(() =>
        ClinicalPatient.create({
          id: 'p-1',
          firstName: 'A',
          lastName: 'Vargas',
          email: 'a@b.com',
          documentId: 'CURP-1234',
          medicalRecordNumber: 'EXP-1234',
          phone: null,
          isActive: true,
          createdAt: new Date().toISOString(),
        }),
      ).to.throw(DomainValidationError);

      expect(() =>
        ClinicalPatient.create({
          id: 'p-2',
          firstName: 'Ana',
          lastName: 'Vargas',
          email: 'correo-invalido',
          documentId: 'CURP-1234',
          medicalRecordNumber: 'EXP-1234',
          phone: null,
          isActive: true,
          createdAt: new Date().toISOString(),
        }),
      ).to.throw(DomainValidationError);

      expect(() =>
        ClinicalPatient.create({
          id: 'p-3',
          firstName: 'Ana',
          lastName: 'Vargas',
          email: 'ana@clinica.local',
          documentId: '12',
          medicalRecordNumber: '12',
          phone: null,
          isActive: true,
          createdAt: new Date().toISOString(),
        }),
      ).to.throw(DomainValidationError);
    });
  });

  describe('ScheduleAppointmentUseCase & ClinicalAppointment Entity', () => {
    it('agenda citas para todos los niveles de triage con decisionReason transparente y detecta traslapes', async () => {
      const useCase = new ScheduleAppointmentUseCase(appointmentRepo, notifier);

      const emergency = await useCase.schedule({
        patientId: 'patient-001',
        doctorName: 'Dra. Elena Ruiz',
        specialty: 'Cardiología',
        triageLevel: 'EMERGENCY',
        scheduledAt: '2026-12-30T10:00:00.000Z',
        durationMinutes: 30,
      });
      expect(emergency.decisionReason).to.include('EMERGENCY');
      expect(notifySpy.calledWith('appointment_scheduled', emergency)).to.equal(true);

      const urgent = await useCase.schedule({
        patientId: 'patient-002',
        doctorName: 'Dra. Elena Ruiz',
        specialty: 'Cardiología',
        triageLevel: 'URGENT',
        scheduledAt: '2026-12-30T10:30:00.000Z',
        durationMinutes: 30,
      });
      expect(urgent.decisionReason).to.include('URGENT');

      const standard = await useCase.schedule({
        patientId: 'patient-003',
        doctorName: 'Dr. Marcos Leal',
        specialty: 'Medicina Interna',
        triageLevel: 'STANDARD',
        scheduledAt: '2026-12-30T10:00:00.000Z',
        durationMinutes: 45,
      });
      expect(standard.decisionReason).to.include('STANDARD');

      // Conflicto de horario con Dra. Elena Ruiz (10:15 traslapa con 10:00-10:30)
      let overlapErr: unknown;
      try {
        await useCase.schedule({
          patientId: 'patient-004',
          doctorName: 'Dra. Elena Ruiz',
          specialty: 'Cardiología',
          triageLevel: 'STANDARD',
          scheduledAt: '2026-12-30T10:15:00.000Z',
          durationMinutes: 30,
        });
      } catch (captured: unknown) {
        overlapErr = captured;
      }
      expect(overlapErr).to.be.instanceOf(DomainConflictError);

      expect(await useCase.list()).to.have.lengthOf(3);
    });

    it('gestiona transiciones cancel/complete, libera horario tras cancelar y rechaza estados inválidos o 404', async () => {
      const useCase = new ScheduleAppointmentUseCase(appointmentRepo, notifier);

      const created = await useCase.schedule({
        patientId: 'patient-010',
        doctorName: 'Dr. Luis Soto',
        specialty: 'Pediatría',
        triageLevel: 'STANDARD',
        scheduledAt: '2026-12-30T14:00:00.000Z',
        durationMinutes: 30,
      });

      const cancelled = await useCase.cancel(created.id);
      expect(cancelled.status).to.equal('CANCELLED');
      expect(notifySpy.calledWith('appointment_updated', cancelled)).to.equal(true);

      // Re-agendar el mismo horario ahora debe permitirse porque la previa fue CANCELLED
      const rescheduled = await useCase.schedule({
        patientId: 'patient-011',
        doctorName: 'Dr. Luis Soto',
        specialty: 'Pediatría',
        triageLevel: 'URGENT',
        scheduledAt: '2026-12-30T14:00:00.000Z',
        durationMinutes: 30,
      });
      const completed = await useCase.complete(rescheduled.id);
      expect(completed.status).to.equal('COMPLETED');

      // Doble cancelación y doble completado lanzan DomainConflictError
      let conflictErr: unknown;
      try {
        await useCase.cancel(completed.id);
      } catch (e: unknown) {
        conflictErr = e;
      }
      expect(conflictErr).to.be.instanceOf(DomainConflictError);

      let completeErr: unknown;
      try {
        await useCase.complete(cancelled.id);
      } catch (e: unknown) {
        completeErr = e;
      }
      expect(completeErr).to.be.instanceOf(DomainConflictError);

      // Inexistente lanza DomainNotFoundError
      let notFoundErr: unknown;
      try {
        await useCase.cancel('non-existent-id');
      } catch (e: unknown) {
        notFoundErr = e;
      }
      expect(notFoundErr).to.be.instanceOf(DomainNotFoundError);

      let notFoundCompleteErr: unknown;
      try {
        await useCase.complete('non-existent-id');
      } catch (e: unknown) {
        notFoundCompleteErr = e;
      }
      expect(notFoundCompleteErr).to.be.instanceOf(DomainNotFoundError);
    });

    it('rechaza invariantes inválidos al construir ClinicalAppointment', () => {
      const base = {
        id: 'a-1',
        patientId: 'patient-1',
        doctorName: 'Dra. Ana',
        specialty: 'Neurología',
        triageLevel: 'STANDARD' as const,
        scheduledAt: '2026-12-30T16:00:00.000Z',
        durationMinutes: 30,
        createdAt: new Date().toISOString(),
      };

      expect(() => ClinicalAppointment.schedule({ ...base, patientId: 'p' })).to.throw(
        DomainValidationError,
      );
      expect(() => ClinicalAppointment.schedule({ ...base, doctorName: 'Dr' })).to.throw(
        DomainValidationError,
      );
      expect(() =>
        ClinicalAppointment.schedule({ ...base, scheduledAt: 'not-a-date' }),
      ).to.throw(DomainValidationError);
      expect(() => ClinicalAppointment.schedule({ ...base, durationMinutes: 5 })).to.throw(
        DomainValidationError,
      );
    });
  });
});
