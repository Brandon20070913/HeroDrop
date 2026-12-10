/**
 * CapeSwap admin page (/admin): who may open it. Checked on the server for every request.
 *
 * The rule: the signed-in person's user ID must be in the server's ADMIN_USER_IDS setting
 * (comma separated). A user ID never changes and can't be typed in by anyone else:
 *
 *   ADMIN_USER_IDS=5f1b2c3d-0000-4000-8000-000000000001,5f1b2c3d-0000-4000-8000-000000000002
 *
 * Before ADMIN_USER_IDS existed the page used ADMIN_EMAILS. While ADMIN_USER_IDS is empty that
 * older setting still works, so nothing breaks; once ADMIN_USER_IDS has an ID in it, only the
 * IDs count:
 *
 *   ADMIN_EMAILS=brandon@capeswap.com,someone@capeswap.com
 *
 * Neither set: nobody can open the page.
 */
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const adminEmails = (env = process.env) =>
  `${env.ADMIN_EMAILS || ''}`
    .split(',')
    .map(e => e.trim().toLowerCase())
    .filter(e => e.includes('@'));

const isAdminEmail = (email, env = process.env) =>
  typeof email === 'string' && adminEmails(env).includes(email.trim().toLowerCase());

const adminUserIds = (env = process.env) =>
  `${env.ADMIN_USER_IDS || ''}`
    .split(',')
    .map(id => id.trim().toLowerCase())
    .filter(id => UUID_PATTERN.test(id));

const idOf = user => {
  const id = user?.id?.uuid || user?.id;
  return typeof id === 'string' ? id.toLowerCase() : null;
};

/**
 * Which setting decides right now: 'ids', 'emails' or 'none'.
 */
const adminRule = (env = process.env) =>
  adminUserIds(env).length > 0 ? 'ids' : adminEmails(env).length > 0 ? 'emails' : 'none';

/**
 * @param {Object} user the signed-in user (the SDK's current user resource)
 * @param {Object?} env the environment (tests)
 * @returns {boolean}
 */
const isAdminUser = (user, env = process.env) => {
  const rule = adminRule(env);
  if (rule === 'ids') {
    const id = idOf(user);
    return !!id && adminUserIds(env).includes(id);
  }
  return rule === 'emails' && isAdminEmail(user?.attributes?.email, env);
};

module.exports = { adminEmails, adminRule, adminUserIds, isAdminEmail, isAdminUser };
