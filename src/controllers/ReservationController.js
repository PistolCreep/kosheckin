const { getTodayDateString } = require('../utils/DateTimeHelper');

class ReservationController {
  constructor(reservationService, validator, responseHelper) {
    this.reservationService = reservationService;
    this.validator = validator;
    this.responseHelper = responseHelper;
  }

  listAll(req, res) {
    const reservations = this.reservationService.listAll();
    this.responseHelper.json(res, 200, { success: true, reservations });
  }

  listByDate(req, res, requestParser) {
    const url = requestParser.parseUrl(req);
    const dateParam = url.searchParams.get('date');
    const date = dateParam
      ? this.validator.requireDate(dateParam, 'Дата')
      : getTodayDateString();
    const time = this.validator.optionalTime(url.searchParams.get('time'), 'Время');
    const reservations = this.reservationService.listByDate(date, time);
    this.responseHelper.json(res, 200, { success: true, reservations });
  }

  async create(req, res, requestParser) {
    const body = await requestParser.parseJsonBody(req);
    const reservation = this.reservationService.create(body);
    this.responseHelper.json(res, 201, { success: true, reservation });
  }

  async createPublic(req, res, requestParser) {
    const body = await requestParser.parseJsonBody(req);
    const reservation = this.reservationService.createPublic(body);
    this.responseHelper.json(res, 201, { success: true, reservation });
  }

  async update(req, res, requestParser, id) {
    const body = await requestParser.parseJsonBody(req);
    const reservation = this.reservationService.update(Number(id), body);
    this.responseHelper.json(res, 200, { success: true, reservation });
  }

  async updateStatus(req, res, requestParser, id) {
    const body = await requestParser.parseJsonBody(req);
    const reservation = this.reservationService.updateStatus(Number(id), body.status);
    this.responseHelper.json(res, 200, { success: true, reservation });
  }

  delete(req, res, id) {
    this.reservationService.delete(Number(id));
    this.responseHelper.noContent(res);
  }

  listByTable(req, res, requestParser, tableId) {
    const url = requestParser.parseUrl(req);
    const dateParam = url.searchParams.get('date');
    const date = dateParam
      ? this.validator.requireDate(dateParam, 'Дата')
      : getTodayDateString();
    const excludeReservationId = this.validator.optionalInteger(
      url.searchParams.get('excludeReservationId'),
      'Бронь',
    );
    const reservations = this.reservationService.listByTableAndDate(Number(tableId), date);
    const occupiedIntervals = this.reservationService.getOccupiedIntervals(
      Number(tableId),
      date,
      excludeReservationId,
    );
    this.responseHelper.json(res, 200, { success: true, reservations, occupiedIntervals });
  }
}

module.exports = ReservationController;
