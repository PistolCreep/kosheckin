class AuthController {
  constructor(authService, validator, responseHelper, config) {
    this.authService = authService;
    this.validator = validator;
    this.responseHelper = responseHelper;
    this.config = config;
  }

  async login(req, res, requestParser) {
    const body = await requestParser.parseJsonBody(req);
    const username = this.validator.requireString(body.username, 'Логин');
    const password = this.validator.requireString(body.password, 'Пароль');

    const { session, user } = this.authService.login(username, password);
    const cookie = this.responseHelper.setCookie(this.config.sessionCookieName, session.token, {
      maxAge: Math.floor(this.config.sessionTtlMs / 1000),
      sameSite: 'Lax',
      path: '/',
    });

    this.responseHelper.json(
      res,
      200,
      { success: true, user },
      { 'Set-Cookie': cookie },
    );
  }

  getSession(req, res) {
    const session = req.session;
    this.responseHelper.json(res, 200, {
      success: true,
      user: {
        id: session.userId,
        username: session.username,
        displayName: session.displayName,
        role: session.role,
      },
    });
  }

  logout(req, res) {
    if (req.sessionToken) {
      this.authService.logout(req.sessionToken);
    }

    const expiredCookie = this.responseHelper.setCookie(this.config.sessionCookieName, '', {
      maxAge: 0,
      sameSite: 'Lax',
      path: '/',
    });

    this.responseHelper.noContent(res, { 'Set-Cookie': expiredCookie });
  }
}

module.exports = AuthController;
