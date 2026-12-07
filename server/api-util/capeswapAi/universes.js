/**
 * CapeSwap AI features: which items CapeSwap takes.
 *
 * Only items from these worlds: Marvel, DC, Disney and Pixar, Harry Potter, Star Wars, and LEGO
 * sets of any theme. Claude names the world it sees ("franchise"); the code below makes the
 * decision, so a listing's own text can't talk its way in.
 */

// The worlds, as Claude is asked to name them. The ids match the Universe options in Console
// where they exist there.
const ALLOWED_FRANCHISES = ['marvel', 'dc', 'disney', 'pixar', 'harry-potter', 'star-wars', 'lego'];

// What Claude may answer: an allowed world, something else, or "can't tell".
const FRANCHISE_CHOICES = [...ALLOWED_FRANCHISES, 'other', 'unclear'];

const ALLOWED_NAMES = 'Marvel, DC, Disney and Pixar, Harry Potter, Star Wars and LEGO';

/**
 * Is this item one CapeSwap takes?
 *
 * @param {Object} item
 * @param {string} item.franchise one of FRANCHISE_CHOICES
 * @param {boolean?} item.isLego true when the item is a LEGO product (any theme)
 * @returns {'allowed'|'not-allowed'|'unclear'}
 */
const allowedStatus = ({ franchise, isLego } = {}) => {
  if (isLego === true || ALLOWED_FRANCHISES.includes(franchise)) {
    return 'allowed';
  }
  if (franchise === 'other') {
    return 'not-allowed';
  }
  return 'unclear';
};

module.exports = { ALLOWED_FRANCHISES, FRANCHISE_CHOICES, ALLOWED_NAMES, allowedStatus };
