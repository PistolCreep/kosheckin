const STATUS_OPTIONS = [
  { value: 'new', label: 'Новая' },
  { value: 'confirmed', label: 'Подтверждена' },
  { value: 'completed', label: 'Завершена' },
  { value: 'cancelled', label: 'Отменена' },
];

class AdminApiClient {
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

    const data = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(data?.message || 'Не удалось выполнить запрос.');
    }

    return data;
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

  getReservations() {
    return this.request('/api/admin/reservations');
  }

  updateReservationStatus(id, status) {
    return this.request(`/api/admin/reservations/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  }

  deleteReservation(id) {
    return this.request(`/api/admin/reservations/${id}`, {
      method: 'DELETE',
    });
  }
}

class AdminBookingApp {
  constructor() {
    this.api = new AdminApiClient();
    this.state = {
      user: null,
      reservations: [],
    };

    this.elements = {
      loginView: document.getElementById('loginView'),
      adminView: document.getElementById('adminView'),
      loginForm: document.getElementById('loginForm'),
      loginError: document.getElementById('loginError'),
      adminError: document.getElementById('adminError'),
      currentUserName: document.getElementById('currentUserName'),
      refreshButton: document.getElementById('refreshButton'),
      logoutButton: document.getElementById('logoutButton'),
      reservationCountText: document.getElementById('reservationCountText'),
      reservationList: document.getElementById('reservationList'),
      summaryNew: document.getElementById('summaryNew'),
      summaryConfirmed: document.getElementById('summaryConfirmed'),
      summaryCompleted: document.getElementById('summaryCompleted'),
      summaryCancelled: document.getElementById('summaryCancelled'),
    };
  }

  async init() {
    this.bindEvents();

    try {
      const data = await this.api.getSession();
      this.state.user = data.user;
      this.showAdmin();
      await this.loadReservations();
    } catch {
      this.showLogin();
    }
  }

  bindEvents() {
    this.elements.loginForm.addEventListener('submit', (event) => this.handleLogin(event));
    this.elements.logoutButton.addEventListener('click', () => this.handleLogout());
    this.elements.refreshButton.addEventListener('click', () => this.loadReservations());
  }

  async handleLogin(event) {
    event.preventDefault();
    this.elements.loginError.textContent = '';

    const formData = new FormData(this.elements.loginForm);
    const payload = {
      username: String(formData.get('username') || '').trim(),
      password: String(formData.get('password') || '').trim(),
    };

    try {
      const data = await this.api.login(payload);
      this.state.user = data.user;
      this.elements.loginForm.reset();
      this.showAdmin();
      await this.loadReservations();
    } catch (error) {
      this.elements.loginError.textContent = error.message;
    }
  }

  async handleLogout() {
    try {
      await this.api.logout();
    } finally {
      this.state.user = null;
      this.state.reservations = [];
      this.showLogin();
    }
  }

  showLogin() {
    this.elements.loginView.classList.add('active');
    this.elements.adminView.classList.remove('active');
    this.elements.adminError.textContent = '';
  }

  showAdmin() {
    this.elements.loginView.classList.remove('active');
    this.elements.adminView.classList.add('active');
    this.elements.currentUserName.textContent =
      this.state.user.displayName || this.state.user.username;
  }

  async loadReservations() {
    this.elements.adminError.textContent = '';
    this.elements.refreshButton.disabled = true;

    try {
      const data = await this.api.getReservations();
      this.state.reservations = data.reservations || [];
      this.renderSummary();
      this.renderReservationList();
    } catch (error) {
      this.elements.adminError.textContent = error.message;
      this.elements.reservationList.innerHTML = '';
    } finally {
      this.elements.refreshButton.disabled = false;
    }
  }

  renderSummary() {
    const counts = this.state.reservations.reduce((acc, reservation) => {
      acc[reservation.bookingStatus] = (acc[reservation.bookingStatus] || 0) + 1;
      return acc;
    }, {});

    this.elements.summaryNew.textContent = counts.new || 0;
    this.elements.summaryConfirmed.textContent = counts.confirmed || 0;
    this.elements.summaryCompleted.textContent = counts.completed || 0;
    this.elements.summaryCancelled.textContent = counts.cancelled || 0;
    this.elements.reservationCountText.textContent = `Всего бронирований: ${this.state.reservations.length}`;
  }

  renderReservationList() {
    if (!this.state.reservations.length) {
      this.elements.reservationList.innerHTML = `
        <div class="empty-state">Список бронирований пуст.</div>
      `;
      return;
    }

    const groups = this.groupReservationsByDate(this.state.reservations);

    this.elements.reservationList.innerHTML = groups.map((group) => `
      <section class="reservation-group">
        <div class="reservation-group-head">
          <div>
            <h4>${this.escapeHtml(this.formatHumanDate(group.date))}</h4>
            <p class="muted">${group.items.length} ${this.getReservationWord(group.items.length)}</p>
          </div>
        </div>

        <div class="admin-reservation-list">
          ${group.items.map((reservation) => this.renderReservationCard(reservation)).join('')}
        </div>
      </section>
    `).join('');

    this.bindReservationActions();
  }

  renderReservationCard(reservation) {
    return `
      <article class="admin-reservation-card">
        <div class="reservation-card-head">
          <div>
            <div class="card-title-row">
              <h5>${this.escapeHtml(reservation.customerName)}</h5>
              <span class="status-badge ${reservation.bookingStatus}">
                ${this.escapeHtml(reservation.bookingStatusLabel)}
              </span>
            </div>
            <p class="muted">
              Стол ${reservation.tableNumber} · ${reservation.startTime} - ${reservation.endTime} · ${reservation.guestCount} гостей
            </p>
          </div>
        </div>

        <div class="reservation-meta-grid">
          <span><strong>Телефон:</strong> ${this.escapeHtml(reservation.phone)}</span>
          <span><strong>Комментарий:</strong> ${this.escapeHtml(reservation.comment || 'Без комментария')}</span>
          <span><strong>Создана:</strong> ${this.escapeHtml(this.formatDateTime(reservation.createdAt))}</span>
        </div>

        <div class="reservation-card-actions">
          <label class="status-field">
            <span>Статус</span>
            <select data-status-id="${reservation.id}" data-current-status="${reservation.bookingStatus}" class="status-select">
              ${STATUS_OPTIONS.map((option) => `
                <option value="${option.value}" ${option.value === reservation.bookingStatus ? 'selected' : ''}>
                  ${option.label}
                </option>
              `).join('')}
            </select>
          </label>

          <button type="button" class="small-button delete" data-delete-id="${reservation.id}">
            Удалить
          </button>
        </div>
      </article>
    `;
  }

  bindReservationActions() {
    this.elements.reservationList.querySelectorAll('[data-status-id]').forEach((select) => {
      select.addEventListener('change', async () => {
        const reservationId = Number(select.dataset.statusId);
        const previousStatus = select.dataset.currentStatus;
        const nextStatus = select.value;

        if (previousStatus === nextStatus) {
          return;
        }

        select.disabled = true;
        this.elements.adminError.textContent = '';

        try {
          await this.api.updateReservationStatus(reservationId, nextStatus);
          await this.loadReservations();
        } catch (error) {
          select.value = previousStatus;
          this.elements.adminError.textContent = error.message;
        } finally {
          select.disabled = false;
        }
      });
    });

    this.elements.reservationList.querySelectorAll('[data-delete-id]').forEach((button) => {
      button.addEventListener('click', async () => {
        const reservationId = Number(button.dataset.deleteId);
        const confirmed = window.confirm('Удалить выбранную бронь?');

        if (!confirmed) {
          return;
        }

        button.disabled = true;
        this.elements.adminError.textContent = '';

        try {
          await this.api.deleteReservation(reservationId);
          await this.loadReservations();
        } catch (error) {
          this.elements.adminError.textContent = error.message;
        } finally {
          button.disabled = false;
        }
      });
    });
  }

  groupReservationsByDate(reservations) {
    const groups = new Map();

    reservations.forEach((reservation) => {
      const items = groups.get(reservation.reservationDate) || [];
      items.push(reservation);
      groups.set(reservation.reservationDate, items);
    });

    return [...groups.entries()]
      .map(([date, items]) => ({ date, items }))
      .sort((left, right) => right.date.localeCompare(left.date));
  }

  formatHumanDate(dateString) {
    const date = new Date(`${dateString}T00:00:00`);
    return date.toLocaleDateString('ru-RU', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
  }

  formatDateTime(isoString) {
    if (!isoString) {
      return '—';
    }

    const date = new Date(isoString);
    return date.toLocaleString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  getReservationWord(count) {
    const normalized = Math.abs(Number(count)) % 100;
    const lastDigit = normalized % 10;

    if (normalized >= 11 && normalized <= 19) {
      return 'броней';
    }

    if (lastDigit === 1) {
      return 'бронь';
    }

    if (lastDigit >= 2 && lastDigit <= 4) {
      return 'брони';
    }

    return 'броней';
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
  const app = new AdminBookingApp();
  await app.init();
});
