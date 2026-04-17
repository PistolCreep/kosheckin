class ResponseHelper {
  json(res, statusCode, payload, extraHeaders = {}) {
    const body = JSON.stringify(payload);
    res.writeHead(statusCode, {
      'Content-Type': 'application/json; charset=UTF-8',
      'Content-Length': Buffer.byteLength(body),
      ...extraHeaders,
    });
    res.end(body);
  }

  html(res, html, statusCode = 200, extraHeaders = {}) {
    res.writeHead(statusCode, {
      'Content-Type': 'text/html; charset=UTF-8',
      'Content-Length': Buffer.byteLength(html),
      ...extraHeaders,
    });
    res.end(html);
  }

  text(res, text, statusCode = 200, extraHeaders = {}) {
    res.writeHead(statusCode, {
      'Content-Type': 'text/plain; charset=UTF-8',
      'Content-Length': Buffer.byteLength(text),
      ...extraHeaders,
    });
    res.end(text);
  }

  noContent(res, extraHeaders = {}) {
    res.writeHead(204, extraHeaders);
    res.end();
  }

  redirect(res, location) {
    res.writeHead(302, { Location: location });
    res.end();
  }

  error(res, statusCode, message) {
    this.json(res, statusCode, { success: false, message });
  }

  setCookie(name, value, options = {}) {
    const parts = [`${name}=${encodeURIComponent(value)}`];
    if (options.httpOnly !== false) parts.push('HttpOnly');
    parts.push(`Path=${options.path || '/'}`);
    if (options.maxAge !== undefined) parts.push(`Max-Age=${options.maxAge}`);
    if (options.sameSite) parts.push(`SameSite=${options.sameSite}`);
    return parts.join('; ');
  }
}

module.exports = ResponseHelper;
