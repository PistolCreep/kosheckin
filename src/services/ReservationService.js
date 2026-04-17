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
  }

  listByDate(date, time = null) {
    const reservations = time
      ? this.reservationRepository.findAllByDateRelevantToTime(date, time)
      : this.reservationRepository.findAllByDate(date);

    return reservations.map((reservation) => ({
      ...reservation,
      ...this.getReservationStatusMeta(reservation, time),
    }));
  }

  listByTableAndDate(tableId, date) {
    return this.reservationRepository.findByTableAndDate(tableId, date);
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
    const normalized = this.normalizePayload(payload);
    this.validateBusinessRules(normalized);
    normalized.createdAt = new Date().toISOString();
    return this.reservationRepository.create(normalized);
  }

  update(id, payload) {
    const existing = this.reservationRepository.findById(id);
    if (!existing) {
      throw new HttpError(404, 'Бронирование не найдено.');
    }

    const normalized = this.normalizePayload(payload);
    this.validateBusinessRules(normalized, id);
    return this.reservationRepository.update(id, normalized);
  }

  delete(id) {
    const existing = this.reservationRepository.findById(id);
    if (!existing) {
      throw new HttpError(404, 'Бронирование не найдено.');
    }

    this.reservationRepository.delete(id);
  }

  normalizePayload(payload) {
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

    const table = this.tableRepository.findById(payload.tableId);
    if (!table) {
      throw new HttpError(404, 'Стол не найден.');
    }

    if (this.toMinutes(payload.endTime) <= this.toMinutes(payload.startTime)) {
      throw new HttpError(400, 'Время окончания должно быть больше времени начала.');
    }

    if (payload.guestCount > table.seatsCount) {
      throw new HttpError(
        400,
        `Для выбранного стола допустимо не более ${table.seatsCount} гостей.`,
      );
    }

    const conflict = this.reservationRepository.findOverlappingReservation(
      payload.tableId,
      payload.reservationDate,
      payload.startTime,
      payload.endTime,
      reservationId,
    );

    if (conflict) {
      throw new HttpError(409, 'На выбранную дату и время этот стол уже забронирован.');
    }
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
