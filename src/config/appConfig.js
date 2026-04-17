const path = require('path');

class AppConfig {
  constructor() {
    this.port = Number(process.env.PORT || 3000);
    this.host = process.env.HOST || '0.0.0.0';
    this.publicDir = path.join(process.cwd(), 'public');
    this.databaseFile = path.join(process.cwd(), 'data', 'restaurant.sqlite');
    this.sessionCookieName = 'booking_session';
    this.sessionTtlMs = 1000 * 60 * 60 * 8;
    this.passwordSalt = 'nefedov-booking-salt';
    this.bookingWindowDays = 7;
  }
}

module.exports = new AppConfig();
