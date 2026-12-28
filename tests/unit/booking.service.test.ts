import { expect } from 'chai';
import sinon from 'sinon';
import {
  BookingRecord,
  BookingService,
  BookingsRepository,
  BookingStatus,
  CreateBookingDto,
  PaymentMethod,
} from '../../src/components/bookings';
import { ConflictError, NotFoundError, ValidationError } from '../../src/core/errors';
import { BookingEmailDispatcher } from '../../src/queues';

const HOTEL_ID = '550e8400-e29b-41d4-a716-446655440000';
const ROOM_ID = '550e8400-e29b-41d4-a716-446655440101';
const GUEST_ID = '550e8400-e29b-41d4-a716-446655440202';
const BOOKING_ID = '550e8400-e29b-41d4-a716-446655440303';

function makeBookingDto(overrides: Partial<CreateBookingDto> = {}): CreateBookingDto {
  return {
    hotelId: HOTEL_ID,
    roomId: ROOM_ID,
    guestId: GUEST_ID,
    guestName: 'Elena Morales',
    guestEmail: 'elena.morales@pms.local',
    guestsCount: 2,
    totalAmount: 450,
    checkInDate: new Date('2026-11-10T15:00:00.000Z'),
    checkOutDate: new Date('2026-11-13T11:00:00.000Z'),
    ...overrides,
  };
}

function makeBookingRecord(overrides: Partial<BookingRecord> = {}): BookingRecord {
  const now = '2026-10-01T12:00:00.000Z';
  return {
    id: BOOKING_ID,
    hotelId: HOTEL_ID,
    roomId: ROOM_ID,
    guestId: GUEST_ID,
    guestName: 'Elena Morales',
    guestEmail: 'elena.morales@pms.local',
    guestsCount: 2,
    checkInDate: '2026-11-10T15:00:00.000Z',
    checkOutDate: '2026-11-13T11:00:00.000Z',
    totalAmount: 450,
    status: BookingStatus.CONFIRMED,
    paymentReference: null,
    paidAt: null,
    createdBy: 'actor-01',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('Unit | BookingService (F.I.R.S.T. & Sinon.js Test Boundaries)', () => {
  let repo: BookingsRepository;
  let service: BookingService;

  beforeEach(() => {
    repo = new BookingsRepository();
    service = new BookingService(repo);
  });

  afterEach(() => {
    sinon.restore();
  });

  describe('validateStayDates()', () => {
    it('calcula correctamente el número de noches cuando check-out es posterior a check-in', () => {
      const nights = service.validateStayDates(
        new Date('2026-11-10T15:00:00.000Z'),
        new Date('2026-11-13T15:00:00.000Z'),
      );
      expect(nights).to.equal(3);
    });

    it('lanza ValidationError si check-out es igual o anterior a check-in', () => {
      const sameDate = new Date('2026-11-10T15:00:00.000Z');
      expect(() => service.validateStayDates(sameDate, sameDate)).to.throw(ValidationError);

      expect(() =>
        service.validateStayDates(
          new Date('2026-11-15T15:00:00.000Z'),
          new Date('2026-11-10T15:00:00.000Z'),
        ),
      ).to.throw(ValidationError);
    });

    it('lanza ValidationError ante objetos Date inválidos (NaN)', () => {
      expect(() =>
        service.validateStayDates(new Date('invalid-date'), new Date('2026-11-12T11:00:00.000Z')),
      ).to.throw(ValidationError);
    });
  });

  describe('calculateRate()', () => {
    it('calcula subtotal, IVA (16%) y total para estancia estándar sin recargos', () => {
      const result = service.calculateRate(
        new Date('2026-11-10T15:00:00.000Z'),
        new Date('2026-11-13T15:00:00.000Z'),
        150,
      );

      expect(result.nights).to.equal(3);
      expect(result.subtotal).to.equal(450);
      expect(result.extraGuestCharge).to.equal(0);
      expect(result.discount).to.equal(0);
      expect(result.taxAmount).to.equal(72);
      expect(result.totalAmount).to.equal(522);
    });

    it('aplica cargo por huéspedes extra (> 2) y descuento 10% en estancias >= 7 noches', () => {
      const result = service.calculateRate(
        new Date('2026-11-01T15:00:00.000Z'),
        new Date('2026-11-08T15:00:00.000Z'),
        100,
        { guestsCount: 4, extraGuestFeePerNight: 25, taxRate: 0.16 },
      );

      // 7 noches * 100 = 700; 2 huéspedes extra * 25 * 7 = 350; bruto = 1050
      // descuento 10% = 105; base gravable = 945; IVA 16% = 151.20; total = 1096.20
      expect(result.nights).to.equal(7);
      expect(result.subtotal).to.equal(700);
      expect(result.extraGuestCharge).to.equal(350);
      expect(result.discount).to.equal(105);
      expect(result.taxAmount).to.equal(151.2);
      expect(result.totalAmount).to.equal(1096.2);
    });

    it('rechaza tarifas por noche menores o iguales a cero o no finitas', () => {
      expect(() =>
        service.calculateRate(
          new Date('2026-11-10T15:00:00.000Z'),
          new Date('2026-11-12T15:00:00.000Z'),
          0,
        ),
      ).to.throw(ValidationError);

      expect(() =>
        service.calculateRate(
          new Date('2026-11-10T15:00:00.000Z'),
          new Date('2026-11-12T15:00:00.000Z'),
          Number.POSITIVE_INFINITY,
        ),
      ).to.throw(ValidationError);
    });
  });

  describe('checkRoomAvailability() con Stubs de Sinon.js', () => {
    it('retorna true cuando no existen reservas traslapadas en el repositorio', async () => {
      const overlapStub = sinon.stub(repo, 'findOverlappingBookings').resolves([]);

      const available = await service.checkRoomAvailability(
        ROOM_ID,
        new Date('2026-12-01T15:00:00.000Z'),
        new Date('2026-12-04T11:00:00.000Z'),
      );

      expect(available).to.equal(true);
      expect(overlapStub.calledOnceWithExactly(
        ROOM_ID,
        new Date('2026-12-01T15:00:00.000Z'),
        new Date('2026-12-04T11:00:00.000Z'),
      )).to.equal(true);
    });

    it('retorna false cuando existe al menos una reserva activa traslapada', async () => {
      sinon.stub(repo, 'findOverlappingBookings').resolves([makeBookingRecord()]);

      const available = await service.checkRoomAvailability(
        ROOM_ID,
        new Date('2026-11-11T15:00:00.000Z'),
        new Date('2026-11-14T11:00:00.000Z'),
      );

      expect(available).to.equal(false);
    });
  });

  describe('reserveRoom() con sinon.stub(repo, "create").resolves(...)', () => {
    it('valida disponibilidad, calcula tarifa, persiste vía repo.create y retorna HATEOAS _links', async () => {
      const dto = makeBookingDto({
        checkInDate: new Date('2026-11-10T15:00:00.000Z'),
        checkOutDate: new Date('2026-11-12T15:00:00.000Z'),
      });
      const persisted = makeBookingRecord({ totalAmount: 348 });

      const overlapStub = sinon.stub(repo, 'findOverlappingBookings').resolves([]);
      const createStub = sinon.stub(repo, 'create').resolves(persisted);

      const enqueueStub = sinon.stub().resolves({ jobId: `booking-${BOOKING_ID}-email` });
      const dispatcher: BookingEmailDispatcher = {
        enqueueBookingConfirmationEmail: enqueueStub,
      };
      const serviceWithQueue = new BookingService(repo, dispatcher);

      const created = await serviceWithQueue.reserveRoom(dto, 150, 'user-admin');

      expect(overlapStub.calledOnce).to.equal(true);
      expect(createStub.calledOnce).to.equal(true);
      expect(createStub.firstCall.args[0].totalAmount).to.equal(348);
      expect(created.id).to.equal(BOOKING_ID);
      expect(created.status).to.equal(BookingStatus.CONFIRMED);
      expect(created._links['self']?.href).to.equal(`/api/v1/bookings/${BOOKING_ID}`);
      expect(created._links['cancel']?.method).to.equal('DELETE');
      expect(created._links['process_payment']?.method).to.equal('POST');
      expect(created._links['guest']?.href).to.equal(`/api/v1/guests/${GUEST_ID}`);
      expect(enqueueStub.calledOnce).to.equal(true);
    });

    it('lanza ConflictError (409) y no invoca repo.create si hay traslape de fechas', async () => {
      sinon.stub(repo, 'findOverlappingBookings').resolves([makeBookingRecord()]);
      const createStub = sinon.stub(repo, 'create').resolves(makeBookingRecord());

      let capturedError: unknown;
      try {
        await service.reserveRoom(makeBookingDto());
      } catch (error: unknown) {
        capturedError = error;
      }

      expect(capturedError).to.be.instanceOf(ConflictError);
      expect(createStub.called).to.equal(false);
    });

    it('usa dto.totalAmount directamente cuando no se especifica nightlyRate y tolera fallo de cola', async () => {
      sinon.stub(repo, 'findOverlappingBookings').resolves([]);
      const persisted = makeBookingRecord({ guestId: null, totalAmount: 620 });
      const createStub = sinon.stub(repo, 'create').resolves(persisted);
      const consoleErrorStub = sinon.stub(console, 'error');

      const failingDispatcher: BookingEmailDispatcher = {
        enqueueBookingConfirmationEmail: sinon.stub().rejects(new Error('Redis offline')),
      };
      const serviceWithFailingQueue = new BookingService(repo, failingDispatcher);

      const created = await serviceWithFailingQueue.reserveRoom(
        makeBookingDto({ guestId: undefined, totalAmount: 620 }),
      );

      await new Promise<void>((resolve) => setImmediate(resolve));

      expect(createStub.firstCall.args[0].totalAmount).to.equal(620);
      expect(created._links['guest']).to.equal(undefined);
      expect(consoleErrorStub.calledOnce).to.equal(true);
    });
  });

  describe('Ciclo de vida de reservas (cancelBooking, processPayment, getBookingById, listBookings)', () => {
    it('cancela una reserva CONFIRMED y remueve dinámicamente cancel y process_payment de _links', () => {
      const existing = makeBookingRecord();
      sinon.stub(repo, 'findById').returns(existing);
      const saveStub = sinon
        .stub(repo, 'save')
        .callsFake((record: BookingRecord) => ({ ...record }));

      const cancelled = service.cancelBooking(BOOKING_ID);

      expect(saveStub.calledOnce).to.equal(true);
      expect(cancelled.status).to.equal(BookingStatus.CANCELLED);
      expect(cancelled._links['cancel']).to.equal(undefined);
      expect(cancelled._links['process_payment']).to.equal(undefined);
    });

    it('procesa pago de una reserva CONFIRMED y transiciona a COMPLETED', () => {
      sinon.stub(repo, 'findById').returns(makeBookingRecord());
      sinon.stub(repo, 'save').callsFake((record: BookingRecord) => ({ ...record }));

      const paid = service.processPayment(BOOKING_ID, {
        method: PaymentMethod.CARD,
        reference: 'AUTH-994411',
      });

      expect(paid.status).to.equal(BookingStatus.COMPLETED);
      expect(paid.paymentReference).to.equal('CARD:AUTH-994411');
      expect(paid.paidAt).to.be.a('string');
      expect(paid._links['process_payment']).to.equal(undefined);
    });

    it('lanza NotFoundError al consultar o cancelar una reserva inexistente', () => {
      sinon.stub(repo, 'findById').returns(undefined);

      expect(() => service.getBookingById('missing-id')).to.throw(NotFoundError);
      expect(() => service.cancelBooking('missing-id')).to.throw(NotFoundError);
    });

    it('lanza ConflictError si se intenta cancelar o pagar una reserva ya CANCELLED', () => {
      sinon
        .stub(repo, 'findById')
        .returns(makeBookingRecord({ status: BookingStatus.CANCELLED }));

      expect(() => service.cancelBooking(BOOKING_ID)).to.throw(ConflictError);
      expect(() =>
        service.processPayment(BOOKING_ID, {
          method: PaymentMethod.CASH,
          reference: 'CASH-1001',
        }),
      ).to.throw(ConflictError);
    });

    it('lista reservas paginadas con enlaces HATEOAS first/prev/next/last', () => {
      sinon.stub(repo, 'findAll').returns([
        makeBookingRecord({ id: 'b-1' }),
        makeBookingRecord({ id: 'b-2' }),
        makeBookingRecord({ id: 'b-3' }),
      ]);

      const page2 = service.listBookings({ page: 2, limit: 1 });
      expect(page2.data).to.have.lengthOf(1);
      expect(page2.meta.totalItems).to.equal(3);
      expect(page2.meta.totalPages).to.equal(3);
      expect(page2._links['prev']?.href).to.include('page=1');
      expect(page2._links['next']?.href).to.include('page=3');
    });
  });

  describe('BookingsRepository (verificación directa de detección de traslapes)', () => {
    it('detecta traslapes únicamente en reservas activas de la misma habitación e ignora canceladas', async () => {
      const confirmed = makeBookingRecord({
        id: 'b-active',
        status: BookingStatus.CONFIRMED,
      });
      const cancelled = makeBookingRecord({
        id: 'b-cancelled',
        status: BookingStatus.CANCELLED,
      });
      await repo.create(confirmed);
      await repo.create(cancelled);

      expect(repo.findByRoomId(ROOM_ID)).to.have.lengthOf(2);

      const overlaps = await repo.findOverlappingBookings(
        ROOM_ID,
        new Date('2026-11-12T15:00:00.000Z'),
        new Date('2026-11-15T11:00:00.000Z'),
      );
      expect(overlaps).to.have.lengthOf(1);
      expect(overlaps[0]?.id).to.equal('b-active');

      const noOverlaps = await repo.findOverlappingBookings(
        ROOM_ID,
        new Date('2026-11-20T15:00:00.000Z'),
        new Date('2026-11-22T11:00:00.000Z'),
      );
      expect(noOverlaps).to.have.lengthOf(0);
    });
  });
});
