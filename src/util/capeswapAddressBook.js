/**
 * CapeSwap faster checkout (Build 1): saving the buyer's address book, and the address check.
 *
 * The book is saved the same way the heart list and the cart are (src/ducks/heroDropSavedList.js):
 * read the newest list from the account, apply the change, and write only this list's own name
 * back, with the buyer's own session. The rules are in capeswapAddressBookCore.js.
 */
import { denormalisedResponseEntities } from './data';
import * as log from './log';
import { firstsFetch } from './capeswapFirsts';
import { ADDRESS_BOOK_KEY, addressBookOf } from './capeswapAddressBookCore';

import { setCurrentUser } from '../ducks/user.duck';

// The signed-in user as the store holds it, with the address book (and nothing else) replaced
const withBook = (user, book) => ({
  ...user,
  attributes: {
    ...user.attributes,
    profile: {
      ...user.attributes?.profile,
      privateData: { ...user.attributes?.profile?.privateData, [ADDRESS_BOOK_KEY]: book },
    },
  },
});

/**
 * Change the signed-in buyer's address book.
 *
 * @param {Function} change book => { ok: true, book, ... } | { ok: false, reason }, one of the
 *   functions of capeswapAddressBookCore.js (addAddress, ...) with its other values filled in
 * @returns {Function} a thunk. Its promise never fails: it answers what "change" answered, or
 *   { ok: false, reason: 'save' } when the account could not be read or written.
 */
export const changeAddressBook = change => (dispatch, getState, sdk) =>
  sdk.currentUser
    .show()
    .then(response => {
      const [freshUser] = denormalisedResponseEntities(response);
      const book = addressBookOf(freshUser?.attributes?.profile?.privateData);
      const result = change(book);
      if (!result?.ok || result.book === book) {
        return result || { ok: false, reason: 'save' };
      }
      return sdk.currentUser
        .updateProfile({ privateData: { [ADDRESS_BOOK_KEY]: result.book } }, { expand: true })
        .then(() => {
          const storeUser = getState().user.currentUser;
          if (storeUser?.id) {
            dispatch(setCurrentUser(withBook(storeUser, result.book)));
          }
          return result;
        });
    })
    .catch(e => {
      // Only the error is logged, never an address
      log.error(e, 'capeswap-address-book-save-failed');
      return { ok: false, reason: 'save' };
    });

/**
 * Ask the server to check a US address (it asks the label company, when its test key is set).
 *
 * @param {Object} address from capeswapAddressBookCore.js
 * @returns {Promise<{ checked: boolean, valid: boolean?, suggestion: Object? }>} suggestion:
 *   { line1, line2, city, state, postal } when the carrier writes the address differently.
 *   { checked: false } when there was no check (no key, another country, no answer).
 */
export const checkShippingAddress = address => {
  if (!address || address.country !== 'US') {
    return Promise.resolve({ checked: false });
  }
  return firstsFetch('/api/capeswap/checkout/address-check', {
    street1: address.line1,
    street2: address.line2,
    city: address.city,
    state: address.state,
    zip: address.postal,
  }).then(answer => {
    if (!answer?.ok || answer.checked !== true) {
      return { checked: false };
    }
    const s = answer.suggestion;
    return {
      checked: true,
      valid: answer.valid === true,
      suggestion:
        answer.valid === true && s && typeof s === 'object'
          ? {
              line1: `${s.street1 || ''}`,
              line2: `${s.street2 || ''}`,
              city: `${s.city || ''}`,
              state: `${s.state || ''}`,
              postal: `${s.zip || ''}`,
            }
          : null,
    };
  });
};
