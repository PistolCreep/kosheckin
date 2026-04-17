const { URL } = require('url');

class RequestParser {
  parseUrl(req) {
    return new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  }

  async parseJsonBody(req) {
    const chunks = [];
    for await (const chunk of req) {
      chunks.push(chunk);
    }

    if (!chunks.length) {
      return {};
    }

    const raw = Buffer.concat(chunks).toString('utf8');
    return JSON.parse(raw);
  }

  parseCookies(req) {
    const header = req.headers.cookie || '';
    return header
      .split(';')
      .map((part) => part.trim())
      .filter(Boolean)
      .reduce((acc, item) => {
        const index = item.indexOf('=');
        if (index === -1) return acc;
        const key = item.slice(0, index).trim();
        const value = item.slice(index + 1).trim();
        acc[key] = decodeURIComponent(value);
        return acc;
      }, {});
  }
}

module.exports = RequestParser;
