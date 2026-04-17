const HttpError = require('../utils/HttpError');

class AuthMiddleware {
  constructor(authService, requestParser, config) {
    this.authService = authService;
    this.requestParser = requestParser;
    this.config = config;
  }

  requireAuth(req) {
    const cookies = this.requestParser.parseCookies(req);
    const token = cookies[this.config.sessionCookieName];
    const session = this.authService.getSession(token);
    if (!session) {
      throw new HttpError(401, 'Требуется авторизация.');
    }
    req.session = session;
    req.sessionToken = token;
    return session;
  }
}

module.exports = AuthMiddleware;
