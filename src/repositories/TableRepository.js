class TableRepository {
  constructor(databaseManager) {
    this.db = databaseManager.getConnection();
  }

  findAll() {
    return this.db.prepare(`
      SELECT id, table_number AS tableNumber, seats_count AS seatsCount, zone
      FROM restaurant_tables
      ORDER BY table_number ASC
    `).all();
  }

  findById(id) {
    return this.db.prepare(`
      SELECT id, table_number AS tableNumber, seats_count AS seatsCount, zone
      FROM restaurant_tables
      WHERE id = ?
    `).get(id);
  }
}

module.exports = TableRepository;
