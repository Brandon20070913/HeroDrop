import React, { useEffect, useId, useRef, useState } from 'react';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { useDisplayCurrency } from '../../context/displayCurrencyContext';
import {
  filterCurrencies,
  findCurrency,
  flagUrl,
  getAvailableCurrencies,
  getBaseCurrency,
} from '../../util/displayCurrency';

import css from './CurrencyPicker.module.css';

const KEY_ESCAPE = 'Escape';
const GRID_KEYS = ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End'];

// A flag picture. It is decoration: the currency's name is always written next to it.
const Flag = ({ flag, className }) => (
  <img
    className={classNames(css.flag, className)}
    src={flagUrl(flag)}
    alt=""
    width="28"
    height="21"
    loading="lazy"
    decoding="async"
  />
);

const IconSearch = () => (
  <svg className={css.searchIcon} width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="11" cy="11" r="7" />
    <path d="M20 20l-3.5-3.5" />
  </svg>
);

const IconCross = () => (
  <svg className={css.crossIcon} width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);

// "2026-12-04" as a day to show. Noon keeps it the same day in every time zone.
const parseRatesDate = text => {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(text || '') ? new Date(`${text}T12:00:00Z`) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
};

/**
 * HeroDrop display currency: the currency button and its pop-up.
 *
 * The button shows the flag and code of the currency prices are shown in, for example "USD".
 * It opens the "Update display currency" pop-up: the current currency, a search box and a
 * grid of currencies. Picking one changes how prices look on listing cards and item pages.
 * Those prices are estimates. Checkout always charges the real price in US dollars.
 *
 * The pop-up is the browser's own dialog. That gives it the right behavior without extra code:
 * Tab stays inside it, Escape closes it, the page behind cannot be used while it is open, and
 * keyboard focus returns to the button when it closes. A click outside the panel closes it too.
 *
 * The currencies come from config/configDisplayCurrency.js. Only those with an exchange rate
 * today are listed. When the rates cannot be loaded, only US dollars is offered.
 *
 * It draws nothing when the feature is switched off.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.buttonClassName the look of the button (the header and the phone
 * menu each pass their own link style)
 * @returns {JSX.Element|null} the button and its pop-up
 */
const CurrencyPicker = props => {
  const { buttonClassName } = props;
  const intl = useIntl();
  const {
    isOn,
    active,
    rates,
    ratesDate,
    ratesStatus,
    setCurrency,
    loadRates,
  } = useDisplayCurrency();

  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const dialogRef = useRef(null);
  const searchRef = useRef(null);
  const gridRef = useRef(null);
  const pressStartedOutside = useRef(false);
  const id = useId();
  const titleId = `${id}-title`;
  const searchId = `${id}-search`;

  // Open and close the browser's dialog to match "isOpen", and stop the page behind from
  // scrolling while it is open.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !isOpen) {
      return undefined;
    }

    if (!dialog.open) {
      if (typeof dialog.showModal === 'function') {
        dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
    }
    // With a mouse and keyboard, start in the search box so typing filters at once.
    // On a touch screen that would pop up the keyboard over the list, so focus stays on the
    // first control, the close button.
    const hasMouse =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    if (hasMouse) {
      searchRef.current?.focus();
    }

    const html = window.document.documentElement;
    const previousOverflow = html.style.overflow;
    html.style.overflow = 'hidden';

    return () => {
      html.style.overflow = previousOverflow;
      if (dialog.open) {
        if (typeof dialog.close === 'function') {
          dialog.close();
        } else {
          dialog.removeAttribute('open');
        }
      }
    };
  }, [isOpen]);

  if (!isOn) {
    return null;
  }

  const base = getBaseCurrency();
  const current = findCurrency(active) || findCurrency(base);
  if (!current) {
    return null;
  }

  const available = getAvailableCurrencies(ratesStatus === 'ready' ? rates : null);
  const shown = filterCurrencies(available, query);
  const ratesDay = parseRatesDate(ratesDate);

  const open = () => {
    setQuery('');
    setIsOpen(true);
    loadRates();
  };
  const close = () => setIsOpen(false);

  const pick = code => {
    setCurrency(code);
    close();
  };

  // Escape closes the dialog when the key goes down. The key going up again would then reach
  // the page behind, where the phone menu listens for Escape and would close as well.
  // This keeps that one key release to ourselves.
  const handleCancel = () => {
    const swallow = event => {
      if (event.key === KEY_ESCAPE) {
        event.stopPropagation();
      }
      window.document.removeEventListener('keyup', swallow, true);
    };
    window.document.addEventListener('keyup', swallow, true);
    window.setTimeout(() => window.document.removeEventListener('keyup', swallow, true), 1000);
  };

  // A click on the dark area around the panel closes the pop-up. The press must also have
  // started there, so dragging to select text and letting go outside does not close it.
  const handleMouseDown = event => {
    pressStartedOutside.current = event.target === dialogRef.current;
  };
  const handleClick = event => {
    if (event.target === dialogRef.current && pressStartedOutside.current) {
      close();
    }
    pressStartedOutside.current = false;
  };

  // Arrow keys move between the currency buttons, row by row. Home and End jump to the ends.
  const handleGridKeyDown = event => {
    if (!GRID_KEYS.includes(event.key) || !gridRef.current) {
      return;
    }
    const buttons = Array.from(gridRef.current.querySelectorAll('button'));
    const index = buttons.indexOf(window.document.activeElement);
    if (index < 0) {
      return;
    }
    const firstRowTop = buttons[0].offsetTop;
    const columns = Math.max(1, buttons.filter(b => b.offsetTop === firstRowTop).length);
    const wanted = {
      ArrowRight: index + 1,
      ArrowLeft: index - 1,
      ArrowDown: index + columns,
      ArrowUp: index - columns,
      Home: 0,
      End: buttons.length - 1,
    }[event.key];

    event.preventDefault();
    if (wanted < 0 && event.key === 'ArrowUp') {
      searchRef.current?.focus();
      return;
    }
    buttons[Math.min(buttons.length - 1, Math.max(0, wanted))].focus();
  };

  const handleSearchKeyDown = event => {
    if (event.key === 'ArrowDown') {
      const first = gridRef.current?.querySelector('button');
      if (first) {
        event.preventDefault();
        first.focus();
      }
    } else if (event.key === 'Enter' && query.trim() && shown.length === 1) {
      // One currency left after typing: Enter picks it
      event.preventDefault();
      pick(shown[0].code);
    }
  };

  const clearSearch = () => {
    setQuery('');
    searchRef.current?.focus();
  };

  return (
    <>
      <button
        type="button"
        className={classNames(css.button, buttonClassName)}
        onClick={open}
        aria-haspopup="dialog"
        aria-label={intl.formatMessage(
          { id: 'HeroDrop.currency.buttonLabel' },
          { name: current.name, code: current.code }
        )}
      >
        <Flag flag={current.flag} className={css.buttonFlag} />
        <span>{current.code}</span>
      </button>

      {/* The dialog handles Tab, Escape and focus by itself. The two mouse handlers only add
          "click outside to close". */}
      <dialog
        ref={dialogRef}
        className={css.dialog}
        aria-labelledby={titleId}
        onClose={close}
        onCancel={handleCancel}
        onMouseDown={handleMouseDown}
        onClick={handleClick}
      >
        {isOpen ? (
          <div className={css.panel}>
            <div className={css.header}>
              <h2 id={titleId} className={css.title}>
                <FormattedMessage id="HeroDrop.currency.title" />
              </h2>
              <button
                type="button"
                className={css.close}
                onClick={close}
                aria-label={intl.formatMessage({ id: 'HeroDrop.currency.close' })}
              >
                <IconCross />
              </button>
            </div>

            <p className={css.current}>
              <span className={css.currentLabel}>
                <FormattedMessage id="HeroDrop.currency.current" />
              </span>
              <span className={css.currentValue}>
                <Flag flag={current.flag} />
                <FormattedMessage
                  id="HeroDrop.currency.nameAndCode"
                  values={{ name: current.name, code: current.code }}
                />
              </span>
            </p>

            <div className={css.search} role="search">
              <label className={css.srOnly} htmlFor={searchId}>
                <FormattedMessage id="HeroDrop.currency.searchLabel" />
              </label>
              <IconSearch />
              <input
                ref={searchRef}
                id={searchId}
                className={css.searchInput}
                type="text"
                inputMode="search"
                enterKeyHint="search"
                autoComplete="off"
                autoCorrect="off"
                spellCheck="false"
                placeholder={intl.formatMessage({ id: 'HeroDrop.currency.searchPlaceholder' })}
                value={query}
                onChange={event => setQuery(event.target.value)}
                onKeyDown={handleSearchKeyDown}
              />
              {query ? (
                <button
                  type="button"
                  className={css.clear}
                  onClick={clearSearch}
                  aria-label={intl.formatMessage({ id: 'HeroDrop.currency.clearSearch' })}
                >
                  <IconCross />
                </button>
              ) : null}
            </div>

            {/* Read out by screen readers when the list changes */}
            <p className={css.srOnly} role="status">
              {ratesStatus === 'loading'
                ? intl.formatMessage({ id: 'HeroDrop.currency.loading' })
                : intl.formatMessage(
                    { id: 'HeroDrop.currency.resultCount' },
                    { count: shown.length }
                  )}
            </p>

            <div className={css.body}>
              {ratesStatus === 'loading' ? (
                <p className={css.message} aria-hidden="true">
                  <FormattedMessage id="HeroDrop.currency.loading" />
                </p>
              ) : null}
              {ratesStatus === 'failed' ? (
                <p className={css.message} role="alert">
                  <FormattedMessage id="HeroDrop.currency.ratesFailed" />
                </p>
              ) : null}

              {shown.length > 0 ? (
                <ul ref={gridRef} className={css.grid} onKeyDown={handleGridKeyDown}>
                  {shown.map(currency => {
                    const isCurrent = currency.code === current.code;
                    return (
                      <li key={currency.code} className={css.gridItem}>
                        <button
                          type="button"
                          className={classNames(css.option, { [css.optionCurrent]: isCurrent })}
                          onClick={() => pick(currency.code)}
                          aria-pressed={isCurrent}
                        >
                          <Flag flag={currency.flag} />
                          <span className={css.optionName}>{currency.name}</span>
                          <span className={css.optionCode}>{currency.code}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className={css.message}>
                  <FormattedMessage id="HeroDrop.currency.noResults" values={{ query }} />
                </p>
              )}
            </div>

            <p className={css.note}>
              {ratesDay ? (
                <FormattedMessage
                  id="HeroDrop.currency.estimateNoteWithDate"
                  values={{
                    date: intl.formatDate(ratesDay, {
                      year: 'numeric',
                      month: 'long',
                      day: 'numeric',
                      timeZone: 'UTC',
                    }),
                  }}
                />
              ) : (
                <FormattedMessage id="HeroDrop.currency.estimateNote" />
              )}
            </p>
          </div>
        ) : null}
      </dialog>
    </>
  );
};

export default CurrencyPicker;
