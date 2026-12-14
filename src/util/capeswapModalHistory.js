/**
 * User friction #13: popups that open through the page address (the phone menu, the phone
 * search, the item page's buy popup) add a step to the browser's history when they open. When
 * they close, they now take that step back instead of adding another one. Before, closing a
 * popup and then pressing Back opened it again.
 */

const MARK = 'capeswapOpenedPopup';

/**
 * Opens a popup by adding a step to the history, marked as this popup's own.
 *
 * @param {Object} history
 * @param {Object} location the page as it is now
 * @param {string} url the same page with the popup's address part
 * @param {string} popup the popup's address part, e.g. "mobilemenu"
 */
export const openPopupStep = (history, location, url, popup) => {
  history.push(url, { ...(location?.state || {}), [MARK]: popup });
};

/**
 * Closes a popup: back one step when the popup added it, otherwise the address loses the
 * popup's part without a new step (a visitor who came to the page with the popup open).
 *
 * @param {Object} history
 * @param {Object} location the page as it is now
 * @param {string} url the same page without the popup's address part
 * @param {string} popup the popup's address part
 */
export const closePopupStep = (history, location, url, popup) => {
  const { [MARK]: openedBy, ...state } = location?.state || {};
  if (openedBy === popup) {
    history.goBack();
  } else {
    history.replace(url, Object.keys(state).length > 0 ? state : location?.state);
  }
};
