const HttpError = require('../utils/HttpError');
const config = require('../config/appConfig');
const {
  getMinutesBetweenTimes,
  getTodayDateString,
  isTimeWithinInterval,
  timeToMinutes,
} = require('../utils/DateTimeHelper');

class ReservationService {
  constructor(reservationRepository, tableRepository, validator) {
    this.reservationRepository = reservationRepository;
    this.tableRepository = tableRepository;
    this.validator = validator;
    this.bookingStatusAliases = new Map([
      ['new', 'new'],
      ['новая', 'new'],
      ['confirmed', 'confirmed'],
      ['подтверждена', 'confirmed'],
      ['completed', 'completed'],
      ['завершена', 'completed'],
      ['cancelled', 'cancelled'],
      ['отменена', 'cancelled'],
    ]);
    this.bookingStatusLabels = {
      new: 'Новая',
      confirmed: 'Подтверждена',
      completed: 'Завершена',
      cancelled: 'Отменена',
    };
  }

  listAll() {
    return this.reservationRepository.findAll().map((reservation) => this.enrichReservation(reservation));
  }

  listByDate(date, time = null) {
    const reservations = time
      ? this.reservationRepository.findAllByDateRelevantToTime(date, time)
      : this.reservationRepository.findAllByDate(date);

    return reservations.map((reservation) => ({
      ...this.enrichReservation(reservation),
      ...this.getReservationStatusMeta(reservation, time),
    }));
  }

  listByTableAndDate(tableId, date) {
    return this.reservationRepository
      .findByTableAndDate(tableId, date)
      .map((reservation) => this.enrichReservation(reservation));
  }

  getOccupiedIntervals(tableId, date, excludedReservationId = null) {
    return this.reservationRepository
      .findByTableAndDate(tableId, date, excludedReservationId)
      .map((reservation) => ({
        reservationId: reservation.id,
        startTime: reservation.startTime,
        endTime: reservation.endTime,
      }));
  }

  create(payload) {
    const normalized = this.normalizeAdminPayload(payload);
    this.validateBusinessRules(normalized);

    return this.createReservation({
      ...normalized,
      status: this.normalizeBookingStatus(payload.status, 'new'),
    });
  }

  createPublic(payload) {
    const normalized = this.normalizePublicPayload(payload);
    this.validatePublicBusinessRules(normalized);

    const availableTable = this.findAvailableTable(
      normalized.guestCount,
      normalized.reservationDate,
      normalized.startTime,
      normalized.endTime,
    );

    if (!availableTable) {
      throw new HttpError(
        409,
        `На выбранные дату и время нет свободных столов для ${normalized.guestCount} гостей.`,
      );
    }

    return this.createReservation({
      ...normalized,
      tableId: availableTable.id,
      status: 'new',
    });
  }

  update(id, payload) {
    const existing = this.requireReservation(id);
    const normalized = this.normalizeAdminPayload(payload);
    this.validateBusinessRules(normalized, id);
    const updated = this.reservationRepository.update(existing.id, normalized);
    return this.enrichReservation(updated);
  }

  updateStatus(id, status) {
    const existing = this.requireReservation(id);
    const normalizedStatus = this.normalizeBookingStatus(status);
    const updated = this.reservationRepository.updateStatus(existing.id, normalizedStatus);
    return this.enrichReservation(updated);
  }

  delete(id) {
    const existing = this.requireReservation(id);
    this.reservationRepository.delete(existing.id);
  }

  normalizeAdminPayload(payload) {
    return {
      tableId: this.validator.requireInteger(payload.tableId, 'Стол'),
      reservationDate: this.validator.requireDate(payload.reservationDate, 'Дата'),
      startTime: this.validator.requireTime(payload.startTime, 'Время начала'),
      endTime: this.validator.requireTime(payload.endTime, 'Время окончания'),
      guestCount: this.validator.requireInteger(payload.guestCount, 'Количество гостей'),
      customerName: this.validator.requireString(payload.customerName, 'Имя клиента'),
      phone: this.validator.requirePhone(payload.phone, 'Телефон'),
      comment: this.validator.optionalString(payload.comment),
    };
  }

  normalizePublicPayload(payload) {
    return {
      reservationDate: this.validator.requireDate(payload.reservationDate, 'Дата'),
      startTime: this.validator.requireTime(payload.startTime, 'Время начала'),
      endTime: this.validator.requireTime(payload.endTime, 'Время окончания'),
      guestCount: this.validator.requireInteger(payload.guestCount, 'Количество гостей'),
      customerName: this.validator.requireString(payload.customerName, 'Имя'),
      phone: this.validator.requirePhone(payload.phone, 'Телефон'),
      comment: this.validator.optionalString(payload.comment),
    };
  }

  createReservation(payload) {
    const created = this.reservationRepository.create({
      ...payload,
      createdAt: new Date().toISOString(),
    });

    return this.enrichReservation(created);
  }

  enrichReservation(reservation) {
    if (!reservation) {
      return null;
    }

    return {
      ...reservation,
      bookingStatusLabel: this.getBookingStatusLabel(reservation.bookingStatus),
    };
  }

  getBookingStatusLabel(status) {
    return this.bookingStatusLabels[status] || this.bookingStatusLabels.new;
  }

  normalizeBookingStatus(status, defaultStatus = null) {
    if (status === undefined || status === null || String(status).trim() === '') {
      if (defaultStatus) {
        return defaultStatus;
      }

      throw new HttpError(400, 'Поле «Статус» заполнено некорректно.');
    }

    const rawStatus = String(status).trim().toLowerCase();
    const normalizedStatus = this.bookingStatusAliases.get(rawStatus);

    if (!normalizedStatus) {
      throw new HttpError(400, 'Недопустимый статус бронирования.');
    }

    return normalizedStatus;
  }

  requireReservation(id) {
    const reservation = this.reservationRepository.findById(id);
    if (!reservation) {
      throw new HttpError(404, 'Бронирование не найдено.');
    }

    return reservation;
  }

  getReservationStatusMeta(reservation, selectedTime) {
    if (!selectedTime) {
      return {
        status: 'scheduled',
        statusLabel: 'Запланирована',
        statusDetails: 'Бронь на выбранную дату.',
        occupiedUntil: null,
        remainingMinutes: null,
        isActive: false,
        isUpcoming: false,
      };
    }

    if (isTimeWithinInterval(selectedTime, reservation.startTime, reservation.endTime)) {
      const remainingMinutes = getMinutesBetweenTimes(selectedTime, reservation.endTime);
      return {
        status: 'active',
        statusLabel: 'Бронь идет',
        statusDetails: `Занято до ${reservation.endTime}`,
        occupiedUntil: reservation.endTime,
        remainingMinutes,
        isActive: true,
        isUpcoming: false,
      };
    }

    if (timeToMinutes(reservation.startTime) >= timeToMinutes(selectedTime)) {
      return {
        status: 'upcoming',
        statusLabel: 'Предстоящая бронь',
        statusDetails: `Начало в ${reservation.startTime}`,
        occupiedUntil: null,
        remainingMinutes: null,
        isActive: false,
        isUpcoming: true,
      };
    }

    return {
      status: 'scheduled',
      statusLabel: 'Запланирована',
      statusDetails: 'Бронь на выбранную дату.',
      occupiedUntil: null,
      remainingMinutes: null,
      isActive: false,
      isUpcoming: false,
    };
  }

  formatMinutesLabel(minutes) {
    const normalized = Math.abs(Number(minutes)) % 100;
    const lastDigit = normalized % 10;

    if (normalized >= 11 && normalized <= 19) {
      return 'минут';
    }

    if (lastDigit === 1) {
      return 'минута';
    }

    if (lastDigit >= 2 && lastDigit <= 4) {
      return 'минуты';
    }

    return 'минут';
  }

  validateBusinessRules(payload, reservationId = null) {
    this.validateReservationDateWindow(payload.reservationDate);
    this.validateTimeRange(payload.startTime, payload.endTime);
    const table = this.tableRepository.findById(payload.tableId);
    if (!table) {
      throw new HttpError(404, 'Стол не найден.');
    }

    this.validateTableCapacity(table, payload.guestCount);
    this.validateReservationConflict(
      table.id,
      payload.reservationDate,
      payload.startTime,
      payload.endTime,
      reservationId,
    );
  }

  validatePublicBusinessRules(payload) {
    this.validateReservationDateWindow(payload.reservationDate);
    this.validateTimeRange(payload.startTime, payload.endTime);

    const suitableTables = this.getCandidateTablesForGuestCount(payload.guestCount);
    if (!suitableTables.length) {
      throw new HttpError(
        400,
        `Для ${payload.guestCount} гостей нет подходящих столов по вместимости.`,
      );
    }
  }

  validateTableCapacity(table, guestCount) {
    if (guestCount > table.seatsCount) {
      throw new HttpError(
        400,
        `Для выбранного стола допустимо не более ${table.seatsCount} гостей.`,
      );
    }
  }

  validateTimeRange(startTime, endTime) {
    if (this.toMinutes(endTime) <= this.toMinutes(startTime)) {
      throw new HttpError(400, 'Время окончания должно быть больше времени начала.');
    }
  }

  validateReservationConflict(tableId, reservationDate, startTime, endTime, reservationId = null) {
    const conflict = this.reservationRepository.findOverlappingReservation(
      tableId,
      reservationDate,
      startTime,
      endTime,
      reservationId,
    );

    if (conflict) {
      throw new HttpError(409, 'На выбранные дату и время этот стол уже забронирован.');
    }
  }

  getCandidateTablesForGuestCount(guestCount) {
    return this.tableRepository.findAll()
      .filter((table) => table.seatsCount >= guestCount)
      .sort((left, right) => (
        left.seatsCount - right.seatsCount || left.tableNumber - right.tableNumber
      ));
  }

  findAvailableTable(guestCount, reservationDate, startTime, endTime) {
    const suitableTables = this.getCandidateTablesForGuestCount(guestCount);

    return suitableTables.find((table) => !this.reservationRepository.findOverlappingReservation(
      table.id,
      reservationDate,
      startTime,
      endTime,
    )) || null;
  }

  toMinutes(time) {
    return timeToMinutes(time);
  }

  validateReservationDateWindow(reservationDate) {
    const today = getTodayDateString();
    const maxDate = this.addDaysToDateString(today, config.bookingWindowDays - 1);

    if (reservationDate < today) {
      throw new HttpError(400, 'Дата бронирования не может быть раньше сегодняшнего дня.');
    }

    if (reservationDate > maxDate) {
      throw new HttpError(
        400,
        `Дата бронирования не может быть позже чем через ${config.bookingWindowDays - 1} дней от сегодняшней даты.`,
      );
    }
  }

  addDaysToDateString(dateString, daysToAdd) {
    const [year, month, day] = String(dateString).split('-').map(Number);
    const nextDate = new Date(year, month - 1, day);
    nextDate.setDate(nextDate.getDate() + daysToAdd);

    const safeYear = nextDate.getFullYear();
    const safeMonth = String(nextDate.getMonth() + 1).padStart(2, '0');
    const safeDay = String(nextDate.getDate()).padStart(2, '0');

    return `${safeYear}-${safeMonth}-${safeDay}`;
  }
}

module.exports = ReservationService;
