const HttpError = require('./HttpError');

class Validator {
  requirePhone(value, fieldName = 'Телефон') {
    const safeValue = this.requireString(value, fieldName);
    if (!/^\+7\d{10}$/.test(safeValue)) {
      throw new HttpError(400, 'Телефон должен быть в формате +7XXXXXXXXXX');
    }
    return safeValue;
  }

  requireString(value, fieldName, min = 1) {
    if (typeof value !== 'string' || value.trim().length < min) {
      throw new HttpError(400, `Поле «${fieldName}» заполнено некорректно.`);
    }
    return value.trim();
  }

  requireInteger(value, fieldName, min = 1) {
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < min) {
      throw new HttpError(400, `Поле «${fieldName}» заполнено некорректно.`);
    }
    return parsed;
  }

  optionalInteger(value, fieldName, min = 1) {
    if (value === undefined || value === null || String(value).trim() === '') {
      return null;
    }

    return this.requireInteger(value, fieldName, min);
  }

  requireDate(value, fieldName) {
    const safeValue = this.requireString(value, fieldName);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(safeValue)) {
      throw new HttpError(400, `Поле «${fieldName}» должно быть в формате ГГГГ-ММ-ДД.`);
    }
    return safeValue;
  }

  requireTime(value, fieldName) {
    const safeValue = this.requireString(value, fieldName);
    if (!/^\d{2}:\d{2}$/.test(safeValue)) {
      throw new HttpError(400, `Поле «${fieldName}» должно быть в формате ЧЧ:ММ.`);
    }
    return safeValue;
  }

  optionalTime(value, fieldName) {
    if (value === undefined || value === null || String(value).trim() === '') {
      return null;
    }

    return this.requireTime(value, fieldName);
  }

  optionalString(value) {
    if (value === undefined || value === null) {
      return '';
    }
    return String(value).trim();
  }
}

module.exports = Validator;
