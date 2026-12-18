import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Form as FinalForm } from 'react-final-form';

import { useConfiguration } from '../../context/configurationContext';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { ensureCurrentUser } from '../../util/data';
import { showCreateListingLinkForUser, showPaymentDetailsForUser } from '../../util/userHelpers';
import { useMounted } from '../../util/capeswapSafety';
import { useBuying } from '../../util/capeswapBuying';
import { US_REGIONS } from '../../util/capeswapShipsFrom';
import { changeAddressBook, checkShippingAddress } from '../../util/capeswapAddressBook';
import {
  MAX_ADDRESSES,
  addAddress,
  addressBookOf,
  addressLines,
  cleanAddress,
  removeAddress,
  setDefaultAddress,
} from '../../util/capeswapAddressBookCore';

import { isScrollingDisabled } from '../../ducks/ui.duck';

import {
  FieldSelect,
  FieldTextInput,
  Form,
  H3,
  LayoutSideNavigation,
  Page,
  PrimaryButton,
  UserNav,
} from '../../components';
import { PillButton } from '../../components/CapeSwapOneTap/CapeSwapOneTap';

import TopbarContainer from '../../containers/TopbarContainer/TopbarContainer';
import FooterContainer from '../../containers/FooterContainer/FooterContainer';
import NotFoundPage from '../NotFoundPage/NotFoundPage';

import css from './CapeSwapAddressesPage.module.css';

// The switch the address book came with: faster checkout (CHECKOUT_FAST)
const FLAG_ID = 'checkoutFast';
// Every address added here is in the United States: CapeSwap ships within the US
const COUNTRY = 'US';
const ZIP_PATTERN = /^\d{5}(-\d{4})?$/;
const NO_BOOK = [];

const trimmed = value => (typeof value === 'string' ? value.trim() : '');

// An address in a few words, for the spoken label of its buttons
const shortOf = address => [address.name, address.line1].filter(Boolean).join(', ');

/**
 * The form's values as an address of the book, or null while a needed part is missing.
 */
const addressOfValues = values =>
  cleanAddress({
    name: values?.name,
    phone: values?.phone,
    line1: values?.line1,
    line2: values?.line2,
    city: values?.city,
    state: values?.state,
    postal: values?.zip,
    country: COUNTRY,
  });

/**
 * An address as a few short lines: the name, the street, the city with state and ZIP code, and
 * the phone number when there is one.
 */
const AddressText = ({ address }) => (
  <span className={css.address} translate="no">
    <span className={css.addressName}>{address.name}</span>
    {addressLines(address).map(line => (
      <span key={line} className={css.addressLine}>
        {line}
      </span>
    ))}
    {address.phone ? <span className={css.addressLine}>{address.phone}</span> : null}
  </span>
);

/**
 * One saved address, with "Make default" and "Remove". "Remove" asks once before it removes.
 */
const AddressRow = ({ address, busy, asking, onAsk, onKeep, onRemove, onMakeDefault }) => {
  const intl = useIntl();
  const short = shortOf(address);
  const askRef = useRef(null);
  const removeRef = useRef(null);
  const wasAsking = useRef(false);
  // The keyboard follows the question: to "Yes, remove" when it opens, back to "Remove" on
  // "Keep it"
  useEffect(() => {
    if (asking && !wasAsking.current) {
      askRef.current?.querySelector('button')?.focus();
    } else if (!asking && wasAsking.current) {
      removeRef.current?.querySelector('[data-remove]')?.focus();
    }
    wasAsking.current = asking;
  }, [asking]);

  return (
    <li className={css.row} data-testid="address-row">
      <div className={css.rowText}>
        <AddressText address={address} />
        {address.isDefault ? (
          <span className={css.defaultPill}>
            <FormattedMessage id="HeroDrop.addresses.default" />
          </span>
        ) : null}
      </div>
      {asking ? (
        <div className={css.rowActions} role="group" aria-labelledby={`ask-${address.id}`}>
          <p id={`ask-${address.id}`} className={css.ask}>
            <FormattedMessage id="HeroDrop.addresses.removeAsk" />
          </p>
          <span ref={askRef} className={css.rowButtons}>
            <PillButton
              variant="secondary"
              className={css.rowButton}
              disabled={busy}
              onClick={() => onRemove(address)}
            >
              <FormattedMessage id="HeroDrop.addresses.removeYes" />
            </PillButton>
            <PillButton
              variant="secondary"
              className={css.rowButton}
              disabled={busy}
              onClick={onKeep}
            >
              <FormattedMessage id="HeroDrop.addresses.removeNo" />
            </PillButton>
          </span>
        </div>
      ) : (
        <div className={css.rowActions}>
          <span ref={removeRef} className={css.rowButtons}>
            {address.isDefault ? null : (
              <PillButton
                variant="secondary"
                className={css.rowButton}
                disabled={busy}
                onClick={() => onMakeDefault(address)}
                aria-label={intl.formatMessage(
                  { id: 'HeroDrop.addresses.makeDefaultLabel' },
                  { address: short }
                )}
              >
                <FormattedMessage id="HeroDrop.addresses.makeDefault" />
              </PillButton>
            )}
            <PillButton
              variant="secondary"
              className={css.rowButton}
              disabled={busy}
              data-remove
              onClick={() => onAsk(address)}
              aria-label={intl.formatMessage(
                { id: 'HeroDrop.addresses.removeLabel' },
                { address: short }
              )}
            >
              <FormattedMessage id="HeroDrop.addresses.remove" />
            </PillButton>
          </span>
        </div>
      )}
    </li>
  );
};

/**
 * "Add an address": the same parts as the address at checkout, for a United States address.
 *
 * Before it is saved, a new address is checked the way checkout checks one (with the label
 * company, when that is set up). If the carrier writes it differently the member picks which
 * one to save; if the carrier does not know it, the member can fix it or save it anyway.
 */
const AddAddressForm = ({ initialValues, onSave }) => {
  const intl = useIntl();
  // { status: 'suggest', suggestion, address } or { status: 'unknown', address }
  const [check, setCheck] = useState(null);
  const checkRef = useRef(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    if (check) {
      checkRef.current?.focus();
    }
  }, [check]);

  const text = id => intl.formatMessage({ id: `HeroDrop.addresses.${id}` });
  const required = id => value => (trimmed(value) ? undefined : text(id));
  const zipCheck = value => (ZIP_PATTERN.test(trimmed(value)) ? undefined : text('zipRequired'));

  const save = (address, form) =>
    onSave(address).then(saved => {
      if (alive.current && saved) {
        setCheck(null);
        // An empty form for the next address
        form.restart();
      }
    });

  const onSubmit = (values, form) => {
    const address = addressOfValues(values);
    if (!address) {
      return undefined;
    }
    setCheck(null);
    return checkShippingAddress(address)
      .catch(() => ({ checked: false }))
      .then(answer => {
        if (!alive.current) {
          return undefined;
        }
        if (answer?.checked && answer.valid && answer.suggestion) {
          setCheck({ status: 'suggest', suggestion: answer.suggestion, address });
          return undefined;
        }
        if (answer?.checked && answer.valid === false) {
          setCheck({ status: 'unknown', address });
          return undefined;
        }
        return save(address, form);
      });
  };

  return (
    <FinalForm
      onSubmit={onSubmit}
      initialValues={initialValues}
      render={({ handleSubmit, submitting, form }) => {
        const busy = submitting;
        const saveChecked = address => save(address, form);
        // The carrier's way of writing it, with the name and phone as typed
        const suggested =
          check?.status === 'suggest' ? { ...check.address, ...check.suggestion } : null;
        return (
          <Form className={css.form} onSubmit={handleSubmit} noValidate>
            <FieldTextInput
              className={css.field}
              type="text"
              id="capeswapAddress.name"
              name="name"
              autoComplete="shipping name"
              autoCapitalize="words"
              spellCheck={false}
              label={text('nameLabel')}
              validate={required('nameRequired')}
            />
            <FieldTextInput
              className={css.field}
              type="text"
              id="capeswapAddress.line1"
              name="line1"
              autoComplete="shipping address-line1"
              autoCapitalize="words"
              spellCheck={false}
              label={text('line1Label')}
              validate={required('line1Required')}
            />
            <FieldTextInput
              className={css.field}
              type="text"
              id="capeswapAddress.line2"
              name="line2"
              autoComplete="shipping address-line2"
              spellCheck={false}
              label={text('line2Label')}
            />
            <FieldTextInput
              className={css.field}
              type="text"
              id="capeswapAddress.city"
              name="city"
              autoComplete="shipping address-level2"
              autoCapitalize="words"
              spellCheck={false}
              label={text('cityLabel')}
              validate={required('cityRequired')}
            />
            <div className={css.twoFields}>
              <FieldSelect
                className={css.field}
                id="capeswapAddress.state"
                name="state"
                autoComplete="shipping address-level1"
                label={text('stateLabel')}
                validate={required('stateRequired')}
              >
                <option value="" disabled>
                  {text('statePlaceholder')}
                </option>
                {US_REGIONS.map(r => (
                  <option key={r.code} value={r.code}>
                    {r.name}
                  </option>
                ))}
              </FieldSelect>
              <FieldTextInput
                className={css.field}
                type="text"
                id="capeswapAddress.zip"
                name="zip"
                inputMode="numeric"
                autoComplete="shipping postal-code"
                spellCheck={false}
                label={text('zipLabel')}
                validate={zipCheck}
              />
            </div>
            <p className={css.country}>
              <span className={css.countryLabel}>{text('countryLabel')}</span>{' '}
              <span>{text('countryValue')}</span>
            </p>
            <FieldTextInput
              className={css.field}
              type="tel"
              inputMode="tel"
              id="capeswapAddress.phone"
              name="phone"
              autoComplete="shipping tel"
              label={text('phoneLabel')}
            />

            {/* The answer of the address check. The keyboard goes to it when it shows. */}
            <div
              ref={checkRef}
              tabIndex={-1}
              className={css.check}
              role="group"
              aria-labelledby="capeswapAddressCheckTitle"
              hidden={!check}
              data-testid="address-check"
            >
              {check?.status === 'suggest' ? (
                <>
                  <p id="capeswapAddressCheckTitle" className={css.checkTitle}>
                    <FormattedMessage id="HeroDrop.addresses.suggestTitle" />
                  </p>
                  <AddressText address={suggested} />
                  <span className={css.checkButtons}>
                    <PillButton disabled={busy} onClick={() => saveChecked(suggested)}>
                      <FormattedMessage id="HeroDrop.addresses.suggestUse" />
                    </PillButton>
                    <PillButton
                      variant="secondary"
                      disabled={busy}
                      onClick={() => saveChecked(check.address)}
                    >
                      <FormattedMessage id="HeroDrop.addresses.suggestKeep" />
                    </PillButton>
                  </span>
                </>
              ) : null}
              {check?.status === 'unknown' ? (
                <>
                  <p id="capeswapAddressCheckTitle" className={css.checkTitle}>
                    <FormattedMessage id="HeroDrop.addresses.unknownTitle" />
                  </p>
                  <p className={css.checkText}>
                    <FormattedMessage id="HeroDrop.addresses.unknownText" />
                  </p>
                  <span className={css.checkButtons}>
                    <PillButton
                      variant="secondary"
                      disabled={busy}
                      onClick={() => saveChecked(check.address)}
                    >
                      <FormattedMessage id="HeroDrop.addresses.saveAnyway" />
                    </PillButton>
                  </span>
                </>
              ) : null}
            </div>

            <PrimaryButton
              className={css.submit}
              type="submit"
              inProgress={submitting}
              disabled={submitting}
            >
              <FormattedMessage id="HeroDrop.addresses.submit" />
            </PrimaryButton>
          </Form>
        );
      }}
    />
  );
};

/**
 * Pre-launch fix 4: Account settings > Addresses (/account/addresses).
 *
 * The member's saved shipping addresses: the address book of faster checkout (up to 5, one of
 * them the default). Here they can add one, remove one and pick the default. The book is kept
 * in the member's own account, in the private part, and is written with their own session, the
 * same way checkout writes it (util/capeswapAddressBook.js).
 *
 * "Not found" while faster checkout (CHECKOUT_FAST) is off: without it there is no address book.
 *
 * @component
 * @param {Object} props
 * @param {Object?} props.staticContext from the router (server-side "not found")
 * @returns {JSX.Element}
 */
export const CapeSwapAddressesPageComponent = props => {
  const intl = useIntl();
  const config = useConfiguration();
  const dispatch = useDispatch();
  const on = useBuying(FLAG_ID);
  const mounted = useMounted();
  const scrollingDisabled = useSelector(isScrollingDisabled);
  const currentUser = useSelector(state => state.user.currentUser);

  const [busyId, setBusyId] = useState(null);
  const [askId, setAskId] = useState(null);
  // What just happened ('saved', 'duplicate', 'removed', 'default'), and what went wrong
  const [notice, setNotice] = useState(null);
  const [problem, setProblem] = useState(null);
  const noticeRef = useRef(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const user = ensureCurrentUser(currentUser);
  // The book depends on who is signed in, so it waits for the page to run in the browser
  const ready = on && mounted && !!user.id;
  const privateData = user.attributes?.profile?.privateData;
  const book = useMemo(() => (ready ? addressBookOf(privateData) : NO_BOOK), [ready, privateData]);
  const isFull = book.length >= MAX_ADDRESSES;

  const { firstName, lastName } = user.attributes?.profile || {};
  const ownName = [firstName, lastName].filter(Boolean).join(' ');
  const initialValues = useMemo(() => ({ name: ownName || undefined }), [ownName]);

  if (!on) {
    return <NotFoundPage staticContext={props.staticContext} />;
  }

  const say = what => {
    setNotice(what);
    // The keyboard and the screen reader land on the line that says what happened
    setTimeout(() => {
      if (alive.current) {
        noticeRef.current?.focus();
      }
    }, 0);
  };

  // One change of the book. Answers true when it was saved.
  const change = (id, makeChange, done) => {
    setBusyId(id);
    setProblem(null);
    setNotice(null);
    return dispatch(changeAddressBook(makeChange)).then(result => {
      if (!alive.current) {
        return false;
      }
      setBusyId(null);
      if (!result?.ok) {
        setProblem(result?.reason === 'limit' ? 'limit' : 'save');
        return false;
      }
      done(result);
      return true;
    });
  };

  const onMakeDefault = address =>
    change(
      address.id,
      current => ({ ok: true, book: setDefaultAddress(current, address.id) }),
      () => say('default')
    );

  const onRemove = address =>
    change(
      address.id,
      current => ({ ok: true, book: removeAddress(current, address.id) }),
      () => {
        setAskId(null);
        say('removed');
      }
    );

  const onSave = address =>
    change(
      'new',
      current => addAddress(current, address),
      result => say(result.added ? 'saved' : 'duplicate')
    );

  const title = intl.formatMessage({ id: 'HeroDrop.addresses.title' });
  const showManageListingsLink = showCreateListingLinkForUser(config, currentUser);
  const { showPayoutDetails, showPaymentMethods } = showPaymentDetailsForUser(config, currentUser);

  return (
    <Page title={title} scrollingDisabled={scrollingDisabled}>
      <LayoutSideNavigation
        topbar={
          <>
            <TopbarContainer
              desktopClassName={css.desktopTopbar}
              mobileClassName={css.mobileTopbar}
            />
            <UserNav
              currentPage="CapeSwapAddressesPage"
              showManageListingsLink={showManageListingsLink}
            />
          </>
        }
        sideNav={null}
        useAccountSettingsNav
        accountSettingsNavProps={{
          currentPage: 'CapeSwapAddressesPage',
          showPaymentMethods,
          showPayoutDetails,
        }}
        footer={<FooterContainer />}
        intl={intl}
      >
        <div className={css.content}>
          <H3 as="h1">{title}</H3>
          <p className={css.intro}>
            <FormattedMessage id="HeroDrop.addresses.intro" />
          </p>

          <section className={css.section} aria-labelledby="capeswapAddressesList">
            <div className={css.sectionHead}>
              <h2 id="capeswapAddressesList" className={css.sectionTitle}>
                <FormattedMessage id="HeroDrop.addresses.listTitle" />
              </h2>
              {ready ? (
                <p className={css.count}>
                  <FormattedMessage
                    id="HeroDrop.addresses.listCount"
                    values={{ count: book.length, max: MAX_ADDRESSES }}
                  />
                </p>
              ) : null}
            </div>

            <p
              ref={noticeRef}
              tabIndex={-1}
              className={css.notice}
              role="status"
              data-testid="addresses-notice"
            >
              {notice ? <FormattedMessage id={`HeroDrop.addresses.notice.${notice}`} /> : null}
            </p>

            {!ready ? (
              <p className={css.empty} role="status">
                <FormattedMessage id="HeroDrop.addresses.loading" />
              </p>
            ) : null}
            {ready && book.length === 0 ? (
              <div className={css.empty} data-testid="addresses-empty">
                <p className={css.emptyTitle}>
                  <FormattedMessage id="HeroDrop.addresses.emptyTitle" />
                </p>
                <p className={css.emptyText}>
                  <FormattedMessage id="HeroDrop.addresses.emptyText" />
                </p>
              </div>
            ) : null}
            {book.length > 0 ? (
              <>
                <ul className={css.rows}>
                  {book.map(address => (
                    <AddressRow
                      key={address.id}
                      address={address}
                      busy={busyId === address.id}
                      asking={askId === address.id}
                      onAsk={a => setAskId(a.id)}
                      onKeep={() => setAskId(null)}
                      onRemove={onRemove}
                      onMakeDefault={onMakeDefault}
                    />
                  ))}
                </ul>
                <p className={css.note}>
                  <FormattedMessage id="HeroDrop.addresses.defaultNote" />
                </p>
              </>
            ) : null}
            <p className={css.error} role="alert">
              {problem ? (
                <FormattedMessage
                  id={`HeroDrop.addresses.problem.${problem}`}
                  values={{ max: MAX_ADDRESSES }}
                />
              ) : null}
            </p>
          </section>

          <section className={css.section} aria-labelledby="capeswapAddressesAdd">
            <h2 id="capeswapAddressesAdd" className={css.sectionTitle}>
              <FormattedMessage id="HeroDrop.addresses.addTitle" />
            </h2>
            {!ready ? null : isFull ? (
              <p className={css.empty} data-testid="addresses-full">
                <FormattedMessage id="HeroDrop.addresses.full" values={{ max: MAX_ADDRESSES }} />
              </p>
            ) : (
              <AddAddressForm initialValues={initialValues} onSave={onSave} />
            )}
          </section>
        </div>
      </LayoutSideNavigation>
    </Page>
  );
};

export default CapeSwapAddressesPageComponent;
