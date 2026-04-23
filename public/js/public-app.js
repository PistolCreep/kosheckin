const PHONE_PATTERN = /^\+7\d{10}$/;

class PublicApiClient {
  async request(url, options = {}) {
    const headers = {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    };

    const response = await fetch(url, {
      ...options,
      headers,
    });

    const data = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(data?.message || 'Не удалось выполнить запрос.');
    }

    return data;
  }

  createReservation(payload) {
    return this.request('/api/public/reservations', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }
}

class PublicBookingApp {
  constructor() {
    this.api = new PublicApiClient();
    this.form = document.getElementById('bookingForm');
    this.errorNode = document.getElementById('bookingError');
    this.phoneFieldGroup = this.form?.phone?.closest('label') || null;
    this.phoneFieldErrorNode = document.getElementById('phoneFieldError');
    this.successNode = document.getElementById('bookingSuccess');
    this.successTitleNode = document.getElementById('bookingSuccessTitle');
    this.successTextNode = document.getElementById('bookingSuccessText');
    this.submitButton = document.getElementById('submitBookingButton');
    this.successHideTimeoutId = null;
    this.ui = {
      pickerByInput: new Map(),
      phoneField: null,
    };

    if (this.phoneFieldGroup) {
      this.phoneFieldGroup.classList.add('field-group');
    }

    this.setupUiControllers();
  }

  init() {
    this.bindEvents();
    this.setDefaultValues();
    this.refreshTimePickers();
    this.clearMessages();
  }

  setupUiControllers() {
    document.querySelectorAll('[data-picker-type]').forEach((root) => {
      const picker = root.dataset.pickerType === 'date'
        ? new window.BookingUi.DatePickerField(root)
        : new window.BookingUi.TimePickerField(root);
      this.ui.pickerByInput.set(picker.input, picker);
    });

    this.ui.phoneField = new window.BookingUi.PhoneFieldController(this.form.phone);
  }

  bindEvents() {
    this.form.addEventListener('submit', (event) => this.handleSubmit(event));
    this.form.reservationDate.addEventListener('change', () => this.refreshTimePickers());
    this.form.startTime.addEventListener('change', () => this.refreshTimePickers());
    this.form.endTime.addEventListener('change', () => this.refreshTimePickers());
    this.form.phone.addEventListener('input', () => this.handlePhoneInput());
    this.form.phone.addEventListener('blur', () => this.handlePhoneBlur());
  }

  setDefaultValues() {
    this.form.reservationDate.value = this.getToday();
    this.syncPicker(this.form.reservationDate);
    this.syncPicker(this.form.startTime);
    this.syncPicker(this.form.endTime);
  }

  refreshTimePickers() {
    const startPicker = this.getPicker(this.form.startTime);
    const endPicker = this.getPicker(this.form.endTime);
    const availability = {
      date: this.form.reservationDate.value,
      occupiedIntervals: [],
    };

    if (startPicker) {
      startPicker.setAvailability({
        ...availability,
        role: 'start',
        pairedValue: this.form.endTime.value,
      });
    }

    if (endPicker) {
      endPicker.setAvailability({
        ...availability,
        role: 'end',
        pairedValue: this.form.startTime.value,
      });
    }
  }

  getPicker(input) {
    return this.ui.pickerByInput.get(input);
  }

  syncPicker(input) {
    const picker = this.getPicker(input);
    if (picker) {
      picker.sync();
    }
  }

  async handleSubmit(event) {
    event.preventDefault();
    this.clearMessages();

    const payload = this.getPayload();
    const validationError = this.validatePayload(payload);

    if (validationError) {
      this.showValidationError(validationError, payload);
      return;
    }

    this.setSubmitting(true);

    try {
      const data = await this.api.createReservation(payload);
      this.showSuccess(data.reservation);
      this.resetForm(payload.reservationDate);
    } catch (error) {
      this.errorNode.textContent = error.message;
    } finally {
      this.setSubmitting(false);
    }
  }

  getPayload() {
    const formData = new FormData(this.form);

    return {
      reservationDate: String(formData.get('reservationDate') || '').trim(),
      startTime: String(formData.get('startTime') || '').trim(),
      endTime: String(formData.get('endTime') || '').trim(),
      guestCount: Number(formData.get('guestCount')),
      customerName: String(formData.get('customerName') || '').trim(),
      phone: String(formData.get('phone') || '').trim(),
      comment: String(formData.get('comment') || '').trim(),
    };
  }

  validatePayload(payload) {
    if (!payload.reservationDate) {
      return 'Укажите дату бронирования.';
    }

    if (!payload.startTime) {
      return 'Укажите время начала.';
    }

    if (!payload.endTime) {
      return 'Укажите время окончания.';
    }

    if (this.toMinutes(payload.endTime) <= this.toMinutes(payload.startTime)) {
      return 'Время окончания должно быть позже времени начала.';
    }

    if (!Number.isInteger(payload.guestCount) || payload.guestCount <= 0) {
      return 'Количество гостей должно быть больше нуля.';
    }

    if (!payload.customerName) {
      return 'Укажите имя.';
    }

    if (!payload.phone) {
      return 'Укажите телефон.';
    }

    if (!PHONE_PATTERN.test(payload.phone)) {
      return 'Телефон должен быть в формате +7XXXXXXXXXX.';
    }

    return '';
  }

  showValidationError(message, payload) {
    this.errorNode.textContent = message;

    if (!payload.phone) {
      this.setPhoneFieldError('Укажите телефон.');
      this.form.phone.focus();
      return;
    }

    if (!PHONE_PATTERN.test(payload.phone)) {
      this.setPhoneFieldError('Телефон должен быть в формате +7XXXXXXXXXX.');
      this.form.phone.focus();
      return;
    }

    this.clearPhoneFieldError();
  }

  handlePhoneInput() {
    if (String(this.form.phone.value || '').trim()) {
      this.clearPhoneFieldError();
    }
  }

  handlePhoneBlur() {
    const phone = String(this.form.phone.value || '').trim();

    if (!phone) {
      this.setPhoneFieldError('Укажите телефон.');
      return;
    }

    if (!PHONE_PATTERN.test(phone)) {
      this.setPhoneFieldError('Телефон должен быть в формате +7XXXXXXXXXX.');
      return;
    }

    this.clearPhoneFieldError();
  }

  setPhoneFieldError(message) {
    if (!this.phoneFieldGroup || !this.phoneFieldErrorNode) {
      return;
    }

    this.phoneFieldGroup.classList.add('has-error');
    this.phoneFieldErrorNode.textContent = message;
    this.phoneFieldErrorNode.classList.remove('hidden');
    this.form.phone.setAttribute('aria-invalid', 'true');
  }

  clearPhoneFieldError() {
    if (!this.phoneFieldGroup || !this.phoneFieldErrorNode) {
      return;
    }

    this.phoneFieldGroup.classList.remove('has-error');
    this.phoneFieldErrorNode.textContent = '';
    this.phoneFieldErrorNode.classList.add('hidden');
    this.form.phone.removeAttribute('aria-invalid');
  }

  showSuccess(reservation) {
    const tableDetails = reservation.tableNumber
      ? ` Мы подобрали стол №${reservation.tableNumber}.`
      : '';

    this.clearSuccessHideTimeout();
    this.successTitleNode.textContent = 'Бронь успешно создана';
    this.successTextNode.textContent =
      `${this.formatHumanDate(reservation.reservationDate)}, ${reservation.startTime} - ${reservation.endTime}. `
      + `Статус заявки: ${reservation.bookingStatusLabel}.${tableDetails}`;
    this.successNode.classList.remove('hidden');
    this.successNode.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    this.successHideTimeoutId = window.setTimeout(() => {
      this.hideSuccess();
    }, 4000);
  }

  clearMessages() {
    this.errorNode.textContent = '';
    this.clearPhoneFieldError();
    this.hideSuccess();
  }

  hideSuccess() {
    this.clearSuccessHideTimeout();
    this.successNode.classList.add('hidden');
    this.successTitleNode.textContent = '';
    this.successTextNode.textContent = '';
  }

  clearSuccessHideTimeout() {
    if (this.successHideTimeoutId !== null) {
      window.clearTimeout(this.successHideTimeoutId);
      this.successHideTimeoutId = null;
    }
  }

  resetForm(reservationDate) {
    this.form.reset();
    this.form.reservationDate.value = reservationDate || this.getToday();

    if (this.ui.phoneField) {
      this.ui.phoneField.clear();
    }

    this.clearPhoneFieldError();

    this.syncPicker(this.form.reservationDate);
    this.syncPicker(this.form.startTime);
    this.syncPicker(this.form.endTime);
    this.refreshTimePickers();
  }

  setSubmitting(isSubmitting) {
    this.submitButton.disabled = isSubmitting;
    this.submitButton.textContent = isSubmitting ? 'Отправляем...' : 'Создать бронь';
  }

  formatHumanDate(dateString) {
    const date = new Date(`${dateString}T00:00:00`);
    return date.toLocaleDateString('ru-RU', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
  }

  toMinutes(time) {
    const [hours, minutes] = time.split(':').map(Number);
    return (hours * 60) + minutes;
  }

  getToday() {
    const now = new Date();
    const offset = now.getTimezoneOffset() * 60000;
    return new Date(now.getTime() - offset).toISOString().slice(0, 10);
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const app = new PublicBookingApp();
  app.init();
});
