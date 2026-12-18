/**
 * CapeSwap: the copyright agent on the rights-owner help page (/help/rights-owners).
 *
 * Four server settings, one per line of the block. A line shows only when its setting has a
 * value; with all four empty the whole block is hidden.
 *
 *   CAPESWAP_COPYRIGHT_AGENT_NAME      e.g. Jane Doe, CapeSwap Inc.
 *   CAPESWAP_COPYRIGHT_AGENT_ADDRESS   the postal address
 *   CAPESWAP_COPYRIGHT_AGENT_PHONE
 *   CAPESWAP_COPYRIGHT_AGENT_EMAIL
 *
 * The server reads them when it starts and sends them with the first page (server/dataLoader.js,
 * src/ducks/capeswapCopyrightAgent.duck.js), so a change needs a restart, not a new build.
 *
 * Plain CommonJS on purpose: the server reads this file too.
 */

// The lines of the block, in the order shown, and the setting behind each
const AGENT_LINES = [
  { id: 'name', setting: 'CAPESWAP_COPYRIGHT_AGENT_NAME' },
  { id: 'address', setting: 'CAPESWAP_COPYRIGHT_AGENT_ADDRESS' },
  { id: 'phone', setting: 'CAPESWAP_COPYRIGHT_AGENT_PHONE' },
  { id: 'email', setting: 'CAPESWAP_COPYRIGHT_AGENT_EMAIL' },
];

// Settings longer than this are cut: the block is a few short lines, never a page of text.
const MAX_LENGTH = 300;

const clean = value =>
  typeof value === 'string'
    ? value
        // A written "\n" in a setting is a new line (Render keeps a setting on one line)
        .replace(/\\n/g, '\n')
        .split('\n')
        .map(line => line.trim())
        .filter(line => line.length > 0)
        .join('\n')
        .slice(0, MAX_LENGTH)
    : '';

/**
 * The agent's details from the server's settings.
 *
 * @param {Object?} env the environment (tests)
 * @returns {{ name: string, address: string, phone: string, email: string }} '' for an empty setting
 */
const copyrightAgentFromEnv = (env = process.env) =>
  AGENT_LINES.reduce((all, { id, setting }) => ({ ...all, [id]: clean(env?.[setting]) }), {});

/**
 * The lines to show, in order: only those with a value. Empty when nothing is set.
 *
 * @param {Object?} agent { name, address, phone, email }
 * @returns {Array<{ id: string, value: string }>}
 */
const agentLines = agent =>
  AGENT_LINES.map(({ id }) => ({ id, value: clean(agent?.[id]) })).filter(
    line => line.value.length > 0
  );

// An address an email link can be made from; anything else shows as plain text
const isEmailAddress = value =>
  typeof value === 'string' &&
  /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]+$/.test(value);

module.exports = { AGENT_LINES, copyrightAgentFromEnv, agentLines, isEmailAddress };
