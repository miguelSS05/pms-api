import { z } from 'zod';

/**
 * Expresión regular estricta basada en RFC 5322 para validación de direcciones de correo.
 */
const RFC_5322_EMAIL_REGEX =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

/** Complejidad alfanumérica obligatoria: al menos una letra y al menos un dígito. */
const ALPHANUMERIC_COMPLEXITY_REGEX = /^(?=.*[A-Za-z])(?=.*\d).+$/;

const rfc5322EmailSchema = z
  .string({
    required_error: 'email es obligatorio',
    invalid_type_error: 'email debe ser una cadena de texto',
  })
  .trim()
  .toLowerCase()
  .max(150, 'email no debe exceder 150 caracteres')
  .email('email debe cumplir con el formato RFC 5322')
  .regex(RFC_5322_EMAIL_REGEX, 'email debe cumplir con el formato estándar RFC 5322');

const strongPasswordSchema = z
  .string({
    required_error: 'password es obligatorio',
    invalid_type_error: 'password debe ser una cadena de texto',
  })
  .min(8, 'password debe tener una longitud mínima de 8 caracteres')
  .max(128, 'password no debe exceder 128 caracteres')
  .regex(
    ALPHANUMERIC_COMPLEXITY_REGEX,
    'password debe contener complejidad alfanumérica (al menos una letra y un número)',
  );

/**
 * Esquema estricto para registro de usuarios (OWASP API3:2023).
 * Bloquea cualquier intento de Mass Assignment (ej. role, rights, isActive).
 */
export const RegisterUserSchema = z
  .object({
    firstName: z
      .string({
        required_error: 'firstName es obligatorio',
        invalid_type_error: 'firstName debe ser una cadena de texto',
      })
      .trim()
      .min(2, 'firstName debe tener al menos 2 caracteres')
      .max(100, 'firstName no debe exceder 100 caracteres'),
    lastName: z
      .string({
        required_error: 'lastName es obligatorio',
        invalid_type_error: 'lastName debe ser una cadena de texto',
      })
      .trim()
      .min(2, 'lastName debe tener al menos 2 caracteres')
      .max(100, 'lastName no debe exceder 100 caracteres'),
    email: rfc5322EmailSchema,
    password: strongPasswordSchema,
  })
  .strict();

/**
 * Esquema estricto para autenticación de usuarios en POST /api/v1/auth/login.
 */
export const LoginSchema = z
  .object({
    email: rfc5322EmailSchema,
    password: strongPasswordSchema,
  })
  .strict();

export type RegisterUserDto = z.infer<typeof RegisterUserSchema>;
export type LoginDto = z.infer<typeof LoginSchema>;

export interface AuthAccountRecord {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  passwordHash: string;
  role: string;
  rights: string[];
  createdAt: string;
}

export type PublicAuthAccount = Omit<AuthAccountRecord, 'passwordHash'>;

export interface LoginResponse {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: string;
  user: PublicAuthAccount;
}
