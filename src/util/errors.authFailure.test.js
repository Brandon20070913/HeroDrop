import { authFailureKind } from './errors';

// User friction #34: a dropped connection or too many tries isn't a wrong password
describe('authFailureKind', () => {
  it('calls a wrong email or password a rejection', () => {
    expect(authFailureKind({ status: 401 })).toBe('rejected');
    expect(authFailureKind({ status: 400 })).toBe('rejected');
  });

  it("knows Sharetribe's rate limit", () => {
    expect(authFailureKind({ status: 429 })).toBe('tooManyTries');
  });

  it('knows when Sharetribe could not be reached or had a problem', () => {
    expect(authFailureKind({ name: 'TypeError', message: 'Failed to fetch' })).toBe('notReached');
    expect(authFailureKind({ status: 0 })).toBe('notReached');
    expect(authFailureKind({ status: 503 })).toBe('notReached');
    expect(authFailureKind(undefined)).toBe('notReached');
  });
});
