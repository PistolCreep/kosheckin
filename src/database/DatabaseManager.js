const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const config = require('../config/appConfig');
const PasswordHasher = require('../utils/PasswordHasher');
const { addMinutesToTime } = require('../utils/DateTimeHelper');

class DatabaseManager {
  constructor() {
    fs.mkdirSync(path.dirname(config.databaseFile), { recursive: true });
    this.db = new DatabaseSync(config.databaseFile);
    this.passwordHasher = new PasswordHasher();
  }

  initialize() {
    this.enablePragmas();
    this.createTables();
    this.ensureReservationsSchema();
    this.normalizeReservationPhones();
    this.seedTables();
    this.seedAdmin();
  }

  enablePragmas() {
    this.db.exec(`
      PRAGMA foreign_keys = ON;
      PRAGMA journal_mode = WAL;
    `);
  }

  createTables() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        display_name TEXT NOT NULL,
        role TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS restaurant_tables (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        table_number INTEGER NOT NULL UNIQUE,
        seats_count INTEGER NOT NULL,
        zone TEXT DEFAULT ''
      );
    `);
  }

  ensureReservationsSchema() {
    const tableExists = this.db.prepare(`
      SELECT name
      FROM sqlite_master
      WHERE type = 'table' AND name = 'reservations'
    `).get();

    if (!tableExists) {
      this.createReservationsTable();
      return;
    }

    const columns = this.db.prepare('PRAGMA table_info(reservations)').all();
    const hasStartTime = columns.some((column) => column.name === 'start_time');
    const hasEndTime = columns.some((column) => column.name === 'end_time');
    const hasLegacyTime = columns.some((column) => column.name === 'reservation_time');

    if (!hasStartTime || !hasEndTime || hasLegacyTime) {
      this.migrateReservationsTable(columns);
      return;
    }

    this.ensureReservationStatusColumn();
    this.ensureReservationIndexes();
  }

  createReservationsTable() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS reservations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        table_id INTEGER NOT NULL,
        reservation_date TEXT NOT NULL,
        start_time TEXT NOT NULL,
        end_time TEXT NOT NULL,
        guest_count INTEGER NOT NULL,
        customer_name TEXT NOT NULL,
        phone TEXT NOT NULL,
        comment TEXT DEFAULT '',
        status TEXT NOT NULL DEFAULT 'new',
        created_at TEXT NOT NULL,
        FOREIGN KEY(table_id) REFERENCES restaurant_tables(id) ON DELETE CASCADE
      );
    `);

    this.ensureReservationStatusColumn();
    this.ensureReservationIndexes();
  }

  ensureReservationStatusColumn() {
    const columns = this.db.prepare('PRAGMA table_info(reservations)').all();
    const hasStatus = columns.some((column) => column.name === 'status');

    if (!hasStatus) {
      this.db.exec(`
        ALTER TABLE reservations
        ADD COLUMN status TEXT NOT NULL DEFAULT 'new'
      `);
    }

    this.db.exec(`
      UPDATE reservations
      SET status = 'new'
      WHERE status IS NULL
        OR TRIM(status) = ''
        OR status NOT IN ('new', 'confirmed', 'completed', 'cancelled')
    `);
  }

  normalizeReservationPhones() {
    const rows = this.db.prepare(`
      SELECT id, phone
      FROM reservations
      ORDER BY id ASC
    `).all();

    const updatePhone = this.db.prepare(`
      UPDATE reservations
      SET phone = ?
      WHERE id = ?
    `);

    for (const row of rows) {
      const normalizedPhone = this.normalizePhoneValue(row.phone);
      if (normalizedPhone && normalizedPhone !== row.phone) {
        updatePhone.run(normalizedPhone, row.id);
      }
    }
  }

  ensureReservationIndexes() {
    this.db.exec(`
      CREATE INDEX IF NOT EXISTS idx_reservations_table_date_time
      ON reservations (table_id, reservation_date, start_time, end_time);

      CREATE INDEX IF NOT EXISTS idx_reservations_date_time
      ON reservations (reservation_date, start_time, end_time);
    `);
  }

  normalizePhoneValue(phone) {
    const digits = String(phone || '').replace(/\D/g, '');
    if (!digits) {
      return '';
    }

    let localDigits = digits;
    if (digits.startsWith('7') || digits.startsWith('8')) {
      localDigits = digits.slice(1);
    }

    if (localDigits.length < 10) {
      return '';
    }

    return `+7${localDigits.slice(0, 10)}`;
  }

  migrateReservationsTable(columns) {
    const hasLegacyTime = columns.some((column) => column.name === 'reservation_time');
    const hasStartTime = columns.some((column) => column.name === 'start_time');
    const hasEndTime = columns.some((column) => column.name === 'end_time');
    const hasLegacyBackup = this.db.prepare(`
      SELECT name
      FROM sqlite_master
      WHERE type = 'table' AND name = 'reservations_legacy'
    `).get();

    if (hasLegacyBackup) {
      this.db.exec('DROP TABLE reservations_legacy');
    }

    const legacyRows = this.db.prepare(`
      SELECT
        id,
        table_id AS tableId,
        reservation_date AS reservationDate,
        ${hasLegacyTime ? 'reservation_time' : 'NULL'} AS reservationTime,
        ${hasStartTime ? 'start_time' : 'NULL'} AS startTime,
        ${hasEndTime ? 'end_time' : 'NULL'} AS endTime,
        guest_count AS guestCount,
        customer_name AS customerName,
        phone,
        comment,
        created_at AS createdAt
      FROM reservations
      ORDER BY id ASC
    `).all();

    try {
      this.db.exec('BEGIN');
      this.db.exec('ALTER TABLE reservations RENAME TO reservations_legacy');
      this.createReservationsTable();
      const insertReservation = this.db.prepare(`
        INSERT INTO reservations (
          id,
          table_id,
          reservation_date,
          start_time,
          end_time,
          guest_count,
          customer_name,
          phone,
          comment,
          status,
          created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const row of legacyRows) {
        const startTime = row.startTime || row.reservationTime;
        const endTime = row.endTime || addMinutesToTime(startTime, 60);

        insertReservation.run(
          row.id,
          row.tableId,
          row.reservationDate,
          startTime,
          endTime,
          row.guestCount,
          row.customerName,
          row.phone,
          row.comment || '',
          'new',
          row.createdAt,
        );
      }

      this.db.exec('DROP TABLE reservations_legacy');
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  seedTables() {
    const countRow = this.db.prepare('SELECT COUNT(*) AS count FROM restaurant_tables').get();
    if (countRow.count > 0) {
      return;
    }

    const seedTables = [
      { tableNumber: 1, seatsCount: 2, zone: 'Окно' },
      { tableNumber: 2, seatsCount: 2, zone: 'Окно' },
      { tableNumber: 3, seatsCount: 4, zone: 'Центральный зал' },
      { tableNumber: 4, seatsCount: 4, zone: 'Центральный зал' },
      { tableNumber: 5, seatsCount: 4, zone: 'Центральный зал' },
      { tableNumber: 6, seatsCount: 6, zone: 'Семейная зона' },
      { tableNumber: 7, seatsCount: 6, zone: 'Семейная зона' },
      { tableNumber: 8, seatsCount: 2, zone: 'Барная зона' },
      { tableNumber: 9, seatsCount: 2, zone: 'Барная зона' },
      { tableNumber: 10, seatsCount: 4, zone: 'Терраса' },
      { tableNumber: 11, seatsCount: 4, zone: 'Терраса' },
      { tableNumber: 12, seatsCount: 8, zone: 'Банкетная зона' },
    ];

    const statement = this.db.prepare(`
      INSERT INTO restaurant_tables (table_number, seats_count, zone)
      VALUES (?, ?, ?)
    `);

    for (const item of seedTables) {
      statement.run(item.tableNumber, item.seatsCount, item.zone);
    }
  }

  seedAdmin() {
    const row = this.db.prepare('SELECT COUNT(*) AS count FROM users').get();
    if (row.count > 0) {
      return;
    }

    const passwordHash = this.passwordHasher.hash('admin123');
    this.db.prepare(`
      INSERT INTO users (username, password_hash, display_name, role)
      VALUES (?, ?, ?, ?)
    `).run('admin', passwordHash, 'Администратор', 'admin');
  }

  getConnection() {
    return this.db;
  }
}

module.exports = DatabaseManager;
