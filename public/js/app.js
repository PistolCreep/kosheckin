const PHONE_PATTERN = /^\+7\d{10}$/;

class ApiClient {
  async request(url, options = {}) {
    const headers = {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    };

    const response = await fetch(url, {
      ...options,
      headers,
    });

    if (response.status === 204) {
      return null;
    }

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.message || 'Ошибка запроса.');
    }

    return data;
  }

  buildQuery(params) {
    const searchParams = new URLSearchParams();

    Object.entries(params).forEach(([key, value]) => {
      if (value !== null && value !== undefined && value !== '') {
        searchParams.set(key, value);
      }
    });

    return searchParams.toString();
  }

  login(payload) {
    return this.request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  getSession() {
    return this.request('/api/auth/session');
  }

  logout() {
    return this.request('/api/auth/logout', { method: 'POST' });
  }

  getTables(date, time) {
    const query = this.buildQuery({ date, time });
    return this.request(`/api/tables?${query}`);
  }

  getReservations(date, time) {
    const query = this.buildQuery({ date, time });
    return this.request(`/api/reservations?${query}`);
  }

  getTableReservations(tableId, date, excludeReservationId = null) {
    const query = this.buildQuery({ date, excludeReservationId });
    return this.request(`/api/tables/${tableId}/reservations?${query}`);
  }

  createReservation(payload) {
    return this.request('/api/reservations', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  updateReservation(id, payload) {
    return this.request(`/api/reservations/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  deleteReservation(id) {
    return this.request(`/api/reservations/${id}`, { method: 'DELETE' });
  }
}

class BookingApp {
  constructor() {
    this.api = new ApiClient();
    this.state = {
      user: null,
      selectedDate: this.getToday(),
      selectedTime: '',
      tables: [],
      reservations: [],
      selectedTable: null,
      reservationAvailability: {
        tableId: null,
        date: '',
        excludeReservationId: null,
        occupiedIntervals: [],
      },
      reservationAvailabilityRequestKey: null,
    };

    this.elements = {
      loginView: document.getElementById('loginView'),
      adminView: document.getElementById('adminView'),
      loginForm: document.getElementById('loginForm'),
      loginError: document.getElementById('loginError'),
      currentUserName: document.getElementById('currentUserName'),
      logoutButton: document.getElementById('logoutButton'),
      selectedDate: document.getElementById('selectedDate'),
      selectedTime: document.getElementById('selectedTime'),
      filterSummary: document.getElementById('filterSummary'),
      tablesHint: document.getElementById('tablesHint'),
      reservationListHint: document.getElementById('reservationListHint'),
      tablesGrid: document.getElementById('tablesGrid'),
      reservationList: document.getElementById('reservationList'),
      modalOverlay: document.getElementById('modalOverlay'),
      modalTitle: document.getElementById('modalTitle'),
      modalMeta: document.getElementById('modalMeta'),
      closeModalButton: document.getElementById('closeModalButton'),
      reservationForm: document.getElementById('reservationForm'),
      tableReservationHint: document.getElementById('tableReservationHint'),
      tableReservationList: document.getElementById('tableReservationList'),
      formError: document.getElementById('formError'),
      resetFormButton: document.getElementById('resetFormButton'),
    };

    this.ui = {
      pickerByInput: new Map(),
      phoneField: null,
    };

    this.setupUiControllers();
  }

  async init() {
    this.bindEvents();
    this.elements.selectedDate.value = this.state.selectedDate;
    this.elements.selectedTime.value = this.state.selectedTime;
    this.syncPicker(this.elements.selectedDate);
    this.syncPicker(this.elements.selectedTime);
    this.updateDashboardTexts();

    try {
      const data = await this.api.getSession();
      this.state.user = data.user;
      this.showAdmin();
      await this.loadDashboard();
    } catch {
      this.showLogin();
    }
  }

  setupUiControllers() {
    document.querySelectorAll('[data-picker-type]').forEach((root) => {
      const picker = root.dataset.pickerType === 'date'
        ? new window.BookingUi.DatePickerField(root)
        : new window.BookingUi.TimePickerField(root);
      this.ui.pickerByInput.set(picker.input, picker);
    });

    this.ui.phoneField = new window.BookingUi.PhoneFieldController(this.elements.reservationForm.phone);
  }

  syncPicker(input) {
    const picker = this.getPicker(input);
    if (picker) {
      picker.sync();
    }
  }

  getPicker(input) {
    return this.ui.pickerByInput.get(input);
  }

  syncReservationFormPickers() {
    this.syncPicker(this.elements.reservationForm.reservationDate);
    this.syncPicker(this.elements.reservationForm.startTime);
    this.syncPicker(this.elements.reservationForm.endTime);
  }

  normalizeOccupiedIntervals(intervals) {
    return Array.isArray(intervals)
      ? intervals.map((interval) => ({
        startTime: interval.startTime,
        endTime: interval.endTime,
      }))
      : [];
  }

  setReservationTimeAvailability(date, occupiedIntervals = [], options = {}) {
    const tableId = options.tableId ?? this.state.selectedTable?.id ?? null;
    const excludeReservationId = options.excludeReservationId ?? this.getCurrentReservationId();

    this.state.reservationAvailability = {
      tableId,
      date: date || '',
      excludeReservationId,
      occupiedIntervals: this.normalizeOccupiedIntervals(occupiedIntervals),
    };

    this.refreshReservationTimePickers();
  }

  refreshReservationTimePickers() {
    const availability = this.state.reservationAvailability;
    const startPicker = this.getPicker(this.elements.reservationForm.startTime);
    const endPicker = this.getPicker(this.elements.reservationForm.endTime);

    if (startPicker) {
      startPicker.setAvailability({
        date: availability.date,
        role: 'start',
        occupiedIntervals: availability.occupiedIntervals,
        pairedValue: this.elements.reservationForm.endTime.value,
      });
    }

    if (endPicker) {
      endPicker.setAvailability({
        date: availability.date,
        role: 'end',
        occupiedIntervals: availability.occupiedIntervals,
        pairedValue: this.elements.reservationForm.startTime.value,
      });
    }
  }

  clearReservationTimeAvailability() {
    this.state.reservationAvailabilityRequestKey = null;
    this.setReservationTimeAvailability('', [], {
      tableId: null,
      excludeReservationId: null,
    });
  }

  bindEvents() {
    this.elements.loginForm.addEventListener('submit', (event) => this.handleLogin(event));
    this.elements.logoutButton.addEventListener('click', () => this.handleLogout());
    this.elements.selectedDate.addEventListener('change', async (event) => {
      this.state.selectedDate = event.target.value || this.getToday();
      this.updateDashboardTexts();
      await this.loadDashboard();
    });
    this.elements.selectedTime.addEventListener('change', async (event) => {
      this.state.selectedTime = event.target.value;
      this.updateDashboardTexts();
      await this.loadDashboard();
    });
    this.elements.closeModalButton.addEventListener('click', () => this.closeModal());
    this.elements.modalOverlay.addEventListener('click', (event) => {
      if (event.target === this.elements.modalOverlay) {
        this.closeModal();
      }
    });
    this.elements.reservationForm.addEventListener('submit', (event) => this.handleSaveReservation(event));
    this.elements.reservationForm.reservationDate.addEventListener('change', async () => {
      if (this.state.selectedTable) {
        this.elements.formError.textContent = '';
        await this.loadTableReservations(this.elements.reservationForm.reservationDate.value);
      }
    });
    this.elements.reservationForm.startTime.addEventListener('change', () => {
      this.refreshReservationTimePickers();
    });
    this.elements.reservationForm.endTime.addEventListener('change', () => {
      this.refreshReservationTimePickers();
    });
    this.elements.resetFormButton.addEventListener('click', async () => {
      this.resetReservationForm();
      if (this.state.selectedTable) {
        await this.loadTableReservations(this.elements.reservationForm.reservationDate.value, {
          excludeReservationId: null,
        });
      }
    });
  }

  async handleLogin(event) {
    event.preventDefault();
    this.elements.loginError.textContent = '';

    const formData = new FormData(this.elements.loginForm);
    const payload = {
      username: formData.get('username'),
      password: formData.get('password'),
    };

    try {
      const data = await this.api.login(payload);
      this.state.user = data.user;
      this.elements.loginForm.reset();
      this.showAdmin();
      await this.loadDashboard();
    } catch (error) {
      this.elements.loginError.textContent = error.message;
    }
  }

  async handleLogout() {
    await this.api.logout();
    this.state.user = null;
    this.showLogin();
  }

  showLogin() {
    this.elements.loginView.classList.add('active');
    this.elements.adminView.classList.remove('active');
    this.closeModal();
  }

  showAdmin() {
    this.elements.loginView.classList.remove('active');
    this.elements.adminView.classList.add('active');
    this.elements.currentUserName.textContent =
      this.state.user.displayName || this.state.user.username;
  }

  async loadDashboard() {
    const [tablesResponse, reservationsResponse] = await Promise.all([
      this.api.getTables(this.state.selectedDate, this.state.selectedTime),
      this.api.getReservations(this.state.selectedDate, this.state.selectedTime),
    ]);

    this.state.tables = tablesResponse.tables;
    this.state.reservations = reservationsResponse.reservations;

    this.renderTables();
    this.renderReservationList();

    if (this.state.selectedTable && this.isModalOpen()) {
      const freshTable = this.state.tables.find((table) => table.id === this.state.selectedTable.id);
      if (freshTable) {
        this.state.selectedTable = freshTable;
      }

      await this.loadTableReservations(this.elements.reservationForm.reservationDate.value);
    }
  }

  renderTables() {
    if (!this.state.tables.length) {
      this.elements.tablesGrid.innerHTML = '<div class="empty-state">Список столов пуст.</div>';
      return;
    }

    this.elements.tablesGrid.innerHTML = this.state.tables.map((table) => {
      const preview = table.previewReservation;
      const previewMarkup = preview
        ? `
          <div class="table-highlight">
            <span class="reservation-chip">${this.escapeHtml(this.formatTimeRange(preview))}</span>
            <strong>${this.escapeHtml(preview.customerName)}</strong>
            <span class="table-highlight-note">${this.escapeHtml(this.getTableHighlightText(table))}</span>
          </div>
        `
        : `
          <div class="table-highlight empty">
            <strong>${this.state.selectedTime ? 'Свободен в выбранный момент' : 'Свободен в течение дня'}</strong>
            <span class="table-highlight-note">
              ${this.state.selectedTime
                ? `На ${this.escapeHtml(this.state.selectedTime)} и в ближайший час броней нет`
                : 'На выбранную дату бронирований нет'}
            </span>
          </div>
        `;

      return `
        <button class="table-card ${table.status}" data-table-id="${table.id}" type="button">
          <div class="table-card-head">
            <div>
              <h4>Стол ${table.tableNumber}</h4>
              <p>Мест: ${table.seatsCount}</p>
            </div>
            <span class="status-pill ${table.status}">${this.escapeHtml(this.getTableStatusLabel(table))}</span>
          </div>
          <div class="table-meta">
            <span>Зона: ${this.escapeHtml(table.zone || 'Основной зал')}</span>
            <span>${this.escapeHtml(this.getTableSecondaryText(table))}</span>
          </div>
          ${previewMarkup}
        </button>
      `;
    }).join('');

    this.elements.tablesGrid.querySelectorAll('[data-table-id]').forEach((button) => {
      button.addEventListener('click', () => {
        const tableId = Number(button.dataset.tableId);
        const table = this.state.tables.find((item) => item.id === tableId);
        if (table) {
          this.openModal(table);
        }
      });
    });
  }

  renderReservationList() {
    if (!this.state.reservations.length) {
      this.elements.reservationList.innerHTML = `
        <div class="empty-state">
          ${this.state.selectedTime
            ? 'На выбранные дату и время бронирований нет.'
            : 'На выбранную дату бронирований нет.'}
        </div>
      `;
      return;
    }

    this.elements.reservationList.innerHTML = this.state.reservations.map((reservation) => {
      const isActive = reservation.status === 'active';

      return `
        <div class="reservation-item ${isActive ? 'active-now' : ''}">
          <div class="reservation-headline">
            <div>
              <h4>Стол ${reservation.tableNumber}</h4>
              <p class="muted">${this.escapeHtml(this.formatTimeRange(reservation))}</p>
            </div>
            <div class="reservation-status-stack">
              <span class="reservation-status ${reservation.status}">
                ${this.escapeHtml(this.getReservationStatusLabel(reservation))}
              </span>
              ${isActive ? `
                <span class="reservation-status-note active">
                  ${this.escapeHtml(this.getRemainingMinutesText(reservation.remainingMinutes))}
                </span>
              ` : ''}
            </div>
          </div>
          ${this.renderReservationStatusBlock(reservation)}
          <div class="reservation-meta">
            <span>Клиент: ${this.escapeHtml(reservation.customerName)}</span>
            <span>Телефон: ${this.escapeHtml(reservation.phone)}</span>
            <span>Дата: ${this.escapeHtml(this.formatHumanDate(reservation.reservationDate))}</span>
            <span>Время: ${this.escapeHtml(this.formatTimeRange(reservation))}</span>
          </div>
        </div>
      `;
    }).join('');
  }

  async openModal(table) {
    this.state.selectedTable = table;
    this.setReservationTimeAvailability(this.state.selectedDate, [], {
      tableId: table.id,
      excludeReservationId: null,
    });
    this.elements.modalTitle.textContent = `Стол ${table.tableNumber}`;
    this.elements.modalMeta.textContent =
      `Вместимость: ${table.seatsCount} мест · Зона: ${table.zone || 'Основной зал'}`;
    this.elements.modalOverlay.classList.remove('hidden');
    this.resetReservationForm();
    await this.loadTableReservations(this.elements.reservationForm.reservationDate.value);
  }

  closeModal() {
    this.elements.modalOverlay.classList.add('hidden');
    this.elements.formError.textContent = '';
    this.state.selectedTable = null;
    this.clearReservationTimeAvailability();
  }

  resetReservationForm() {
    const table = this.state.selectedTable;
    const defaults = this.getDefaultTimeRange();

    this.elements.formError.textContent = '';
    this.elements.reservationForm.reset();
    this.elements.reservationForm.reservationId.value = '';

    if (this.ui.phoneField) {
      this.ui.phoneField.clear();
    }

    if (table) {
      this.elements.reservationForm.tableId.value = table.id;
      this.elements.reservationForm.reservationDate.value = this.state.selectedDate;
      this.elements.reservationForm.startTime.value = defaults.startTime;
      this.elements.reservationForm.endTime.value = defaults.endTime;
      this.elements.reservationForm.guestCount.max = table.seatsCount;
      this.updateTableReservationHint(this.state.selectedDate);
    }

    this.syncReservationFormPickers();
    this.refreshReservationTimePickers();
  }

  async loadTableReservations(date = this.state.selectedDate, options = {}) {
    const table = this.state.selectedTable;
    if (!table) {
      return;
    }

    const excludeReservationId = options.excludeReservationId ?? this.getCurrentReservationId();
    this.updateTableReservationHint(date);
    const requestKey = `${table.id}:${date || 'no-date'}:${excludeReservationId || 'new'}`;
    this.state.reservationAvailabilityRequestKey = requestKey;
    this.setReservationTimeAvailability(date, [], {
      tableId: table.id,
      excludeReservationId,
    });

    if (!date) {
      this.elements.tableReservationList.innerHTML =
        '<div class="empty-state">Выберите дату, чтобы увидеть брони этого стола.</div>';
      return;
    }

    const response = await this.api.getTableReservations(table.id, date, excludeReservationId);
    if (
      this.state.reservationAvailabilityRequestKey !== requestKey
      || !this.state.selectedTable
      || this.state.selectedTable.id !== table.id
    ) {
      return;
    }

    const reservations = response.reservations || [];
    const occupiedIntervals = response.occupiedIntervals || [];

    this.renderTableReservations(reservations);
    this.setReservationTimeAvailability(date, occupiedIntervals, {
      tableId: table.id,
      excludeReservationId,
    });
  }

  renderTableReservations(reservations) {
    if (!reservations.length) {
      this.elements.tableReservationList.innerHTML =
        '<div class="empty-state">Для этого стола на выбранную дату броней нет.</div>';
      return;
    }

    this.elements.tableReservationList.innerHTML = reservations.map((reservation) => `
      <div class="reservation-item">
        <div class="reservation-headline">
          <h5>${this.escapeHtml(this.formatTimeRange(reservation))}</h5>
          <span class="reservation-chip">${reservation.guestCount} гост.</span>
        </div>
        <div class="reservation-meta">
          <span>Клиент: ${this.escapeHtml(reservation.customerName)}</span>
          <span>Телефон: ${this.escapeHtml(reservation.phone)}</span>
          <span>Комментарий: ${this.escapeHtml(reservation.comment || '—')}</span>
        </div>
        <div class="reservation-actions">
          <button type="button" class="small-button edit" data-edit-id="${reservation.id}">
            Редактировать
          </button>
          <button type="button" class="small-button delete" data-delete-id="${reservation.id}">
            Удалить
          </button>
        </div>
      </div>
    `).join('');

    this.elements.tableReservationList.querySelectorAll('[data-edit-id]').forEach((button) => {
      button.addEventListener('click', () => this.fillReservationForm(Number(button.dataset.editId), reservations));
    });
    this.elements.tableReservationList.querySelectorAll('[data-delete-id]').forEach((button) => {
      button.addEventListener('click', () => this.handleDeleteReservation(Number(button.dataset.deleteId)));
    });
  }

  getCurrentReservationId() {
    const value = this.elements.reservationForm.reservationId.value;
    return value ? Number(value) : null;
  }

  fillReservationForm(id, reservations) {
    const reservation = reservations.find((item) => item.id === id);
    if (!reservation) {
      return;
    }

    this.elements.formError.textContent = '';
    this.elements.reservationForm.reservationId.value = reservation.id;
    this.elements.reservationForm.tableId.value = reservation.tableId;
    this.elements.reservationForm.reservationDate.value = reservation.reservationDate;
    this.elements.reservationForm.startTime.value = reservation.startTime;
    this.elements.reservationForm.endTime.value = reservation.endTime;
    this.elements.reservationForm.guestCount.value = reservation.guestCount;
    this.elements.reservationForm.customerName.value = reservation.customerName;
    this.elements.reservationForm.comment.value = reservation.comment || '';

    if (this.ui.phoneField) {
      this.ui.phoneField.setValue(reservation.phone);
    }

    this.syncReservationFormPickers();
    this.loadTableReservations(reservation.reservationDate, {
      excludeReservationId: reservation.id,
    }).catch((error) => {
      this.elements.formError.textContent = error.message;
    });
  }

  async handleSaveReservation(event) {
    event.preventDefault();
    this.elements.formError.textContent = '';

    const formData = new FormData(this.elements.reservationForm);
    const reservationId = formData.get('reservationId');
    const payload = {
      tableId: Number(formData.get('tableId')),
      reservationDate: String(formData.get('reservationDate') || '').trim(),
      startTime: String(formData.get('startTime') || '').trim(),
      endTime: String(formData.get('endTime') || '').trim(),
      guestCount: Number(formData.get('guestCount')),
      customerName: String(formData.get('customerName') || '').trim(),
      phone: String(formData.get('phone') || '').trim(),
      comment: String(formData.get('comment') || '').trim(),
    };

    const validationError = this.validateReservationPayload(payload);
    if (validationError) {
      this.elements.formError.textContent = validationError;
      return;
    }

    try {
      if (reservationId) {
        await this.api.updateReservation(reservationId, payload);
      } else {
        await this.api.createReservation(payload);
      }

      this.elements.reservationForm.reservationId.value = '';
      this.state.selectedDate = payload.reservationDate;
      this.elements.selectedDate.value = this.state.selectedDate;
      this.syncPicker(this.elements.selectedDate);
      this.updateDashboardTexts();
      await this.loadDashboard();
      this.resetReservationForm();
      await this.loadTableReservations(payload.reservationDate, { excludeReservationId: null });
    } catch (error) {
      this.elements.formError.textContent = error.message;
    }
  }

  async handleDeleteReservation(id) {
    const confirmed = window.confirm('Удалить выбранную бронь?');
    if (!confirmed) {
      return;
    }

    try {
      await this.api.deleteReservation(id);
      await this.loadDashboard();
      this.resetReservationForm();
      await this.loadTableReservations(this.elements.reservationForm.reservationDate.value, {
        excludeReservationId: null,
      });
    } catch (error) {
      this.elements.formError.textContent = error.message;
    }
  }

  validateReservationPayload(payload) {
    if (!payload.tableId) {
      return 'Стол не выбран.';
    }

    if (!payload.reservationDate) {
      return 'Дата обязательна.';
    }

    if (!payload.startTime) {
      return 'Время начала обязательно.';
    }

    if (!payload.endTime) {
      return 'Время окончания обязательно.';
    }

    if (this.toMinutes(payload.endTime) <= this.toMinutes(payload.startTime)) {
      return 'Время окончания должно быть больше времени начала.';
    }

    if (!payload.customerName) {
      return 'Имя клиента обязательно.';
    }

    if (!payload.phone) {
      return 'Телефон обязателен.';
    }

    if (!PHONE_PATTERN.test(payload.phone)) {
      return 'Телефон должен быть в формате +7XXXXXXXXXX';
    }

    if (!Number.isInteger(payload.guestCount) || payload.guestCount <= 0) {
      return 'Количество гостей должно быть больше 0.';
    }

    const table = this.state.selectedTable || this.state.tables.find((item) => item.id === payload.tableId);
    if (table && payload.guestCount > table.seatsCount) {
      return `Для выбранного стола допустимо не более ${table.seatsCount} гостей.`;
    }

    if (this.isIntervalConflicting(payload.startTime, payload.endTime)) {
      return 'Выбранный интервал пересекается с существующей бронью этого стола.';
    }

    return '';
  }

  isIntervalConflicting(startTime, endTime) {
    const occupiedIntervals = this.state.reservationAvailability.occupiedIntervals || [];
    return occupiedIntervals.some((interval) => (
      startTime < interval.endTime && endTime > interval.startTime
    ));
  }

  getDefaultTimeRange() {
    if (!this.state.selectedTime) {
      return { startTime: '', endTime: '' };
    }

    return {
      startTime: this.state.selectedTime,
      endTime: this.addMinutesToTime(this.state.selectedTime, 60),
    };
  }

  updateDashboardTexts() {
    const dayText = this.formatHumanDate(this.state.selectedDate);

    if (this.state.selectedTime) {
      this.elements.filterSummary.textContent =
        `Статусы столов считаются на ${this.state.selectedTime}, а список справа показывает активные брони на этот момент и все будущие брони на ${dayText}.`;
      this.elements.tablesHint.textContent =
        'Красный — стол занят в выбранный момент, жёлтый — бронь начинается в ближайший час, зелёный — стол свободен.';
      this.elements.reservationListHint.textContent =
        `Сначала показаны брони, которые уже идут в ${this.state.selectedTime}, затем все предстоящие брони на ${dayText}.`;
      return;
    }

    this.elements.filterSummary.textContent =
      `Выбран режим «Без времени»: показаны все бронирования на ${dayText} без расчёта статуса «Бронь идет» и оставшегося времени.`;
    this.elements.tablesHint.textContent =
      'Если время не выбрано, карточки показывают наличие брони в течение дня, а справа отображаются все брони на дату.';
    this.elements.reservationListHint.textContent = `Список всех броней на ${dayText} в режиме «Без времени».`;
  }

  updateTableReservationHint(date) {
    if (!date) {
      this.elements.tableReservationHint.textContent =
        'Выберите дату, чтобы посмотреть брони этого стола.';
      return;
    }

    this.elements.tableReservationHint.textContent = `Список бронирований на ${this.formatHumanDate(date)}.`;
  }

  getTableStatusLabel(table) {
    if (table.status === 'occupied') {
      return this.state.selectedTime ? 'Бронь идет' : 'Есть бронь';
    }

    if (table.status === 'upcoming') {
      return 'Скоро занят';
    }

    return 'Свободен';
  }

  getTableSecondaryText(table) {
    if (!this.state.selectedTime) {
      return table.status === 'occupied'
        ? `Броней за день: ${table.reservationCount}`
        : 'Свободен в течение дня';
    }

    if (table.status === 'occupied') {
      const remainingMinutes = table.activeReservation?.remainingMinutes;
      return remainingMinutes
        ? `Осталось ${remainingMinutes} ${this.formatMinutesLabel(remainingMinutes)}`
        : `Бронь идет в ${this.state.selectedTime}`;
    }

    if (table.status === 'upcoming' && table.upcomingReservation) {
      return `Бронь начнётся в ${table.upcomingReservation.startTime}`;
    }

    if (table.previewReservation) {
      return `Следующая бронь в ${table.previewReservation.startTime}`;
    }

    return `Свободен на ${this.state.selectedTime}`;
  }

  getTableHighlightText(table) {
    if (!this.state.selectedTime) {
      return table.reservationCount > 1
        ? `Ближайшая бронь из ${table.reservationCount} на эту дату`
        : 'Бронь на выбранную дату';
    }

    if (table.status === 'occupied') {
      const remainingMinutes = table.activeReservation?.remainingMinutes;
      return remainingMinutes
        ? `До освобождения ${remainingMinutes} ${this.formatMinutesLabel(remainingMinutes)}`
        : 'Активная бронь в выбранный момент';
    }

    if (table.status === 'upcoming') {
      return 'Начинается в ближайший час';
    }

    return 'Следующая бронь позже выбранного часа';
  }

  getReservationStatusLabel(reservation) {
    if (reservation.statusLabel) {
      return reservation.statusLabel;
    }

    if (!this.state.selectedTime) {
      return 'Запланирована';
    }

    if (reservation.status === 'active') {
      return 'Бронь идет';
    }

    if (reservation.status === 'upcoming') {
      return 'Предстоящая бронь';
    }

    return 'Запланирована';
  }

  renderReservationStatusBlock(reservation) {
    if (!this.state.selectedTime) {
      return '';
    }

    if (reservation.status === 'active') {
      return `
        <div class="reservation-focus active">
          <strong>${this.escapeHtml(`Стол ${reservation.tableNumber} забронирован`)}</strong>
          <span>${this.escapeHtml('Бронь идет')}</span>
          <span>${this.escapeHtml(`Занято до ${reservation.occupiedUntil || reservation.endTime}`)}</span>
          <span>${this.escapeHtml(this.getRemainingMinutesText(reservation.remainingMinutes))}</span>
        </div>
      `;
    }

    if (reservation.status === 'upcoming') {
      return `
        <div class="reservation-focus upcoming">
          <strong>${this.escapeHtml(`Стол ${reservation.tableNumber} забронирован`)}</strong>
          <span>${this.escapeHtml('Предстоящая бронь')}</span>
          <span>${this.escapeHtml(`С ${reservation.startTime} до ${reservation.endTime}`)}</span>
        </div>
      `;
    }

    return '';
  }

  getRemainingMinutesText(minutes) {
    if (minutes === null || minutes === undefined) {
      return '';
    }

    return `Осталось ${minutes} ${this.formatMinutesLabel(minutes)}`;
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

  formatTimeRange(reservation) {
    return `${reservation.startTime} - ${reservation.endTime}`;
  }

  formatHumanDate(dateString) {
    const date = new Date(`${dateString}T00:00:00`);
    return date.toLocaleDateString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  }

  addMinutesToTime(time, minutesToAdd) {
    const totalMinutes = this.toMinutes(time) + minutesToAdd;
    const clampedMinutes = Math.min(totalMinutes, (23 * 60) + 59);
    const safeHours = Math.floor(clampedMinutes / 60);
    const safeMinutes = clampedMinutes % 60;
    return `${String(safeHours).padStart(2, '0')}:${String(safeMinutes).padStart(2, '0')}`;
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

  isModalOpen() {
    return !this.elements.modalOverlay.classList.contains('hidden');
  }

  escapeHtml(value) {
    return String(value)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  const app = new BookingApp();
  await app.init();
});
