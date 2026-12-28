import { expect } from 'chai';
import sinon from 'sinon';
import {
  buildPatientCacheKey,
  CreatePatientDto,
  PatientRecord,
  PATIENTS_CACHE_LATEST_KEY,
  PatientsCachePort,
  PatientsRepository,
  PatientsService,
} from '../../src/components/patients';
import { ConflictError, NotFoundError } from '../../src/core/errors';

function makePatientDto(overrides: Partial<CreatePatientDto> = {}): CreatePatientDto {
  return {
    firstName: 'Sofía',
    lastName: 'Hernández',
    email: 'sofia.hernandez@clinica.local',
    documentId: 'CURP-HELS900101',
    phone: '+52-667-555-0199',
    medicalRecordNumber: 'EXP-2026-0001',
    ...overrides,
  };
}

function makePatientRecord(overrides: Partial<PatientRecord> = {}): PatientRecord {
  const now = '2026-12-27T23:00:00.000Z';
  return {
    id: '550e8400-e29b-41d4-a716-446655440555',
    firstName: 'Sofía',
    lastName: 'Hernández',
    email: 'sofia.hernandez@clinica.local',
    documentId: 'CURP-HELS900101',
    phone: '+52-667-555-0199',
    medicalRecordNumber: 'EXP-2026-0001',
    isActive: true,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('Unit | PatientsService (Persistencia PostgreSQL/Memoria y Caché Redis AOF)', () => {
  let repo: PatientsRepository;
  let cacheStore: Map<string, string>;
  let cache: PatientsCachePort;
  let service: PatientsService;

  beforeEach(() => {
    repo = new PatientsRepository();
    cacheStore = new Map<string, string>();
    cache = {
      get: async (key: string): Promise<string | null> => cacheStore.get(key) ?? null,
      set: async (key: string, value: string): Promise<string> => {
        cacheStore.set(key, value);
        return 'OK';
      },
    };
    service = new PatientsService(repo, cache);
  });

  afterEach(() => {
    sinon.restore();
  });

  it('persiste el paciente en el repositorio y escribe las llaves AOF en Redis', async () => {
    const persisted = makePatientRecord();
    sinon.stub(repo, 'findByEmailOrMrn').resolves(undefined);
    const createStub = sinon.stub(repo, 'create').resolves(persisted);

    const created = await service.createPatient(makePatientDto());

    expect(createStub.calledOnce).to.equal(true);
    expect(created.id).to.equal(persisted.id);
    expect(created._links['self']?.href).to.equal(`/api/v1/patients/${persisted.id}`);
    expect(cacheStore.get(PATIENTS_CACHE_LATEST_KEY)).to.equal(persisted.id);
    expect(cacheStore.has(buildPatientCacheKey(persisted.id))).to.equal(true);
  });

  it('recupera el paciente desde la caché Redis (cacheHit=true) sin consultar la BD', async () => {
    const persisted = makePatientRecord();
    cacheStore.set(buildPatientCacheKey(persisted.id), JSON.stringify(persisted));
    const findByIdStub = sinon.stub(repo, 'findById');

    const result = await service.getPatientById(persisted.id);

    expect(result.id).to.equal(persisted.id);
    expect(result.cacheHit).to.equal(true);
    expect(findByIdStub.called).to.equal(false);
  });

  it('consulta el repositorio ante cache miss, hidrata Redis y rechaza inexistentes con 404', async () => {
    const persisted = makePatientRecord();
    sinon.stub(repo, 'findById').onFirstCall().resolves(persisted).onSecondCall().resolves(undefined);

    const fetched = await service.getPatientById(persisted.id);
    expect(fetched.cacheHit).to.equal(false);
    expect(cacheStore.has(buildPatientCacheKey(persisted.id))).to.equal(true);

    let capturedError: unknown;
    try {
      await service.getPatientById('missing-patient-id');
    } catch (error: unknown) {
      capturedError = error;
    }
    expect(capturedError).to.be.instanceOf(NotFoundError);
  });

  it('rechaza correo o expediente duplicado con ConflictError (409) y expone metadatos AOF en listPatients', async () => {
    const existing = makePatientRecord();
    sinon.stub(repo, 'findByEmailOrMrn').resolves(existing);

    let capturedError: unknown;
    try {
      await service.createPatient(makePatientDto());
    } catch (error: unknown) {
      capturedError = error;
    }
    expect(capturedError).to.be.instanceOf(ConflictError);

    sinon.stub(repo, 'findAllActive').resolves([existing]);
    cacheStore.set(PATIENTS_CACHE_LATEST_KEY, existing.id);

    const list = await service.listPatients({ page: 1, limit: 10 });
    expect(list.data).to.have.lengthOf(1);
    expect(list.persistence.cachedLatestPatientId).to.equal(existing.id);
    expect(list.persistence.cacheKey).to.equal(PATIENTS_CACHE_LATEST_KEY);
  });
});
