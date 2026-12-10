const { adminRule, adminUserIds, isAdminUser } = require('./admins');

const OWNER = '5f1b2c3d-0000-4000-8000-000000000001';
const OTHER = '5f1b2c3d-0000-4000-8000-000000000002';
const user = (id, email) => ({ id: { uuid: id }, attributes: { email } });

describe('CapeSwap admin page: who may open it', () => {
  it('lets in only the user IDs in ADMIN_USER_IDS', () => {
    const env = { ADMIN_USER_IDS: ` ${OWNER.toUpperCase()} , not-an-id,` };
    expect(adminUserIds(env)).toEqual([OWNER]);
    expect(adminRule(env)).toBe('ids');
    expect(isAdminUser(user(OWNER, 'owner@capeswap.com'), env)).toBe(true);
    expect(isAdminUser(user(OTHER, 'someone@example.com'), env)).toBe(false);
    expect(isAdminUser(null, env)).toBe(false);
  });

  it('stops counting emails once an ID is listed', () => {
    const env = { ADMIN_USER_IDS: OWNER, ADMIN_EMAILS: 'helper@capeswap.com' };
    expect(isAdminUser(user(OTHER, 'helper@capeswap.com'), env)).toBe(false);
  });

  it('still follows the older ADMIN_EMAILS while no ID is listed', () => {
    const env = { ADMIN_EMAILS: 'Owner@CapeSwap.com' };
    expect(adminRule(env)).toBe('emails');
    expect(isAdminUser(user(OWNER, 'owner@capeswap.com'), env)).toBe(true);
    expect(isAdminUser(user(OTHER, 'someone@example.com'), env)).toBe(false);
  });

  it('lets nobody in when neither is set', () => {
    expect(adminRule({})).toBe('none');
    expect(isAdminUser(user(OWNER, 'owner@capeswap.com'), {})).toBe(false);
    expect(isAdminUser(user(OWNER, 'owner@capeswap.com'), { ADMIN_USER_IDS: 'nonsense' })).toBe(
      false
    );
  });
});
