const entry = require('../dist/index');
const app = entry.default || entry.app || entry;

module.exports = app;
