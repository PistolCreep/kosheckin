const { getTodayDateString } = require('../utils/DateTimeHelper');

class TableController {
  constructor(tableService, validator, responseHelper) {
    this.tableService = tableService;
    this.validator = validator;
    this.responseHelper = responseHelper;
  }

  list(req, res, requestParser) {
    const url = requestParser.parseUrl(req);
    const dateParam = url.searchParams.get('date');
    const date = dateParam
      ? this.validator.requireDate(dateParam, 'Дата')
      : getTodayDateString();
    const time = this.validator.optionalTime(url.searchParams.get('time'), 'Время');
    const tables = this.tableService.getTablesWithStatus(date, time);
    this.responseHelper.json(res, 200, { success: true, tables });
  }
}

module.exports = TableController;
