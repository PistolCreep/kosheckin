const Application = require('./app');
const config = require('./config/appConfig');

const app = new Application();
const server = app.createServer();

server.listen(config.port, config.host, () => {
  console.log(`Server started: http://localhost:${config.port}`);
  console.log('Login: admin / Password: admin123');
});
