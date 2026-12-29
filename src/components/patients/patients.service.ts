import { ConflictError, NotFoundError } from '../../core/errors';
import { buildPaginationLinks, HateoasLinks } from '../../core/hateoas';
import { buildPaginatedResponse, PaginationQueryDto } from '../../core/validation';
import { WebSocketGateway } from '../../gateways';
import {
  CreatePatientDto,
  PaginatedPatientsResource,
  PatientRecord,
  PatientResource,
} from './patients.dto';
import { PatientsRepository } from './patients.repository';

export const PATIENTS_CACHE_LATEST_KEY = 'pms:patients:latest';

export function buildPatientCacheKey(patientId: string): string {
  return `pms:patient:${patientId}`;
}

export interface PatientsCachePort {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<unknown>;
}

export function buildPatientLinks(patient: PatientRecord): HateoasLinks {
  return {
    self: {
      href: `/api/v1/patients/${patient.id}`,
      method: 'GET',
      title: 'Detalle del paciente',
    },
    collection: {
      href: '/api/v1/patients',
      method: 'GET',
      title: 'Listado de pacientes',
    },
  };
}

export class PatientsService {
  constructor(
    private readonly repository: PatientsRepository,
    private readonly cache?: PatientsCachePort,
  ) {}

  public async createPatient(dto: CreatePatientDto): Promise<PatientResource> {
    const existing = await this.repository.findByEmailOrMrn(
      dto.email,
      dto.medicalRecordNumber,
    );
    if (existing) {
      throw new ConflictError(
        `Ya existe un paciente registrado con el correo '${dto.email}' o expediente '${dto.medicalRecordNumber}'.`,
      );
    }

    const created = await this.repository.create(dto);
    await this.writePatientCache(created);

    const resource = this.toResource(created, false);
    // Notificación instantánea en tiempo real vía WebSocket (RFC 6455) a clientes conectados
    WebSocketGateway.getInstance().broadcast('patient_admitted', resource);

    return resource;
  }

  public async listPatients(query: PaginationQueryDto): Promise<PaginatedPatientsResource> {
    const all = await this.repository.findAllActive();
    const paginated = buildPaginatedResponse(all, query.page, query.limit);
    const cachedLatestPatientId = await this.readCacheValue(PATIENTS_CACHE_LATEST_KEY);

    return {
      data: paginated.data.map((item) => this.toResource(item)),
      meta: paginated.meta,
      persistence: {
        database: this.repository.getPersistenceEngine(),
        cacheKey: PATIENTS_CACHE_LATEST_KEY,
        cachedLatestPatientId,
      },
      _links: buildPaginationLinks({
        basePath: '/api/v1/patients',
        page: paginated.meta.page,
        limit: paginated.meta.limit,
        totalPages: paginated.meta.totalPages,
      }),
    };
  }

  public async getPatientById(id: string): Promise<PatientResource> {
    const cacheKey = buildPatientCacheKey(id);
    const cachedRaw = await this.readCacheValue(cacheKey);
    if (cachedRaw) {
      try {
        const parsed = JSON.parse(cachedRaw) as PatientRecord;
        if (parsed && typeof parsed.id === 'string') {
          return this.toResource(parsed, true);
        }
      } catch {
        // Ignora valor corrupto en caché y consulta fuente de verdad en PostgreSQL
      }
    }

    const found = await this.repository.findById(id);
    if (!found) {
      throw new NotFoundError(`Patient with id '${id}' was not found.`);
    }

    await this.writePatientCache(found);
    return this.toResource(found, false);
  }

  private async writePatientCache(patient: PatientRecord): Promise<void> {
    if (!this.cache) {
      return;
    }

    try {
      await this.cache.set(buildPatientCacheKey(patient.id), JSON.stringify(patient));
      await this.cache.set(PATIENTS_CACHE_LATEST_KEY, patient.id);
    } catch (error: unknown) {
      console.warn('[PatientsService] Redis cache write skipped:', error);
    }
  }

  private async readCacheValue(key: string): Promise<string | null> {
    if (!this.cache) {
      return null;
    }

    try {
      return await this.cache.get(key);
    } catch (error: unknown) {
      console.warn('[PatientsService] Redis cache read skipped:', error);
      return null;
    }
  }

  private toResource(patient: PatientRecord, cacheHit?: boolean): PatientResource {
    return {
      ...patient,
      ...(cacheHit !== undefined ? { cacheHit } : {}),
      persistenceEngine: this.repository.getPersistenceEngine(),
      _links: buildPatientLinks(patient),
    };
  }
}
