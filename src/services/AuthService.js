const HttpError = require('../utils/HttpError');

class AuthService {
  constructor(userRepository, passwordHasher, sessionStore) {
    this.userRepository = userRepository;
    this.passwordHasher = passwordHasher;
    this.sessionStore = sessionStore;
  }

  login(username, password) {
    const user = this.userRepository.findByUsername(username);
    if (!user) {
      throw new HttpError(401, 'Неверный логин или пароль.');
    }

    const validPassword = this.passwordHasher.compare(password, user.password_hash);
    if (!validPassword) {
      throw new HttpError(401, 'Неверный логин или пароль.');
    }

    const session = this.sessionStore.create(user);
    const safeUser = {
      id: user.id,
      username: user.username,
      displayName: user.display_name,
      role: user.role,
    };

    return { session, user: safeUser };
  }

  getSession(token) {
    return this.sessionStore.get(token);
  }

  logout(token) {
    this.sessionStore.delete(token);
  }
}

module.exports = AuthService;
