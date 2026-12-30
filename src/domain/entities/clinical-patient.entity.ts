import { DomainValidationError } from '../errors/domain.error';

export interface ClinicalPatientProps {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly email: string;
  readonly documentId: string;
  readonly medicalRecordNumber: string;
  readonly phone: string | null;
  readonly isActive: boolean;
  readonly createdAt: string;
}

const SIMPLE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Entidad pura de dominio para Pacientes Clínicos (Clean Architecture).
 * Independiente de TypeORM, Express, Zod o cualquier librería externa.
 */
export class ClinicalPatient {
  private constructor(private readonly props: ClinicalPatientProps) {}

  public static create(input: ClinicalPatientProps): ClinicalPatient {
    const firstName = input.firstName.trim();
    const lastName = input.lastName.trim();
    const email = input.email.trim().toLowerCase();
    const documentId = input.documentId.trim();
    const mrn = input.medicalRecordNumber.trim();

    if (firstName.length < 2 || lastName.length < 2) {
      throw new DomainValidationError(
        'El nombre y apellido del paciente deben contener al menos 2 caracteres.',
      );
    }
    if (!SIMPLE_EMAIL_REGEX.test(email)) {
      throw new DomainValidationError('El correo electrónico del paciente no tiene formato válido.');
    }
    if (documentId.length < 4 || mrn.length < 4) {
      throw new DomainValidationError(
        'El documento de identidad y el número de expediente deben tener al menos 4 caracteres.',
      );
    }

    return new ClinicalPatient({
      ...input,
      firstName,
      lastName,
      email,
      documentId,
      medicalRecordNumber: mrn,
      phone: input.phone ? input.phone.trim() : null,
    });
  }

  public get id(): string {
    return this.props.id;
  }

  public get email(): string {
    return this.props.email;
  }

  public get medicalRecordNumber(): string {
    return this.props.medicalRecordNumber;
  }

  public get fullName(): string {
    return `${this.props.firstName} ${this.props.lastName}`;
  }

  public toSnapshot(): ClinicalPatientProps {
    return { ...this.props };
  }
}
