import bcrypt from 'bcrypt';
import { expect } from 'chai';
import sinon from 'sinon';
import { AuthAccountRecord, AuthRepository, AuthService } from '../../src/components/auth';
import { ConflictError, UnauthorizedError } from '../../src/core/errors';
import { signAccessToken, verifyAccessToken } from '../../src/middlewares/auth.middleware';
import { hasPermission } from '../../src/middlewares/rbac.middleware';

describe('Unit | AuthService, JWT & RBAC (Sinon.js Test Boundaries)', () => {
  let repo: AuthRepository;
  let service: AuthService;

  beforeEach(() => {
    repo = new AuthRepository();
    service = new AuthService(repo);
  });

  afterEach(() => {
    sinon.restore();
  });

  describe('register()', () => {
    it('hashea la contraseña con bcrypt (10 rondas), persiste el usuario y oculta passwordHash', async () => {
      sinon.stub(repo, 'findByEmail').returns(undefined);
      const saveStub = sinon
        .stub(repo, 'save')
        .callsFake((account: AuthAccountRecord) => ({ ...account }));

      const created = await service.register({
        firstName: 'Ana',
        lastName: 'Torres',
        email: 'ana.torres@pms.local',
        password: 'Password123!',
      });

      expect(saveStub.calledOnce).to.equal(true);
      const persisted = saveStub.firstCall.args[0];

      expect(persisted.passwordHash).to.be.a('string');
      expect(persisted.passwordHash).to.not.equal('Password123!');
      expect(persisted.passwordHash.startsWith('$2b$10$')).to.equal(true);
      expect(await bcrypt.compare('Password123!', persisted.passwordHash)).to.equal(true);

      expect(created.email).to.equal('ana.torres@pms.local');
      expect(created.role).to.equal('GUEST');
      expect('passwordHash' in created).to.equal(false);
    });

    it('lanza ConflictError (409) si el correo electrónico ya existe en el repositorio', async () => {
      sinon.stub(repo, 'findByEmail').returns({
        id: 'u-1',
        firstName: 'Ana',
        lastName: 'Torres',
        email: 'ana.torres@pms.local',
        passwordHash: '$2b$10$existinghash',
        role: 'GUEST',
        rights: ['rooms:read'],
        createdAt: new Date().toISOString(),
      });
      const saveStub = sinon.stub(repo, 'save');

      let capturedError: unknown;
      try {
        await service.register({
          firstName: 'Ana',
          lastName: 'Torres',
          email: 'ana.torres@pms.local',
          password: 'Password123!',
        });
      } catch (error: unknown) {
        capturedError = error;
      }

      expect(capturedError).to.be.instanceOf(ConflictError);
      expect(saveStub.called).to.equal(false);
    });
  });

  describe('login()', () => {
    it('emite un token JWT HS256 válido con claims de usuario, rol y derechos cuando las credenciales coinciden', async () => {
      const passwordHash = await bcrypt.hash('SecretPass1!', 4);
      const account: AuthAccountRecord = {
        id: '00000000-0000-4000-8000-000000000010',
        firstName: 'Super',
        lastName: 'Admin',
        email: 'admin@uas.edu.mx',
        passwordHash,
        role: 'SUPER_ADMIN',
        rights: ['*:*'],
        createdAt: new Date().toISOString(),
      };

      sinon.stub(repo, 'findByEmail').returns(account);

      const response = await service.login({
        email: 'admin@uas.edu.mx',
        password: 'SecretPass1!',
      });

      expect(response.tokenType).to.equal('Bearer');
      expect(response.accessToken).to.be.a('string');
      expect(response.user.email).to.equal('admin@uas.edu.mx');
      expect('passwordHash' in response.user).to.equal(false);

      const verified = verifyAccessToken(response.accessToken);
      expect(verified.id).to.equal(account.id);
      expect(verified.email).to.equal('admin@uas.edu.mx');
      expect(verified.role).to.equal('SUPER_ADMIN');
      expect(verified.rights).to.deep.equal(['*:*']);
    });

    it('lanza UnauthorizedError (401) si el usuario no existe', async () => {
      sinon.stub(repo, 'findByEmail').returns(undefined);

      let capturedError: unknown;
      try {
        await service.login({
          email: 'ghost@pms.local',
          password: 'Password123!',
        });
      } catch (error: unknown) {
        capturedError = error;
      }

      expect(capturedError).to.be.instanceOf(UnauthorizedError);
    });

    it('lanza UnauthorizedError (401) si la contraseña no coincide con el hash bcrypt', async () => {
      const passwordHash = await bcrypt.hash('CorrectPass1!', 4);
      sinon.stub(repo, 'findByEmail').returns({
        id: 'u-2',
        firstName: 'Carlos',
        lastName: 'Vega',
        email: 'carlos@pms.local',
        passwordHash,
        role: 'GUEST',
        rights: ['rooms:read'],
        createdAt: new Date().toISOString(),
      });

      let capturedError: unknown;
      try {
        await service.login({
          email: 'carlos@pms.local',
          password: 'WrongPassword9!',
        });
      } catch (error: unknown) {
        capturedError = error;
      }

      expect(capturedError).to.be.instanceOf(UnauthorizedError);
    });
  });

  describe('JWT helper & RBAC hasPermission()', () => {
    it('firma y verifica tokens HS256 y rechaza tokens corruptos o manipulados', () => {
      const token = signAccessToken({
        id: 'u-jwt-1',
        email: 'manager@pms.local',
        role: 'MANAGER',
        rights: ['bookings:*', 'rooms:read'],
      });
      const claims = verifyAccessToken(token);
      expect(claims.role).to.equal('MANAGER');

      expect(() => verifyAccessToken('not.a.valid.jwt')).to.throw(UnauthorizedError);
    });

    it('evalúa permisos exactos, comodines de recurso (bookings:*) y superusuario (*:*)', () => {
      expect(hasPermission(['*:*'], 'bookings:create')).to.equal(true);
      expect(hasPermission(['bookings:*'], 'bookings:cancel')).to.equal(true);
      expect(hasPermission(['bookings:read'], 'bookings:read')).to.equal(true);
      expect(hasPermission(['rooms:read'], 'bookings:create')).to.equal(false);
      expect(hasPermission([], 'bookings:create')).to.equal(false);
    });
  });
});
