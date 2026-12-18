/**
 * CapeSwap faster checkout (Build 1, CHECKOUT_FAST): the shipping address part of checkout.
 *
 * - A buyer with saved addresses sees the one in use as a short card, with "Use a different
 *   address". That opens the list of their saved addresses and "A new address".
 * - A new address is typed into the same fields as before (ShippingDetails.js), with "Save this
 *   address" under them. It is saved only after the order is paid (CheckoutPageWithPayment.js).
 * - A new US address is checked with the label company when the buyer leaves the fields. If the
 *   carrier writes it differently, the buyer is asked which one to use.
 *
 * The address always travels in the form's own fields (recipientName, recipientAddressLine1...),
 * so the order gets it exactly the way it did before. A saved address fills those fields; they
 * stay in the form, off the page.
 *
 * Once an order has been started (for example after a card was declined), its address can no
 * longer change. The form then shows it with LockedAddress, below.
 *
 * The state is required. A saved US address from before that may have none: picking it shows
 * the fields filled in with it, so the buyer only picks the state.
 */
import React, { useEffect, useRef, useState } from 'react';
import classNames from 'classnames';
import { useFormState } from 'react-final-form';

import { FormattedMessage } from '../../../util/reactIntl';
import { countriesOf } from '../../../util/capeswapShipsToCore';
import { usAddressNeedsFix, usStateMissing, usZipWrong } from '../../../util/capeswapUsStates';
// Page moves happen at once for a buyer whose device is set to reduce motion
import { scrollBehaviorNow } from '../../../util/capeswapMotion';
import {
  ADDRESS_FORM_FIELDS,
  MAX_ADDRESSES,
  addressFromFormValues,
  addressLines,
  addressToFormValues,
  removeAddress,
  setDefaultAddress,
  shipsToAddress,
} from '../../../util/capeswapAddressBookCore';

import { FieldCheckbox, Heading } from '../../../components';

import ShippingDetails from './ShippingDetails';

import css from './ShippingDetails.module.css';

const NEW_ADDRESS = 'new';

// The part of an address the check looks at, as one line of text
const signatureOf = address =>
  address
    ? [address.line1, address.line2, address.city, address.state, address.postal, address.country]
        .join('|')
        .toLowerCase()
    : '';

const nextFrame = fn => {
  if (typeof window !== 'undefined' && window.requestAnimationFrame) {
    window.requestAnimationFrame(fn);
  } else {
    fn();
  }
};

/**
 * An address as a few short lines.
 */
export const AddressText = ({ address }) => (
  <span className={css.fastAddress}>
    <span className={css.fastAddressName}>{address.name}</span>
    {addressLines(address).map(line => (
      <span key={line} className={css.fastAddressLine}>
        {line}
      </span>
    ))}
    {address.phone ? <span className={css.fastAddressLine}>{address.phone}</span> : null}
  </span>
);

/**
 * The address of an order that was already started: it can only be read.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.address from capeswapAddressBookCore.js
 * @returns {JSX.Element}
 */
export const LockedAddress = ({ address }) => (
  <div className={css.fastRoot}>
    <Heading as="h3" rootClassName={css.heading}>
      <FormattedMessage id="ShippingDetails.title" />
    </Heading>
    <div className={css.fastCard}>
      <AddressText address={address} />
      <p className={css.fastNote}>
        <FormattedMessage id="HeroDrop.checkoutFast.address.locked" />
      </p>
    </div>
  </div>
);

/**
 * @component
 * @param {Object} props
 * @param {Object} props.intl
 * @param {Object} props.formApi the checkout form (React Final Form)
 * @param {string} props.locale
 * @param {string} props.fieldId the start of the fields' ids
 * @param {string?} props.shipsTo where the listing ships (null while that feature is off)
 * @param {string?} props.country the country in the form right now
 * @param {boolean?} props.disabled true while the payment is being sent
 * @param {Object} props.fast
 * @param {Array<Object>} props.fast.addressBook the buyer's saved addresses
 * @param {string?} props.fast.initialAddressId the saved address the form started with
 * @param {boolean} props.fast.reviewMode true: the review screen shows the address, so nothing
 *   is drawn here (the fields stay in the form)
 * @param {number} props.fast.addressSignal goes up each time the review screen's "Change" is
 *   pressed for the address: the list opens
 * @param {string?} props.fast.accountName the buyer's own name, for a new address
 * @param {string?} props.fast.onlyCountry the one country this listing ships to, if only one
 * @param {Function} props.fast.onChangeAddressBook (change) => Promise<{ ok }>
 * @param {Function?} props.fast.onCheckAddress (address) => Promise<{ checked, valid, suggestion }>
 * @param {Function?} props.registerPayGuard gets a function that answers true when the Pay
 *   press should wait (an unanswered "Did you mean this address?")
 * @returns {JSX.Element}
 */
const CheckoutAddress = props => {
  const {
    intl,
    formApi,
    locale,
    fieldId,
    shipsTo,
    country,
    disabled,
    fast,
    registerPayGuard,
  } = props;
  const {
    addressBook = [],
    initialAddressId = null,
    reviewMode = false,
    addressSignal = 0,
    accountName = null,
    onlyCountry = null,
    onChangeAddressBook,
    onCheckAddress,
  } = fast;

  // The saved address in use, or NEW_ADDRESS while the buyer types one
  const [choice, setChoice] = useState(initialAddressId || NEW_ADDRESS);
  const [expanded, setExpanded] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [removeAskId, setRemoveAskId] = useState(null);
  const [bookProblem, setBookProblem] = useState(false);
  // The answer of the address check: { status: 'suggest', suggestion, nudged } or
  // { status: 'unknown' }, with the address it was made for
  const [check, setCheck] = useState(null);

  const rootRef = useRef(null);
  const suggestionRef = useRef(null);
  // What the buyer typed as a new address, kept while a saved one is picked
  const typedRef = useRef(null);
  // The address the check was last asked about
  const askedRef = useRef('');
  const shownCheckRef = useRef(null);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const { values } = useFormState({ subscription: { values: true } });

  const countries = shipsTo ? countriesOf(shipsTo) : null;
  const selected = choice === NEW_ADDRESS ? null : addressBook.find(a => a.id === choice) || null;
  const typed = addressFromFormValues(values);
  // A saved US address without a state, or without a 5-digit ZIP code, can't be used as it is:
  // its fields show, filled in, to fix it
  const selectedNeedsFix = usAddressNeedsFix(selected);
  const cardAddress = !expanded && !selectedNeedsFix ? selected : null;
  const showCard = !reviewMode && !!cardAddress;
  const showChoices =
    !reviewMode && addressBook.length > 0 && (expanded || !selected || selectedNeedsFix);
  const showFields = !reviewMode && (!selected || selectedNeedsFix);
  // What the note above the fields asks for
  const fixNoteId = !selectedNeedsFix
    ? null
    : usStateMissing(selected) && usZipWrong(selected)
    ? 'HeroDrop.checkout.address.fixStateAndZip'
    : usStateMissing(selected)
    ? 'HeroDrop.checkout.address.pickState'
    : 'HeroDrop.checkout.address.fixZip';

  const signature = showFields ? signatureOf(typed) : '';
  // An answer is shown only for the address it was made for
  const shownCheck = check && showFields && check.signature === signature ? check : null;
  shownCheckRef.current = shownCheck;

  const fill = formValues =>
    formApi.batch(() => {
      ADDRESS_FORM_FIELDS.forEach(field => formApi.change(field, formValues[field]));
    });

  const choose = id => {
    if (id === choice && (id !== NEW_ADDRESS || !selected)) {
      return;
    }
    if (!selected) {
      const current = formApi.getState().values || {};
      typedRef.current = ADDRESS_FORM_FIELDS.reduce(
        (kept, field) => ({ ...kept, [field]: current[field] }),
        {}
      );
    }
    if (id === NEW_ADDRESS) {
      fill(
        typedRef.current || {
          ...addressToFormValues(null),
          recipientName: accountName || undefined,
          recipientCountry: onlyCountry || undefined,
        }
      );
    } else {
      const address = addressBook.find(a => a.id === id);
      if (!address) {
        return;
      }
      fill(addressToFormValues(address));
    }
    setChoice(id);
    setRemoveAskId(null);
  };

  // ================ The saved addresses: make default, remove ================ //

  const changeBook = (id, change) => {
    setBusyId(id);
    setBookProblem(false);
    return onChangeAddressBook(change).then(result => {
      if (mountedRef.current) {
        setBusyId(null);
        setBookProblem(!result?.ok);
      }
      return result;
    });
  };

  const makeDefault = id =>
    changeBook(id, book => ({ ok: true, book: setDefaultAddress(book, id) }));

  const remove = id =>
    changeBook(id, book => ({ ok: true, book: removeAddress(book, id) })).then(result => {
      if (!mountedRef.current) {
        return;
      }
      setRemoveAskId(null);
      if (result?.ok) {
        if (id === choice) {
          // The address in use is gone from the book. It stays in the form, as a new address.
          setChoice(NEW_ADDRESS);
        }
        // The "Yes, remove" button is gone with the address: the keyboard goes on from the
        // chosen address (or from the first field, when no saved address is left)
        focusChosen(true);
      }
    });

  // ================ The address check ================ //

  const runCheck = () => {
    if (!onCheckAddress || !showFields || !typed || typed.country !== 'US') {
      return;
    }
    if (signature === askedRef.current) {
      return;
    }
    askedRef.current = signature;
    const asked = signature;
    onCheckAddress(typed).then(answer => {
      if (!mountedRef.current || askedRef.current !== asked) {
        return;
      }
      if (answer?.checked && answer.valid && answer.suggestion) {
        setCheck({
          status: 'suggest',
          suggestion: answer.suggestion,
          nudged: false,
          signature: asked,
        });
      } else if (answer?.checked && answer.valid === false) {
        setCheck({ status: 'unknown', signature: asked });
      } else {
        setCheck(null);
      }
    });
  };

  // The check runs when the buyer leaves the address fields, not while they type
  const onFieldsBlur = event => {
    const next = event.relatedTarget;
    if (next && event.currentTarget.contains(next)) {
      return;
    }
    runCheck();
  };

  const takeSuggestion = () => {
    const s = shownCheck?.suggestion;
    if (!s) {
      return;
    }
    // The carrier's own way of writing it needs no second check
    askedRef.current = signatureOf({ ...s, country: 'US' });
    formApi.batch(() => {
      formApi.change('recipientAddressLine1', s.line1 || undefined);
      formApi.change('recipientAddressLine2', s.line2 || undefined);
      formApi.change('recipientCity', s.city || undefined);
      formApi.change('recipientState', s.state || undefined);
      formApi.change('recipientPostal', s.postal || undefined);
    });
    setCheck(null);
  };

  const keepTyped = () => setCheck(null);

  // A Pay press waits once while "Did you mean this address?" has no answer yet
  useEffect(() => {
    if (!registerPayGuard) {
      return undefined;
    }
    registerPayGuard(() => {
      const shown = shownCheckRef.current;
      if (shown?.status !== 'suggest' || shown.nudged) {
        return false;
      }
      setCheck({ ...shown, nudged: true });
      nextFrame(() => {
        const box = suggestionRef.current;
        if (box) {
          if (box.scrollIntoView) {
            box.scrollIntoView({ block: 'center', behavior: scrollBehaviorNow() });
          }
          box.focus({ preventScroll: true });
        }
      });
      return true;
    });
    return () => registerPayGuard(null);
  }, [registerPayGuard]);

  // ================ Opening the list ================ //

  const focusChosen = (orFirstField = false) =>
    nextFrame(() => {
      const root = rootRef.current;
      const target = root
        ? root.querySelector('input[type="radio"]:checked') ||
          root.querySelector('input[type="radio"]') ||
          (orFirstField ? root.querySelector('input[type="text"]') : null)
        : null;
      if (target) {
        target.focus();
      }
    });

  const openList = () => {
    setExpanded(true);
    focusChosen();
  };

  // "Change" on the review screen
  const firstSignal = useRef(addressSignal);
  useEffect(() => {
    if (addressSignal === firstSignal.current) {
      return;
    }
    firstSignal.current = addressSignal;
    setExpanded(true);
    nextFrame(() => {
      const root = rootRef.current;
      if (root && root.scrollIntoView) {
        root.scrollIntoView({ block: 'start', behavior: scrollBehaviorNow() });
      }
      focusChosen();
    });
  }, [addressSignal]); // eslint-disable-line react-hooks/exhaustive-deps

  const labelFor = address => `${address.name}, ${address.line1}`;
  const full = addressBook.length >= MAX_ADDRESSES;

  return (
    <div ref={rootRef} className={reviewMode ? css.fastOff : css.fastRoot}>
      {reviewMode ? null : (
        <Heading as="h3" rootClassName={css.heading}>
          <FormattedMessage id="ShippingDetails.title" />
        </Heading>
      )}

      {showCard ? (
        <div className={css.fastCard}>
          <AddressText address={cardAddress} />
          <button type="button" className={css.fastLink} onClick={openList} disabled={disabled}>
            <FormattedMessage id="HeroDrop.checkoutFast.address.useDifferent" />
          </button>
        </div>
      ) : null}

      {showChoices ? (
        <fieldset className={css.fastChoices} disabled={disabled}>
          <legend className={css.fastLegend}>
            <FormattedMessage id="HeroDrop.checkoutFast.address.choose" />
          </legend>
          {addressBook.map(address => {
            const usable = shipsToAddress(address, countries);
            const inputId = `${fieldId}.savedAddress.${address.id}`;
            const busy = busyId === address.id;
            return (
              <div
                key={address.id}
                className={classNames(css.fastChoice, {
                  [css.fastChoiceOn]: choice === address.id,
                })}
              >
                <div className={css.fastChoiceMain}>
                  <input
                    type="radio"
                    id={inputId}
                    name="capeswapSavedAddress"
                    className={css.fastRadio}
                    checked={choice === address.id}
                    disabled={!usable}
                    onChange={() => choose(address.id)}
                  />
                  <label htmlFor={inputId} className={css.fastChoiceLabel}>
                    <AddressText address={address} />
                    {address.isDefault ? (
                      <span className={css.fastTag}>
                        <FormattedMessage id="HeroDrop.checkoutFast.address.default" />
                      </span>
                    ) : null}
                    {usable ? null : (
                      <span className={css.fastChoiceNote}>
                        <FormattedMessage id="HeroDrop.checkoutFast.address.notShipped" />
                      </span>
                    )}
                  </label>
                </div>
                <div className={css.fastChoiceActions}>
                  {removeAskId === address.id ? (
                    <>
                      <span className={css.fastAsk}>
                        <FormattedMessage id="HeroDrop.checkoutFast.address.removeAsk" />
                      </span>
                      <button
                        type="button"
                        className={css.fastLink}
                        onClick={() => remove(address.id)}
                        disabled={busy}
                      >
                        <FormattedMessage id="HeroDrop.checkoutFast.address.removeYes" />
                      </button>
                      <button
                        type="button"
                        className={css.fastLink}
                        onClick={() => setRemoveAskId(null)}
                        disabled={busy}
                      >
                        <FormattedMessage id="HeroDrop.checkoutFast.address.removeNo" />
                      </button>
                    </>
                  ) : (
                    <>
                      {address.isDefault ? null : (
                        <button
                          type="button"
                          className={css.fastLink}
                          onClick={() => makeDefault(address.id)}
                          disabled={busy}
                          aria-label={intl.formatMessage(
                            { id: 'HeroDrop.checkoutFast.address.makeDefaultLabel' },
                            { address: labelFor(address) }
                          )}
                        >
                          <FormattedMessage id="HeroDrop.checkoutFast.address.makeDefault" />
                        </button>
                      )}
                      <button
                        type="button"
                        className={css.fastLink}
                        onClick={() => setRemoveAskId(address.id)}
                        disabled={busy}
                        aria-label={intl.formatMessage(
                          { id: 'HeroDrop.checkoutFast.address.removeLabel' },
                          { address: labelFor(address) }
                        )}
                      >
                        <FormattedMessage id="HeroDrop.checkoutFast.address.remove" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
          <div className={classNames(css.fastChoice, { [css.fastChoiceOn]: !selected })}>
            <div className={css.fastChoiceMain}>
              <input
                type="radio"
                id={`${fieldId}.savedAddress.new`}
                name="capeswapSavedAddress"
                className={css.fastRadio}
                checked={!selected}
                onChange={() => choose(NEW_ADDRESS)}
              />
              <label htmlFor={`${fieldId}.savedAddress.new`} className={css.fastChoiceLabel}>
                <span className={css.fastAddressName}>
                  <FormattedMessage id="HeroDrop.checkoutFast.address.new" />
                </span>
              </label>
            </div>
          </div>
          {bookProblem ? (
            <p className={css.fastProblem} role="alert">
              <FormattedMessage id="HeroDrop.checkoutFast.address.bookProblem" />
            </p>
          ) : null}
        </fieldset>
      ) : null}

      {showFields && fixNoteId ? (
        <p className={css.fastNote} role="status">
          <FormattedMessage id={fixNoteId} />
        </p>
      ) : null}

      <div onBlur={onFieldsBlur}>
        <ShippingDetails
          rootClassName={showFields ? css.fastFields : css.fastOff}
          intl={intl}
          formApi={formApi}
          locale={locale}
          fieldId={fieldId}
          shipsTo={shipsTo}
          country={country}
          hidden={!showFields}
          hideHeading
          fast
        />
      </div>

      {showFields && shownCheck?.status === 'suggest' ? (
        <div
          ref={suggestionRef}
          className={css.fastSuggest}
          role="group"
          aria-labelledby={`${fieldId}.suggestTitle`}
          tabIndex={-1}
        >
          <p id={`${fieldId}.suggestTitle`} className={css.fastSuggestTitle}>
            <FormattedMessage id="HeroDrop.checkoutFast.address.suggestTitle" />
          </p>
          <p className={css.fastSuggestText}>
            {addressLines({ ...shownCheck.suggestion, country: 'US' }).map(line => (
              <span key={line} className={css.fastAddressLine}>
                {line}
              </span>
            ))}
          </p>
          {shownCheck.nudged ? (
            <p className={css.fastProblem} role="alert">
              <FormattedMessage id="HeroDrop.checkoutFast.address.suggestPick" />
            </p>
          ) : null}
          <div className={css.fastSuggestButtons}>
            <button type="button" className={css.fastButton} onClick={takeSuggestion}>
              <FormattedMessage id="HeroDrop.checkoutFast.address.suggestUse" />
            </button>
            <button type="button" className={css.fastButtonQuiet} onClick={keepTyped}>
              <FormattedMessage id="HeroDrop.checkoutFast.address.suggestKeep" />
            </button>
          </div>
        </div>
      ) : null}
      {showFields && shownCheck?.status === 'unknown' ? (
        <p className={css.fastUnknown} role="status">
          <FormattedMessage id="HeroDrop.checkoutFast.address.unknown" />
        </p>
      ) : null}

      {/* (A saved address that only needed its state is in the book already) */}
      {showFields && !selected ? (
        full ? (
          <p className={css.fastNote}>
            <FormattedMessage
              id="HeroDrop.checkoutFast.address.full"
              values={{ max: MAX_ADDRESSES }}
            />
          </p>
        ) : (
          <div className={css.fastSave}>
            <FieldCheckbox
              id={`${fieldId}.saveAddress`}
              name="capeswapSaveAddress"
              value="save"
              label={intl.formatMessage({ id: 'HeroDrop.checkoutFast.address.save' })}
              useSuccessColor
            />
            <p className={css.fastNote}>
              <FormattedMessage id="HeroDrop.checkoutFast.address.saveNote" />
            </p>
          </div>
        )
      ) : null}
    </div>
  );
};

export default CheckoutAddress;
