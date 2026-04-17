const crypto = require('crypto');
const config = require('../config/appConfig');

class PasswordHasher {
  hash(password) {
    return crypto.scryptSync(password, config.passwordSalt, 64).toString('hex');
  }

  compare(password, hash) {
    const incoming = this.hash(password);
    return crypto.timingSafeEqual(Buffer.from(incoming, 'hex'), Buffer.from(hash, 'hex'));
  }
}

module.exports = PasswordHasher;
