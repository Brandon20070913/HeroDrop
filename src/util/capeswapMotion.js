/**
 * CapeSwap: how a page moves to something (a message, a field, a part of a form) for a buyer
 * who has asked their device for less motion.
 */

/**
 * For element.scrollIntoView({ behavior }): smoothly, or at once for a buyer whose device is
 * set to reduce motion.
 *
 * @returns {'smooth'|'auto'}
 */
export const scrollBehaviorNow = () => {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  } catch (e) {
    // A browser without that question: as before
    return 'smooth';
  }
};
