(function initBookingUi(global) {
  const WEEK_DAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
  const BASE_TIME_STEP_MINUTES = 15;
  const DEFAULT_DATE_WINDOW_DAYS = 7;

  class BasePickerField {
    static closeAll(exceptInstance = null) {
      BasePickerField.instances.forEach((instance) => {
        if (instance !== exceptInstance) {
          instance.close();
        }
      });
    }

    constructor(root) {
      this.root = root;
      this.input = root.querySelector('input[type="hidden"]');
      this.trigger = root.querySelector('[data-picker-trigger]');
      this.valueNode = root.querySelector('[data-picker-value]');
      this.popover = root.querySelector('[data-picker-popover]');
      this.placeholder = root.dataset.placeholder || 'Выберите значение';
      this.emptyLabel = root.dataset.emptyLabel || this.placeholder;
      this.allowEmpty = root.dataset.allowEmpty === 'true';

      BasePickerField.instances.add(this);
      this.bindEvents();
      this.sync();
    }

    bindEvents() {
      this.trigger.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.toggle();
      });

      this.popover.addEventListener('click', (event) => {
        event.stopPropagation();
      });

      this.input.addEventListener('change', () => this.sync());
    }

    toggle() {
      if (this.root.classList.contains('open')) {
        this.close();
        return;
      }

      this.open();
    }

    open() {
      BasePickerField.closeAll(this);
      this.root.classList.add('open');
      this.render();
    }

    close() {
      this.root.classList.remove('open');
    }

    setValue(value, shouldNotify = true) {
      if (this.input.value === value) {
        this.sync();
        this.close();
        return;
      }

      this.input.value = value;
      this.sync();

      if (shouldNotify) {
        this.input.dispatchEvent(new Event('input', { bubbles: true }));
        this.input.dispatchEvent(new Event('change', { bubbles: true }));
      }

      this.close();
    }

    clear() {
      this.setValue('');
    }

    sync() {
      const hasValue = Boolean(this.input.value);
      this.valueNode.textContent = hasValue ? this.formatValue(this.input.value) : this.emptyLabel;
      this.valueNode.classList.toggle('placeholder', !hasValue);
      this.trigger.classList.toggle('empty', !hasValue);
    }

    formatValue(value) {
      return value;
    }
  }

  BasePickerField.instances = new Set();

  class DatePickerField extends BasePickerField {
    constructor(root) {
      super(root);
      this.dateWindowDays = Math.max(
        1,
        Number(root.dataset.dateWindowDays) || DEFAULT_DATE_WINDOW_DAYS,
      );
      this.refreshSelectableRange();
      this.viewDate = this.clampViewDate(this.getViewDateFromValue() || this.getToday());
    }

    open() {
      this.refreshSelectableRange();
      this.viewDate = this.clampViewDate(this.getViewDateFromValue() || this.getToday());
      super.open();
    }

    formatValue(value) {
      const date = this.parseDate(value);
      if (!date) {
        return this.emptyLabel;
      }

      return date.toLocaleDateString('ru-RU', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      });
    }

    getToday() {
      const now = new Date();
      return new Date(now.getFullYear(), now.getMonth(), now.getDate());
    }

    addDays(date, daysToAdd) {
      const result = new Date(date.getFullYear(), date.getMonth(), date.getDate());
      result.setDate(result.getDate() + daysToAdd);
      return result;
    }

    refreshSelectableRange() {
      this.minDate = this.getToday();
      this.maxDate = this.addDays(this.minDate, this.dateWindowDays - 1);
    }

    isSameDay(left, right) {
      return left.getFullYear() === right.getFullYear()
        && left.getMonth() === right.getMonth()
        && left.getDate() === right.getDate();
    }

    isSelectableDate(date) {
      return date >= this.minDate && date <= this.maxDate;
    }

    monthHasSelectableDates(date) {
      const monthStart = new Date(date.getFullYear(), date.getMonth(), 1);
      const monthEnd = new Date(date.getFullYear(), date.getMonth() + 1, 0);
      return monthEnd >= this.minDate && monthStart <= this.maxDate;
    }

    clampViewDate(date) {
      if (this.monthHasSelectableDates(date)) {
        return new Date(date.getFullYear(), date.getMonth(), 1);
      }

      if (date < this.minDate) {
        return new Date(this.minDate.getFullYear(), this.minDate.getMonth(), 1);
      }

      return new Date(this.maxDate.getFullYear(), this.maxDate.getMonth(), 1);
    }

    getViewDateFromValue() {
      const parsed = this.parseDate(this.input.value);
      return parsed ? new Date(parsed.getFullYear(), parsed.getMonth(), 1) : null;
    }

    parseDate(value) {
      if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return null;
      }

      const [year, month, day] = value.split('-').map(Number);
      const date = new Date(year, month - 1, day);
      return Number.isNaN(date.getTime()) ? null : date;
    }

    formatDateValue(date) {
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const day = String(date.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    }

    changeMonth(offset) {
      const nextViewDate = new Date(this.viewDate.getFullYear(), this.viewDate.getMonth() + offset, 1);
      if (!this.monthHasSelectableDates(nextViewDate)) {
        return;
      }

      this.viewDate = nextViewDate;
      this.render();
    }

    render() {
      const currentMonth = this.viewDate.getMonth();
      const currentYear = this.viewDate.getFullYear();
      const selectedDate = this.parseDate(this.input.value);
      const selectedValue = selectedDate && this.isSelectableDate(selectedDate)
        ? this.formatDateValue(selectedDate)
        : '';
      const todayValue = this.formatDateValue(this.minDate);
      const firstDay = new Date(currentYear, currentMonth, 1);
      const monthLabel = firstDay.toLocaleDateString('ru-RU', {
        month: 'long',
        year: 'numeric',
      });
      const firstWeekDay = (firstDay.getDay() + 6) % 7;
      const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
      const previousMonth = new Date(currentYear, currentMonth - 1, 1);
      const nextMonth = new Date(currentYear, currentMonth + 1, 1);
      const canGoPrev = this.monthHasSelectableDates(previousMonth);
      const canGoNext = this.monthHasSelectableDates(nextMonth);

      let dayButtons = '';
      for (let index = 0; index < firstWeekDay; index += 1) {
        dayButtons += '<span class="picker-day placeholder"></span>';
      }

      for (let day = 1; day <= daysInMonth; day += 1) {
        const date = new Date(currentYear, currentMonth, day);
        const value = this.formatDateValue(date);
        const classes = ['picker-day'];
        const isDisabled = !this.isSelectableDate(date);

        if (value === selectedValue) {
          classes.push('selected');
        }

        if (value === todayValue) {
          classes.push('today');
        }

        if (isDisabled) {
          classes.push('disabled');
        }

        dayButtons += `
          <button
            type="button"
            class="${classes.join(' ')}"
            data-date-value="${value}"
            ${isDisabled ? 'disabled aria-disabled="true"' : ''}
          >
            ${day}
          </button>
        `;
      }

      this.popover.innerHTML = `
        <div class="picker-shell">
          <div class="picker-toolbar">
            <button
              type="button"
              class="picker-nav-button"
              data-month-offset="-1"
              ${canGoPrev ? '' : 'disabled aria-disabled="true"'}
            >&larr;</button>
            <strong>${monthLabel}</strong>
            <button
              type="button"
              class="picker-nav-button"
              data-month-offset="1"
              ${canGoNext ? '' : 'disabled aria-disabled="true"'}
            >&rarr;</button>
          </div>
          <div class="picker-weekdays">
            ${WEEK_DAYS.map((day) => `<span>${day}</span>`).join('')}
          </div>
          <div class="picker-days-grid">
            ${dayButtons}
          </div>
          ${this.allowEmpty ? `
            <div class="picker-footer">
              <button type="button" class="picker-clear-button" data-picker-clear>Очистить</button>
            </div>
          ` : ''}
        </div>
      `;

      this.popover.querySelectorAll('[data-month-offset]').forEach((button) => {
        button.addEventListener('click', () => this.changeMonth(Number(button.dataset.monthOffset)));
      });

      this.popover.querySelectorAll('[data-date-value]').forEach((button) => {
        button.addEventListener('click', () => this.setValue(button.dataset.dateValue));
      });

      const clearButton = this.popover.querySelector('[data-picker-clear]');
      if (clearButton) {
        clearButton.addEventListener('click', () => this.clear());
      }
    }
  }

  class TimePickerField extends BasePickerField {
    constructor(root) {
      super(root);
      this.stepMinutes = Number(root.dataset.stepMinutes) || BASE_TIME_STEP_MINUTES;
      this.timeRole = root.dataset.timeRole || '';
      this.availability = null;
    }

    setAvailability(config = null) {
      if (!config) {
        this.availability = null;
      } else {
        this.availability = {
          date: config.date || '',
          role: config.role || this.timeRole || '',
          pairedValue: config.pairedValue || '',
          occupiedIntervals: Array.isArray(config.occupiedIntervals)
            ? config.occupiedIntervals.map((interval) => ({
              startTime: interval.startTime,
              endTime: interval.endTime,
            }))
            : [],
        };
      }

      if (this.root.classList.contains('open')) {
        this.render();
      }
    }

    timeToMinutes(time) {
      const [hours, minutes] = String(time || '').split(':').map(Number);
      return (hours * 60) + minutes;
    }

    isTimeWithinInterval(time, startTime, endTime) {
      const value = this.timeToMinutes(time);
      return value >= this.timeToMinutes(startTime) && value < this.timeToMinutes(endTime);
    }

    hasRangeConflict(startTime, endTime, occupiedIntervals) {
      return occupiedIntervals.some((interval) => (
        startTime < interval.endTime && endTime > interval.startTime
      ));
    }

    getSlotState(value) {
      if (!this.availability || !this.availability.date) {
        return {
          disabled: false,
          occupied: false,
          conflict: false,
          title: '',
        };
      }

      const { occupiedIntervals, pairedValue, role } = this.availability;
      const occupiedInterval = occupiedIntervals.find((interval) =>
        this.isTimeWithinInterval(value, interval.startTime, interval.endTime),
      ) || null;

      let disabled = Boolean(occupiedInterval);
      let conflict = false;

      if (role === 'start' && pairedValue) {
        if (this.timeToMinutes(value) >= this.timeToMinutes(pairedValue)) {
          disabled = true;
          conflict = !occupiedInterval;
        } else if (this.hasRangeConflict(value, pairedValue, occupiedIntervals)) {
          disabled = true;
          conflict = !occupiedInterval;
        }
      }

      if (role === 'end' && pairedValue) {
        if (this.timeToMinutes(value) <= this.timeToMinutes(pairedValue)) {
          disabled = true;
          conflict = !occupiedInterval;
        } else if (this.hasRangeConflict(pairedValue, value, occupiedIntervals)) {
          disabled = true;
          conflict = !occupiedInterval;
        }
      }

      let title = '';
      if (occupiedInterval) {
        title = `Занято: ${occupiedInterval.startTime} - ${occupiedInterval.endTime}`;
      } else if (conflict) {
        title = 'Выбранный интервал пересечётся с существующей бронью';
      }

      return {
        disabled,
        occupied: Boolean(occupiedInterval),
        conflict,
        title,
      };
    }

    renderAvailabilitySummary() {
      if (!this.availability || !this.availability.role || this.availability.role === 'filter') {
        return '';
      }

      if (!this.availability.date) {
        return `
          <div class="picker-availability">
            <p class="picker-helper">Сначала выберите дату для этого стола.</p>
          </div>
        `;
      }

      if (!this.availability.occupiedIntervals.length) {
        return `
          <div class="picker-availability">
            <p class="picker-helper">На эту дату занятых интервалов нет.</p>
          </div>
        `;
      }

      const intervals = this.availability.occupiedIntervals.map((interval) => `
        <span class="picker-interval-chip">${interval.startTime} - ${interval.endTime}</span>
      `).join('');

      return `
        <div class="picker-availability">
          <p class="picker-helper danger">Красным показаны занятые интервалы этого стола.</p>
          <div class="picker-interval-list">
            ${intervals}
          </div>
        </div>
      `;
    }

    render() {
      const selectedValue = this.input.value;
      const slots = [];

      for (let minutes = 0; minutes < 24 * 60; minutes += this.stepMinutes) {
        const hours = String(Math.floor(minutes / 60)).padStart(2, '0');
        const mins = String(minutes % 60).padStart(2, '0');
        const value = `${hours}:${mins}`;
        const slotState = this.getSlotState(value);
        const classes = ['picker-time-slot'];

        if (value === selectedValue) {
          classes.push('selected');
        }

        if (slotState.occupied) {
          classes.push('occupied');
        } else if (slotState.conflict) {
          classes.push('conflict');
        }

        slots.push(`
          <button
            type="button"
            class="${classes.join(' ')}"
            data-time-value="${value}"
            ${slotState.disabled ? 'disabled' : ''}
            ${slotState.title ? `title="${slotState.title}"` : ''}
          >
            ${value}
          </button>
        `);
      }

      this.popover.innerHTML = `
        <div class="picker-shell">
          <div class="picker-toolbar compact">
            <strong>Выберите время</strong>
          </div>
          ${this.renderAvailabilitySummary()}
          <div class="picker-time-grid">
            ${slots.join('')}
          </div>
          ${this.allowEmpty ? `
            <div class="picker-footer">
              <button type="button" class="picker-clear-button" data-picker-clear>Без времени</button>
            </div>
          ` : ''}
        </div>
      `;

      this.popover.querySelectorAll('[data-time-value]').forEach((button) => {
        button.addEventListener('click', () => this.setValue(button.dataset.timeValue));
      });

      const clearButton = this.popover.querySelector('[data-picker-clear]');
      if (clearButton) {
        clearButton.addEventListener('click', () => this.clear());
      }

      const selectedSlot = this.popover.querySelector('.picker-time-slot.selected');
      if (selectedSlot) {
        requestAnimationFrame(() => {
          selectedSlot.scrollIntoView({ block: 'nearest' });
        });
      }
    }
  }

  class PhoneFieldController {
    constructor(input) {
      this.input = input;
      if (!this.input) {
        return;
      }

      this.bindEvents();
    }

    bindEvents() {
      this.input.addEventListener('focus', () => {
        if (!this.input.value) {
          this.input.value = '+7';
        }
        this.ensureCaretAfterPrefix();
      });

      this.input.addEventListener('click', () => this.ensureCaretAfterPrefix());

      this.input.addEventListener('keydown', (event) => {
        const navigationKeys = new Set([
          'ArrowLeft',
          'ArrowRight',
          'ArrowUp',
          'ArrowDown',
          'Tab',
          'Shift',
          'Home',
          'End',
        ]);

        if (event.ctrlKey || event.metaKey || navigationKeys.has(event.key)) {
          return;
        }

        if (event.key === 'Backspace' && this.input.selectionStart <= 2) {
          event.preventDefault();
          return;
        }

        if (event.key === 'Delete' && this.input.selectionStart < 2) {
          event.preventDefault();
          return;
        }

        if (event.key.length === 1 && !/\d/.test(event.key)) {
          event.preventDefault();
        }
      });

      this.input.addEventListener('input', () => {
        this.input.value = this.normalize(this.input.value);
        this.ensureCaretAfterPrefix();
      });

      this.input.addEventListener('blur', () => {
        if (this.input.value === '+7') {
          this.input.value = '';
        }
      });
    }

    normalize(rawValue) {
      const digits = String(rawValue || '').replace(/\D/g, '');
      if (!digits) {
        return '';
      }

      const localNumber = digits.startsWith('7') ? digits.slice(1, 11) : digits.slice(0, 10);
      return `+7${localNumber}`;
    }

    ensureCaretAfterPrefix() {
      if (document.activeElement !== this.input || this.input.value.length < 2) {
        return;
      }

      const safePosition = Math.max(2, this.input.selectionStart || 0);
      this.input.setSelectionRange(safePosition, safePosition);
    }

    setValue(value) {
      this.input.value = value || '';
    }

    clear() {
      this.input.value = '';
    }
  }

  document.addEventListener('click', () => BasePickerField.closeAll());
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      BasePickerField.closeAll();
    }
  });

  global.BookingUi = {
    DatePickerField,
    PhoneFieldController,
    TimePickerField,
  };
}(window));
