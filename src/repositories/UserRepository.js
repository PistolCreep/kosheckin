class UserRepository {
  constructor(databaseManager) {
    this.db = databaseManager.getConnection();
  }

  findByUsername(username) {
    return this.db.prepare(`
      SELECT id, username, password_hash, display_name, role
      FROM users
      WHERE username = ?
    `).get(username);
  }

  findById(id) {
    return this.db.prepare(`
      SELECT id, username, display_name, role
      FROM users
      WHERE id = ?
    `).get(id);
  }
}

module.exports = UserRepository;
