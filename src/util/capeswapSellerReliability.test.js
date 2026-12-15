import { tellAccountChanged } from './capeswapSellerReliability';

const stateWith = accountEmails => () => ({
  capeswapSellerReliability: { switches: { accountEmails } },
});

afterEach(() => {
  delete window.fetch;
});

describe('Seller reliability, Build 4: Settings tells the server about a change', () => {
  it('asks for the email while the build is on', () => {
    window.fetch = jest.fn(() => Promise.resolve({ ok: true, json: async () => ({ ok: true }) }));
    tellAccountChanged(stateWith(true), 'password');
    expect(window.fetch).toHaveBeenCalledTimes(1);
    const [url, options] = window.fetch.mock.calls[0];
    expect(url).toMatch(/\/api\/capeswap\/account-notice$/);
    expect(JSON.parse(options.body)).toEqual({ kind: 'password' });
  });

  it('does nothing while it is off, and never breaks the change', () => {
    window.fetch = jest.fn(() => Promise.reject(new Error('offline')));
    tellAccountChanged(stateWith(false), 'email');
    expect(window.fetch).not.toHaveBeenCalled();
    expect(() => tellAccountChanged(stateWith(true), 'email')).not.toThrow();
    expect(() => tellAccountChanged(undefined, 'email')).not.toThrow();
  });
});
