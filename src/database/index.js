const DatabaseManager = require('./DatabaseManager');

const databaseManager = new DatabaseManager();

databaseManager.initialize();

module.exports = databaseManager;
