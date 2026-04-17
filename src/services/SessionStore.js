const crypto = require('crypto');
const config = require('../config/appConfig');

class SessionStore {
  constructor() {
    this.sessions = new Map();
  }

  create(user) {
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = Date.now() + config.sessionTtlMs;
    this.sessions.set(token, {
      token,
      userId: user.id,
      username: user.username,
      displayName: user.display_name || user.displayName,
      role: user.role,
      expiresAt,
    });
    return this.sessions.get(token);
  }

  get(token) {
    if (!token) return null;
    const session = this.sessions.get(token);
    if (!session) return null;
    if (session.expiresAt < Date.now()) {
      this.sessions.delete(token);
      return null;
    }
    return session;
  }

  delete(token) {
    this.sessions.delete(token);
  }
}

module.exports = SessionStore;
