/**
 * CapeSwap: the server's error log prints one short line per error and never a secret.
 *
 * Security fix (December 18, 2026): log.error used to print the whole error object. For an
 * error from the Sharetribe SDK (Axios) that is the full request, with the signed-in user's
 * "Authorization: Bearer ..." token and cookies.
 */
const http = require('http');
const express = require('express');
const log = require('./log');

const USER_TOKEN = 'eyJhbGciOiJIUzI1NiJ9.userTokenThatMustNeverBeLogged1234567890.sig_abcdef123456';
const COOKIE_VALUE = 'st-abc-token=%7B%22access_token%22%3A%22secretCookieToken987%22%7D';

// An error shaped like the one a 429 from Sharetribe gives (AxiosError, wrapped by the SDK)
const axiosLike429 = () => {
  const e = new Error('Request failed with status code 429');
  e.name = 'AxiosError';
  e.code = 'ERR_BAD_REQUEST';
  e.config = {
    method: 'get',
    baseURL: 'https://flex-api.sharetribe.com',
    url: '/v1/api/current_user/show?include=profileImage&access_token=queryTokenSecret55',
    headers: {
      Accept: 'application/transit+json',
      Authorization: `Bearer ${USER_TOKEN}`,
      Cookie: COOKIE_VALUE,
    },
    data: '{"password":"bodySecretPassword77"}',
  };
  e.request = {
    method: 'GET',
    path: '/v1/api/current_user/show?include=profileImage',
    _header: `GET /v1/api/current_user/show HTTP/1.1\r\nAuthorization: Bearer ${USER_TOKEN}\r\nCookie: ${COOKIE_VALUE}\r\n\r\n`,
  };
  e.response = {
    status: 429,
    statusText: 'Too Many Requests',
    headers: { 'set-cookie': ['responseCookieSecret42'] },
    config: e.config,
    request: e.request,
    data: {
      errors: [
        {
          id: 'x',
          status: 429,
          code: 'too-many-requests',
          title: 'Too many requests',
          details: 'buyer@example.com asked too often',
        },
      ],
    },
  };
  e.status = 429;
  e.statusText = 'Too Many Requests';
  e.data = e.response.data;
  return e;
};

const SECRETS = [
  USER_TOKEN,
  'userTokenThatMustNeverBeLogged',
  'secretCookieToken987',
  'queryTokenSecret55',
  'bodySecretPassword77',
  'responseCookieSecret42',
  'buyer@example.com',
];

let printed;
beforeEach(() => {
  printed = [];
  jest.spyOn(console, 'error').mockImplementation((...args) => {
    printed.push(args.map(a => (typeof a === 'string' ? a : require('util').inspect(a))).join(' '));
  });
});
afterEach(() => {
  console.error.mockRestore();
});

describe('log.error', () => {
  it('prints one short line for an Axios error, and never the token, cookie, query or body', () => {
    log.error(axiosLike429(), 'local-api-request-failed', axiosLike429().data, {
      route: '/api/initiate-privileged?email=buyer@example.com',
    });
    expect(printed).toHaveLength(1);
    const line = printed[0];
    expect(line.split('\n')).toHaveLength(1);
    SECRETS.forEach(secret => expect(line).not.toContain(secret));
    expect(line).not.toMatch(/Bearer [A-Za-z0-9]/);
    expect(line).not.toMatch(/access_token/);

    // What it does print
    expect(line).toMatch(/^\[server-error\] time=\d{4}-\d\d-\d\dT/);
    expect(line).toContain('code=local-api-request-failed');
    expect(line).toContain('name=AxiosError');
    expect(line).toContain('status=429');
    expect(line).toContain('statusText="Too Many Requests"');
    expect(line).toContain('message="Request failed with status code 429"');
    expect(line).toContain('request="GET /v1/api/current_user/show"');
    expect(line).toContain('route=/api/initiate-privileged ');
    expect(line).toContain('"code":"too-many-requests"');
    expect(line).toContain('"title":"Too many requests"');
    expect(line).toMatch(/stack="at /);
  });

  it('also prints nothing secret when only the request is there (no config)', () => {
    const e = axiosLike429();
    delete e.config;
    delete e.response;
    log.error(e, 'local-api-request-failed');
    expect(printed[0]).toContain('request="GET /v1/api/current_user/show"');
    SECRETS.forEach(secret => expect(printed[0]).not.toContain(secret));
  });

  it('replaces values with secret-looking names in the data, and keeps the rest', () => {
    log.error(new Error('boom'), 'some-code', {
      pathname: '/l/spider-man/2b0a1e43-6c3d-4f0f-9f1e-2f9b6a0c1d2e',
      authorization: `Bearer ${USER_TOKEN}`,
      headers: { cookie: COOKIE_VALUE, 'x-api-key': 'sk_live_51abcdefghijklmnop' },
      accessToken: 'tokenValue123',
      password: 'pw-value',
      clientSecret: 'secret-value',
      ANTHROPIC_API_KEY: 'sk-ant-api03-abcdefghijklmnopqrstuvwxyz',
      email: 'fan@example.com',
      note: 'contact fan@example.com, card 4242 4242 4242 4242',
    });
    const line = printed[0];
    [
      USER_TOKEN,
      'secretCookieToken987',
      'sk_live_51abcdefghijklmnop',
      'tokenValue123',
      'pw-value',
      'secret-value',
      'sk-ant-api03',
      'fan@example.com',
      '4242 4242 4242 4242',
    ].forEach(secret => expect(line).not.toContain(secret));
    expect(line).toContain('"authorization":"[redacted]"');
    expect(line).toContain('"password":"[redacted]"');
    // A listing address with its id stays readable
    expect(line).toContain('/l/spider-man/2b0a1e43-6c3d-4f0f-9f1e-2f9b6a0c1d2e');
  });

  it('cleans secrets out of the message too', () => {
    log.error(new Error(`failed for fan@example.com with Bearer ${USER_TOKEN}`), 'x');
    expect(printed[0]).not.toContain('fan@example.com');
    expect(printed[0]).not.toContain(USER_TOKEN);
    expect(printed[0]).toContain('[email]');
  });

  it('copes with plain objects, strings and nothing', () => {
    log.error(
      { message: 'plain', status: 404, apiErrors: [{ status: 404, code: 'not-found' }] },
      'a'
    );
    log.error('just text', 'b');
    log.error(undefined, 'c');
    expect(printed).toHaveLength(3);
    expect(printed[0]).toContain('status=404');
    expect(printed[0]).toContain('"code":"not-found"');
    expect(printed[1]).toContain('message="just text"');
    expect(printed[2]).toContain('code=c');
  });

  it('survives data that points at itself', () => {
    const data = { a: 1 };
    data.self = data;
    expect(() => log.error(new Error('loop'), 'loop', data)).not.toThrow();
    expect(printed[0]).toContain('[circular]');
  });
});

describe("the server's last error handler", () => {
  const request = (app, path) =>
    new Promise((resolve, reject) => {
      const server = app.listen(0, () => {
        http
          .get({ port: server.address().port, path }, res => {
            let body = '';
            res.on('data', c => (body += c));
            res.on('end', () => {
              server.close();
              resolve({ status: res.statusCode, body });
            });
          })
          .on('error', e => {
            server.close();
            reject(e);
          });
      });
    });

  it('prints one line with the route and status, and sends the 500 page', async () => {
    const app = express();
    app.get('/boom', () => {
      throw axiosLike429();
    });
    app.get('/broken', () => {
      throw new Error('broken');
    });
    log.setupExpressErrorHandler(app, { errorPage500: '<h1>500 page</h1>' });

    const tooMany = await request(app, '/boom?token=queryTokenSecret55');
    expect(tooMany.status).toBe(429);
    const broken = await request(app, '/broken');
    expect(broken.status).toBe(500);
    expect(broken.body).toBe('<h1>500 page</h1>');

    expect(printed).toHaveLength(2);
    expect(printed[0]).toContain('route=/boom ');
    expect(printed[0]).toContain('status=429');
    SECRETS.forEach(secret => expect(printed[0]).not.toContain(secret));
    expect(printed[1]).toContain('route=/broken ');
    expect(printed[1]).toContain('status=500');
  });
});
