import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch } from 'react-redux';
import classNames from 'classnames';

import { useConfiguration } from '../../context/configurationContext';
import { useEstimateFormatter } from '../../context/displayCurrencyContext';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { createSlug } from '../../util/urlHelpers';
import { runningSaleOf } from '../../util/capeswapDeals';
import { useNew12 } from '../../util/capeswapNew12';
import { useFeature22 } from '../../util/capeswapFeatures22';
import { useFirst } from '../../util/capeswapFirsts';
import { MATURE_ATTRIBUTE, useFamilyMode } from '../../util/capeswapFamilyMode';
import { useBlockLists } from '../../util/capeswapSafety';
import {
  PHOTO_VARIANTS,
  TYPING_PAUSE_MS,
  canFindListings,
  fetchSuggestionListings,
  matchRank,
  pickSuggestions,
  placesFor,
  suggestionText,
} from '../../util/capeswapSearchSuggestions';

import { NamedLink, ResponsiveImage } from '../../components';
import { getListingCardTranslations } from '../ListingCard/ListingCard.helpers';

import css from './SearchSuggestions.module.css';

const KIND_IDS = {
  category: 'HeroDrop.new12.suggestions.kindCategory',
  universe: 'HeroDrop.new12.suggestions.kindUniverse',
};
const NOTHING_FOUND = { text: '', listings: [] };

/**
 * CapeSwap new 12 (11) and RR-13: the dropdown under the search box while someone types. It has
 * the matching categories and universes (from 2 letters, looked up in the browser), up to 5
 * matching listings with photo, title and price (from 3 letters), and "See all results".
 * With Family Mode on, mature listings are never suggested (user friction 19).
 * Switch: NEW12_SEARCH_SUGGESTIONS_ENABLED. Off: nothing shows.
 *
 * It is a combobox with a list: the typing stays in the box, the up and down arrows pick a row,
 * Enter opens the picked row, and without a picked row Enter searches as always. Escape, a click
 * outside or Tab closes the list.
 *
 * @component
 * @param {Object} props
 * @param {string} props.text what is in the search box
 * @param {Object} props.inputRef the search box
 * @param {string} props.id a unique id for the list
 * @param {Function?} props.onLeave a category, a universe or a listing was opened: the search is over
 * @returns {JSX.Element|null}
 */
const SearchSuggestions = props => {
  const { text, inputRef, id, onLeave } = props;
  const isOn = useNew12('searchSuggestions');
  const familyFeatureOn = useFirst('familyMode');
  const familyMode = useFamilyMode();
  const shopSalesOn = useFeature22('shopSales');
  const blockLists = useBlockLists();
  const config = useConfiguration();
  const intl = useIntl();
  const formatEstimate = useEstimateFormatter(intl);
  const dispatch = useDispatch();
  const panelRef = useRef(null);
  const request = useRef(0);
  const [found, setFound] = useState(NOTHING_FOUND);
  const [hasFocus, setHasFocus] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  // The row picked with the arrows, -1 for none
  const [picked, setPicked] = useState(-1);

  const words = isOn ? suggestionText(text) : '';
  const askFor = hasFocus && canFindListings(words) ? words : '';

  useEffect(() => {
    setDismissed(false);
    setPicked(-1);
  }, [words]);

  // Ask once typing pauses. Only the latest answer counts.
  useEffect(() => {
    const mine = ++request.current;
    if (!askFor) {
      return undefined;
    }
    const timer = setTimeout(() => {
      dispatch(fetchSuggestionListings(askFor, config)).then(listings => {
        if (mine === request.current) {
          setFound({ text: askFor, listings });
          setPicked(-1);
        }
      });
    }, TYPING_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [askFor, config, dispatch]);

  const places = useMemo(() => placesFor(words, config), [words, config]);

  // Until the new answer is here, the last one's listings stay as long as they still fit
  const isAnswered = !!words && found.text === words;
  const listings = !canFindListings(words)
    ? []
    : isAnswered
    ? found.listings || []
    : (found.listings || []).filter(l => matchRank(l, words) === 0);
  const items = pickSuggestions(
    listings.filter(l => !blockLists.hides(l?.author?.id?.uuid)),
    words,
    familyMode
  );

  const nothingMatches =
    isAnswered && Array.isArray(found.listings) && items.length === 0 && places.length === 0;
  const hasRows = places.length > 0 || canFindListings(words);
  const isOpen = isOn && !!words && hasFocus && !dismissed && hasRows;
  const rowCount = isOpen ? places.length + items.length + 1 : 0;
  const pickedRow = picked < rowCount ? picked : -1;
  const rowId = index => `${id}-${index}`;

  // What the listeners below read: they are added to the box once
  const now = useRef({});
  now.current = { isOpen, rowCount, pickedRow, rowId };

  useEffect(() => {
    const input = inputRef?.current;
    if (!isOn || !input) {
      return undefined;
    }
    let closedWithEscape = false;
    const pick = index => {
      setPicked(index);
      document.getElementById(now.current.rowId(index))?.scrollIntoView?.({ block: 'nearest' });
    };
    const onFocus = () => setHasFocus(true);
    const onBlur = () => setHasFocus(false);
    const onClick = () => setDismissed(false);
    const onKeyDown = event => {
      const { isOpen, rowCount, pickedRow, rowId } = now.current;
      if (event.isComposing) {
        return;
      }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        if (!isOpen) {
          setDismissed(false);
          return;
        }
        event.preventDefault();
        // After the last row comes the box itself (-1), then the first row
        const step = event.key === 'ArrowDown' ? 1 : -1;
        const places = rowCount + 1;
        pick(((pickedRow + 1 + step + places) % places) - 1);
      } else if (event.key === 'Escape' && isOpen) {
        // The first Escape closes the list only, not the phone's search pop-up around it
        event.preventDefault();
        closedWithEscape = true;
        setDismissed(true);
        setPicked(-1);
      } else if (event.key === 'Enter') {
        const row = isOpen && pickedRow >= 0 ? document.getElementById(rowId(pickedRow)) : null;
        if (row) {
          event.preventDefault();
          row.click();
        }
        setDismissed(true);
      }
    };
    const onKeyUp = event => {
      if (event.key === 'Escape' && closedWithEscape) {
        closedWithEscape = false;
        event.stopPropagation();
      }
    };
    // On a phone, a tap beside the box leaves the box in use, so the tap closes the list
    const onPressAnywhere = event => {
      if (event.target !== input && !panelRef.current?.contains(event.target)) {
        setDismissed(true);
      }
    };
    input.addEventListener('focus', onFocus);
    input.addEventListener('blur', onBlur);
    input.addEventListener('click', onClick);
    input.addEventListener('keydown', onKeyDown);
    input.addEventListener('keyup', onKeyUp);
    document.addEventListener('pointerdown', onPressAnywhere);
    if (document.activeElement === input) {
      setHasFocus(true);
    }
    return () => {
      input.removeEventListener('focus', onFocus);
      input.removeEventListener('blur', onBlur);
      input.removeEventListener('click', onClick);
      input.removeEventListener('keydown', onKeyDown);
      input.removeEventListener('keyup', onKeyUp);
      document.removeEventListener('pointerdown', onPressAnywhere);
    };
  }, [isOn, inputRef]);

  // For screen readers: the box has a list, whether it is open, and which row is picked
  useEffect(() => {
    const input = inputRef?.current;
    if (!isOn || !input) {
      return;
    }
    const set = (name, value) =>
      value == null ? input.removeAttribute(name) : input.setAttribute(name, value);
    set('role', 'combobox');
    set('aria-autocomplete', 'list');
    set('aria-expanded', `${isOpen}`);
    set('aria-controls', isOpen ? id : null);
    set('aria-activedescendant', isOpen && pickedRow >= 0 ? `${id}-${pickedRow}` : null);
  }, [isOn, inputRef, isOpen, pickedRow, id]);

  if (!isOn) {
    return null;
  }

  const t = (messageId, values) =>
    intl.formatMessage({ id: `HeroDrop.new12.suggestions.${messageId}` }, values);

  const rowProps = index => ({
    id: rowId(index),
    className: classNames(css.row, { [css.picked]: index === pickedRow }),
    elementProps: { role: 'option', tabIndex: -1, 'aria-selected': index === pickedRow },
  });
  const close = () => setDismissed(true);
  const leave = () => {
    close();
    inputRef?.current?.blur();
    onLeave?.();
  };
  // The same as Enter: the search form decides where the search goes. The row stays a real link
  // for opening it in a new tab.
  const seeAll = event => {
    const form = inputRef?.current?.form;
    const isPlainClick = !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);
    if (isPlainClick && form?.requestSubmit) {
      event.preventDefault();
      form.requestSubmit();
    }
    close();
  };

  const priceOf = listing => {
    const sale = shopSalesOn ? runningSaleOf(listing) : null;
    return getListingCardTranslations(listing, config, intl, formatEstimate, { sale }).priceMessage;
  };
  const matureMark = item => (familyFeatureOn && item.mature ? { [MATURE_ATTRIBUTE]: 'true' } : {});

  const lastRow = places.length + items.length;
  return (
    <>
      <span className={css.srOnly} role="status">
        {!isOpen
          ? ''
          : nothingMatches
          ? t('nothing', { words })
          : t('status', { count: places.length + items.length })}
      </span>
      {isOpen ? (
        // A press on a row must not take the focus out of the box: the list would close before
        // the click
        <div className={css.root} ref={panelRef} onMouseDown={event => event.preventDefault()}>
          {nothingMatches ? (
            <p className={css.nothing}>
              <FormattedMessage id="HeroDrop.new12.suggestions.nothing" values={{ words }} />
            </p>
          ) : null}
          <div id={id} role="listbox" aria-label={t('label')}>
            {places.length > 0 ? (
              <div className={css.group} role="group" aria-label={t('groupPlaces')}>
                {places.map((place, i) => (
                  <NamedLink
                    key={place.id}
                    {...rowProps(i)}
                    name="SearchPage"
                    to={{ search: place.search }}
                    onClick={leave}
                  >
                    <span className={css.placeName}>{place.label}</span>
                    <span className={css.kind}>
                      <FormattedMessage id={KIND_IDS[place.kind]} />
                    </span>
                  </NamedLink>
                ))}
              </div>
            ) : null}
            {items.length > 0 ? (
              <div className={css.group} role="group" aria-label={t('groupItems')}>
                {items.map((item, i) => {
                  const photo = item.listing.images?.[0];
                  return (
                    <div key={item.id} role="presentation" {...matureMark(item)}>
                      <NamedLink
                        {...rowProps(places.length + i)}
                        name="ListingPage"
                        params={{ id: item.id, slug: createSlug(item.title) }}
                        onClick={leave}
                      >
                        <span className={css.photo}>
                          {photo?.attributes?.variants?.[PHOTO_VARIANTS[0]] ? (
                            <ResponsiveImage
                              rootClassName={css.photoImage}
                              alt=""
                              image={photo}
                              variants={PHOTO_VARIANTS}
                              sizes="48px"
                            />
                          ) : null}
                        </span>
                        <span className={css.title}>{item.title}</span>
                        <span className={css.price}>{priceOf(item.listing)}</span>
                      </NamedLink>
                    </div>
                  );
                })}
              </div>
            ) : null}
            {nothingMatches ? (
              <NamedLink {...rowProps(lastRow)} name="SearchPage" onClick={leave}>
                <span className={css.lastText}>
                  <FormattedMessage id="HeroDrop.new12.suggestions.browseAll" />
                </span>
              </NamedLink>
            ) : (
              <NamedLink
                {...rowProps(lastRow)}
                name="SearchPage"
                to={{ search: `?keywords=${encodeURIComponent(words)}` }}
                onClick={seeAll}
              >
                <span className={css.lastText}>
                  <FormattedMessage id="HeroDrop.new12.suggestions.seeAll" values={{ words }} />
                </span>
              </NamedLink>
            )}
          </div>
        </div>
      ) : null}
    </>
  );
};

export default SearchSuggestions;
