const fs = require('fs');
const path = require('path');
const HttpError = require('../utils/HttpError');

class Router {
  constructor({ responseHelper, requestParser, authMiddleware, publicDir }) {
    this.responseHelper = responseHelper;
    this.requestParser = requestParser;
    this.authMiddleware = authMiddleware;
    this.publicDir = publicDir;
  }

  async handle(req, res, controllers) {
    try {
      const url = this.requestParser.parseUrl(req);
      const pathname = url.pathname;

      if (pathname.startsWith('/api/')) {
        return this.handleApi(req, res, pathname, controllers);
      }

      if (pathname === '/') {
        return this.serveFile(res, path.join(this.publicDir, 'index.html'));
      }

      if (pathname === '/login' || pathname === '/admin') {
        return this.serveFile(res, path.join(this.publicDir, 'admin.html'));
      }

      return this.handleStatic(res, pathname);
    } catch (error) {
      return this.handleError(res, error);
    }
  }

  async handleApi(req, res, pathname, controllers) {
    const method = req.method.toUpperCase();

    if (pathname === '/api/auth/login' && method === 'POST') {
      return controllers.auth.login(req, res, this.requestParser);
    }

    if (pathname === '/api/auth/session' && method === 'GET') {
      this.authMiddleware.requireAuth(req);
      return controllers.auth.getSession(req, res);
    }

    if (pathname === '/api/auth/logout' && method === 'POST') {
      this.authMiddleware.requireAuth(req);
      return controllers.auth.logout(req, res);
    }

    if (pathname === '/api/public/reservations' && method === 'POST') {
      return controllers.reservations.createPublic(req, res, this.requestParser);
    }

    if (pathname === '/api/admin/reservations' && method === 'GET') {
      this.authMiddleware.requireAuth(req);
      return controllers.reservations.listAll(req, res);
    }

    if (pathname === '/api/tables' && method === 'GET') {
      this.authMiddleware.requireAuth(req);
      return controllers.tables.list(req, res, this.requestParser);
    }

    if (pathname === '/api/reservations' && method === 'GET') {
      this.authMiddleware.requireAuth(req);
      return controllers.reservations.listByDate(req, res, this.requestParser);
    }

    if (pathname === '/api/reservations' && method === 'POST') {
      this.authMiddleware.requireAuth(req);
      return controllers.reservations.create(req, res, this.requestParser);
    }

    const tableMatch = pathname.match(/^\/api\/tables\/(\d+)\/reservations$/);
    if (tableMatch && method === 'GET') {
      this.authMiddleware.requireAuth(req);
      return controllers.reservations.listByTable(req, res, this.requestParser, tableMatch[1]);
    }

    const reservationMatch = pathname.match(/^\/api\/reservations\/(\d+)$/);
    if (reservationMatch && method === 'PUT') {
      this.authMiddleware.requireAuth(req);
      return controllers.reservations.update(req, res, this.requestParser, reservationMatch[1]);
    }

    if (reservationMatch && method === 'DELETE') {
      this.authMiddleware.requireAuth(req);
      return controllers.reservations.delete(req, res, reservationMatch[1]);
    }

    const adminReservationStatusMatch = pathname.match(/^\/api\/admin\/reservations\/(\d+)\/status$/);
    if (adminReservationStatusMatch && method === 'PATCH') {
      this.authMiddleware.requireAuth(req);
      return controllers.reservations.updateStatus(
        req,
        res,
        this.requestParser,
        adminReservationStatusMatch[1],
      );
    }

    const adminReservationMatch = pathname.match(/^\/api\/admin\/reservations\/(\d+)$/);
    if (adminReservationMatch && method === 'DELETE') {
      this.authMiddleware.requireAuth(req);
      return controllers.reservations.delete(req, res, adminReservationMatch[1]);
    }

    throw new HttpError(404, 'Маршрут не найден.');
  }

  handleStatic(res, pathname) {
    const safePath = path.normalize(path.join(this.publicDir, pathname));
    if (!safePath.startsWith(this.publicDir)) {
      throw new HttpError(403, 'Доступ запрещен.');
    }

    if (!fs.existsSync(safePath) || fs.statSync(safePath).isDirectory()) {
      throw new HttpError(404, 'Файл не найден.');
    }

    return this.serveFile(res, safePath);
  }

  serveFile(res, filePath) {
    const extension = path.extname(filePath).toLowerCase();
    const mimeTypes = {
      '.html': 'text/html; charset=UTF-8',
      '.css': 'text/css; charset=UTF-8',
      '.js': 'text/javascript; charset=UTF-8',
      '.json': 'application/json; charset=UTF-8',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.svg': 'image/svg+xml; charset=UTF-8',
      '.ico': 'image/x-icon',
    };
    const textExtensions = new Set(['.html', '.css', '.js', '.json', '.svg']);
    const content = textExtensions.has(extension)
      ? fs.readFileSync(filePath, 'utf8')
      : fs.readFileSync(filePath);
    const contentLength = typeof content === 'string'
      ? Buffer.byteLength(content, 'utf8')
      : content.length;

    res.writeHead(200, {
      'Content-Type': mimeTypes[extension] || 'application/octet-stream',
      'Content-Length': contentLength,
    });
    res.end(content);
  }

  handleError(res, error) {
    if (error instanceof SyntaxError) {
      return this.responseHelper.error(res, 400, 'Некорректный JSON в запросе.');
    }

    const statusCode = error.statusCode || 500;
    const message = error.message || 'Внутренняя ошибка сервера.';
    return this.responseHelper.error(res, statusCode, message);
  }
}

module.exports = Router;
