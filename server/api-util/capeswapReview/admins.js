/**
 * CapeSwap review: who may open /admin/review. Only people whose email is in the server's
 * ADMIN_EMAILS setting (comma separated), checked on the server for every request:
 *
 *   ADMIN_EMAILS=brandon@capeswap.com,someone@capeswap.com
 *
 * Not set: nobody can open it.
 */
const adminEmails = (env = process.env) =>
  `${env.ADMIN_EMAILS || ''}`
    .split(',')
    .map(e => e.trim().toLowerCase())
    .filter(e => e.includes('@'));

const isAdminEmail = (email, env = process.env) =>
  typeof email === 'string' && adminEmails(env).includes(email.trim().toLowerCase());

module.exports = { adminEmails, isAdminEmail };
