class ReservationRepository {
  constructor(databaseManager) {
    this.db = databaseManager.getConnection();
  }

  getSelectFields(includeTable = false) {
    return `
      r.id,
      r.table_id AS tableId,
      ${includeTable ? 't.table_number AS tableNumber,' : ''}
      r.reservation_date AS reservationDate,
      r.start_time AS startTime,
      r.end_time AS endTime,
      r.guest_count AS guestCount,
      r.customer_name AS customerName,
      r.phone,
      r.comment,
      r.status AS bookingStatus,
      r.created_at AS createdAt
    `;
  }

  findAll() {
    return this.db.prepare(`
      SELECT
        ${this.getSelectFields(true)}
      FROM reservations r
      INNER JOIN restaurant_tables t ON t.id = r.table_id
      ORDER BY r.reservation_date ASC, r.start_time ASC, t.table_number ASC
    `).all();
  }

  findAllByDate(date) {
    return this.db.prepare(`
      SELECT
        ${this.getSelectFields(true)}
      FROM reservations r
      INNER JOIN restaurant_tables t ON t.id = r.table_id
      WHERE r.reservation_date = ?
        AND r.status != 'cancelled'
      ORDER BY r.start_time ASC, t.table_number ASC
    `).all(date);
  }

  findAllByDateStartingFromTime(date, time) {
    return this.db.prepare(`
      SELECT
        ${this.getSelectFields(true)}
      FROM reservations r
      INNER JOIN restaurant_tables t ON t.id = r.table_id
      WHERE r.reservation_date = ?
        AND r.status != 'cancelled'
        AND r.start_time >= ?
      ORDER BY r.start_time ASC, t.table_number ASC
    `).all(date, time);
  }

  findAllByDateRelevantToTime(date, time) {
    return this.db.prepare(`
      SELECT
        ${this.getSelectFields(true)}
      FROM reservations r
      INNER JOIN restaurant_tables t ON t.id = r.table_id
      WHERE r.reservation_date = ?
        AND r.status != 'cancelled'
        AND (
          (r.start_time <= ? AND r.end_time > ?)
          OR r.start_time > ?
        )
      ORDER BY
        CASE
          WHEN r.start_time <= ? AND r.end_time > ? THEN 0
          ELSE 1
        END ASC,
        r.start_time ASC,
        t.table_number ASC
    `).all(date, time, time, time, time, time);
  }

  findByTableAndDate(tableId, date, excludedId = null) {
    const query = `
      SELECT
        ${this.getSelectFields(false)}
      FROM reservations r
      WHERE r.table_id = ?
        AND r.reservation_date = ?
        AND r.status != 'cancelled'
        ${excludedId ? 'AND r.id != ?' : ''}
      ORDER BY r.start_time ASC
    `;

    return excludedId
      ? this.db.prepare(query).all(tableId, date, excludedId)
      : this.db.prepare(query).all(tableId, date);
  }

  findById(id) {
    return this.db.prepare(`
      SELECT
        ${this.getSelectFields(true)}
      FROM reservations r
      INNER JOIN restaurant_tables t ON t.id = r.table_id
      WHERE r.id = ?
    `).get(id);
  }

  findOverlappingReservation(tableId, date, startTime, endTime, excludedId = null) {
    if (excludedId) {
      return this.db.prepare(`
        SELECT id
        FROM reservations
        WHERE table_id = ?
          AND reservation_date = ?
          AND status != 'cancelled'
          AND start_time < ?
          AND end_time > ?
          AND id != ?
        ORDER BY start_time ASC
        LIMIT 1
      `).get(tableId, date, endTime, startTime, excludedId);
    }

    return this.db.prepare(`
      SELECT id
      FROM reservations
      WHERE table_id = ?
        AND reservation_date = ?
        AND status != 'cancelled'
        AND start_time < ?
        AND end_time > ?
      ORDER BY start_time ASC
      LIMIT 1
    `).get(tableId, date, endTime, startTime);
  }

  create(payload) {
    const created = this.db.prepare(`
      INSERT INTO reservations (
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
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      RETURNING id
    `).get(
      payload.tableId,
      payload.reservationDate,
      payload.startTime,
      payload.endTime,
      payload.guestCount,
      payload.customerName,
      payload.phone,
      payload.comment,
      payload.status || 'new',
      payload.createdAt,
    );

    return this.findById(created.id);
  }

  update(id, payload) {
    const updated = this.db.prepare(`
      UPDATE reservations
      SET table_id = ?,
          reservation_date = ?,
          start_time = ?,
          end_time = ?,
          guest_count = ?,
          customer_name = ?,
          phone = ?,
          comment = ?
      WHERE id = ?
      RETURNING id
    `).get(
      payload.tableId,
      payload.reservationDate,
      payload.startTime,
      payload.endTime,
      payload.guestCount,
      payload.customerName,
      payload.phone,
      payload.comment,
      id,
    );

    return updated ? this.findById(updated.id) : null;
  }

  updateStatus(id, status) {
    const updated = this.db.prepare(`
      UPDATE reservations
      SET status = ?
      WHERE id = ?
      RETURNING id
    `).get(status, id);

    return updated ? this.findById(updated.id) : null;
  }

  delete(id) {
    return this.db.prepare('DELETE FROM reservations WHERE id = ?').run(id);
  }
}

module.exports = ReservationRepository;
