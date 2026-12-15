/**
 * CapeSwap Photo proof codes: the rules only, shared by the server and the website. Used by
 * the listing's Photo proof and by the photo taken before shipping an order.
 *
 * - A code is 5 characters, capital letters and numbers, with no look-alikes: never 0, O, 1, I,
 *   L, 5, S, 2, Z, 8 or B, so a handwritten code can be read back one way only.
 * - What the AI reads is compared without caring about capitals, spaces or dashes.
 *   'exact': the code is there (also when other writing is around it).
 *   'near':  one character is off (a hard-to-read letter): the photo goes to a person.
 *   'none':  another code.
 *   'unreadable': no code could be read.
 */
const CODE_LETTERS = 'ACDEFGHJKMNPQRTUVWXY34679';
const CODE_LENGTH = 5;
const CODE_PATTERN = new RegExp(`^[${CODE_LETTERS}]{${CODE_LENGTH}}$`);
// Codes made before Dec 15, 2026 (6 characters), still shown on photos saved with them
const OLD_CODE_PATTERN = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;

const isShownCode = code =>
  typeof code === 'string' && (CODE_PATTERN.test(code) || OLD_CODE_PATTERN.test(code));

/**
 * What the AI read, as plain capital letters and numbers: "ac 7-k9" => "AC7K9".
 */
const cleanCodeRead = text =>
  `${text == null ? '' : text}`
    .normalize('NFKC')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

// How many single-character changes turn a into b (insert, remove or swap one character)
const editDistance = (a, b) => {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    let diagonal = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const above = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
      diagonal = above;
    }
  }
  return row[b.length];
};

/**
 * Compares what the AI read with the codes that are good right now.
 *
 * @param {string|null} read what the AI read in the photo
 * @param {Array<string>} codes the codes good right now (newest first)
 * @returns {{ match: 'exact'|'near'|'none'|'unreadable', code: string|null }} code: the
 *   code that matched, or the newest one
 */
const matchCode = (read, codes) => {
  const good = (codes || []).filter(c => typeof c === 'string' && c.length > 0);
  const newest = good[0] || null;
  const text = cleanCodeRead(read);
  if (text.length < 3) {
    return { match: 'unreadable', code: newest };
  }
  const exact = good.find(c => text.includes(c));
  if (exact) {
    return { match: 'exact', code: exact };
  }
  const near = good.find(c => editDistance(text, c) <= 1);
  if (near) {
    return { match: 'near', code: near };
  }
  return { match: 'none', code: newest };
};

module.exports = {
  CODE_LETTERS,
  CODE_LENGTH,
  CODE_PATTERN,
  OLD_CODE_PATTERN,
  isShownCode,
  cleanCodeRead,
  editDistance,
  matchCode,
};
