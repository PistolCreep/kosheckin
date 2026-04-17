const http = require('http');
const config = require('./config/appConfig');
const databaseManager = require('./database');
const PasswordHasher = require('./utils/PasswordHasher');
const RequestParser = require('./utils/RequestParser');
const ResponseHelper = require('./utils/ResponseHelper');
const Validator = require('./utils/Validator');
const UserRepository = require('./repositories/UserRepository');
const TableRepository = require('./repositories/TableRepository');
const ReservationRepository = require('./repositories/ReservationRepository');
const SessionStore = require('./services/SessionStore');
const AuthService = require('./services/AuthService');
const TableService = require('./services/TableService');
const ReservationService = require('./services/ReservationService');
const AuthMiddleware = require('./middleware/AuthMiddleware');
const AuthController = require('./controllers/AuthController');
const TableController = require('./controllers/TableController');
const ReservationController = require('./controllers/ReservationController');
const Router = require('./routes/Router');

class Application {
  constructor() {
    this.requestParser = new RequestParser();
    this.responseHelper = new ResponseHelper();
    this.validator = new Validator();

    this.userRepository = new UserRepository(databaseManager);
    this.tableRepository = new TableRepository(databaseManager);
    this.reservationRepository = new ReservationRepository(databaseManager);

    this.passwordHasher = new PasswordHasher();
    this.sessionStore = new SessionStore();

    this.authService = new AuthService(
      this.userRepository,
      this.passwordHasher,
      this.sessionStore,
    );
    this.tableService = new TableService(this.tableRepository, this.reservationRepository);
    this.reservationService = new ReservationService(
      this.reservationRepository,
      this.tableRepository,
      this.validator,
    );

    this.authMiddleware = new AuthMiddleware(this.authService, this.requestParser, config);

    this.controllers = {
      auth: new AuthController(this.authService, this.validator, this.responseHelper, config),
      tables: new TableController(this.tableService, this.validator, this.responseHelper),
      reservations: new ReservationController(
        this.reservationService,
        this.validator,
        this.responseHelper,
      ),
    };

    this.router = new Router({
      responseHelper: this.responseHelper,
      requestParser: this.requestParser,
      authMiddleware: this.authMiddleware,
      publicDir: config.publicDir,
    });
  }

  createServer() {
    return http.createServer((req, res) => {
      this.router.handle(req, res, this.controllers).catch((error) => {
        if (!res.writableEnded) {
          this.router.handleError(res, error);
        }
      });
    });
  }
}

module.exports = Application;
