import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useDispatch } from 'react-redux';

import { useConfiguration } from '../../context/configurationContext';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { createSlug } from '../../util/urlHelpers';
import { useNew12 } from '../../util/capeswapNew12';
import { useFirst } from '../../util/capeswapFirsts';
import { MATURE_ATTRIBUTE, useFamilyMode } from '../../util/capeswapFamilyMode';
import {
  TYPING_PAUSE_MS,
  fetchSuggestionListings,
  pickSuggestions,
  suggestionText,
} from '../../util/capeswapSearchSuggestions';

import { NamedLink } from '../../components';

import css from './SearchSuggestions.module.css';

/**
 * CapeSwap new 12 (11): up to 5 matching listings under the search box while someone types
 * (user friction 19). With Family Mode on, mature listings are never suggested.
 * Switch: NEW12_SEARCH_SUGGESTIONS_ENABLED. Off: nothing shows, as before.
 *
 * Keyboard: the down arrow moves from the box into the list, the arrows move in it, Escape
 * goes back to the box and closes the list.
 *
 * @component
 * @param {Object} props
 * @param {string} props.text what is in the search box
 * @param {Object} props.inputRef the search box
 * @param {string} props.id a unique id for the list
 * @returns {JSX.Element|null}
 */
const SearchSuggestions = props => {
  const { text, inputRef, id } = props;
  const isOn = useNew12('searchSuggestions');
  const familyFeatureOn = useFirst('familyMode');
  const familyMode = useFamilyMode();
  const config = useConfiguration();
  const intl = useIntl();
  const dispatch = useDispatch();
  const listRef = useRef(null);
  const request = useRef(0);
  const [found, setFound] = useState({ text: '', listings: [] });
  const [hasFocus, setHasFocus] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  const words = isOn ? suggestionText(text) : '';

  // Ask once typing pauses. Only the latest answer counts.
  useEffect(() => {
    setDismissed(false);
    if (!words) {
      request.current += 1;
      setFound({ text: '', listings: [] });
      return undefined;
    }
    const mine = ++request.current;
    const timer = setTimeout(() => {
      dispatch(fetchSuggestionListings(words, config)).then(listings => {
        if (mine === request.current) {
          setFound({ text: words, listings });
        }
      });
    }, TYPING_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [words, config, dispatch]);

  const items = found.text === words ? pickSuggestions(found.listings, familyMode) : [];

  const isInside = useCallback(
    element => !!element && (element === inputRef?.current || !!listRef.current?.contains(element)),
    [inputRef]
  );
  const focusLink = index => {
    const links = listRef.current?.querySelectorAll('a') || [];
    if (links.length > 0) {
      links[(index + links.length) % links.length].focus();
    }
  };

  // The search box: focus opens the list, the down arrow moves into it, Enter (search) closes it
  useEffect(() => {
    const input = inputRef?.current;
    if (!isOn || !input) {
      return undefined;
    }
    const onFocus = () => setHasFocus(true);
    const onBlur = () =>
      setTimeout(() => {
        if (!isInside(typeof document !== 'undefined' ? document.activeElement : null)) {
          setHasFocus(false);
        }
      }, 0);
    const onKeyDown = event => {
      if (event.key === 'ArrowDown' && listRef.current) {
        event.preventDefault();
        focusLink(0);
      } else if (event.key === 'Escape' || event.key === 'Enter') {
        setDismissed(true);
      }
    };
    input.addEventListener('focus', onFocus);
    input.addEventListener('blur', onBlur);
    input.addEventListener('keydown', onKeyDown);
    if (typeof document !== 'undefined' && document.activeElement === input) {
      setHasFocus(true);
    }
    return () => {
      input.removeEventListener('focus', onFocus);
      input.removeEventListener('blur', onBlur);
      input.removeEventListener('keydown', onKeyDown);
    };
  }, [isOn, inputRef, isInside]);

  if (!isOn || !words || !hasFocus || dismissed || items.length === 0) {
    return null;
  }

  const onListKeyDown = event => {
    const links = Array.from(listRef.current?.querySelectorAll('a') || []);
    const at = links.indexOf(typeof document !== 'undefined' ? document.activeElement : null);
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      focusLink(at + 1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (at <= 0) {
        inputRef?.current?.focus();
      } else {
        focusLink(at - 1);
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setDismissed(true);
      inputRef?.current?.focus();
    }
  };
  const onListBlur = () =>
    setTimeout(() => {
      if (!isInside(typeof document !== 'undefined' ? document.activeElement : null)) {
        setHasFocus(false);
      }
    }, 0);
  const close = () => setDismissed(true);

  return (
    <nav
      className={css.root}
      id={id}
      ref={listRef}
      aria-label={intl.formatMessage({ id: 'HeroDrop.new12.suggestions.label' })}
      onKeyDown={onListKeyDown}
      onBlur={onListBlur}
    >
      <ul className={css.list}>
        {items.map(item => (
          <li
            key={item.id}
            className={css.item}
            {...(familyFeatureOn && item.mature ? { [MATURE_ATTRIBUTE]: 'true' } : {})}
          >
            <NamedLink
              className={css.link}
              name="ListingPage"
              params={{ id: item.id, slug: createSlug(item.title) }}
              onClick={close}
            >
              <span className={css.title}>{item.title}</span>
            </NamedLink>
          </li>
        ))}
        <li className={css.item}>
          <NamedLink
            className={`${css.link} ${css.searchAll}`}
            name="SearchPage"
            to={{ search: `?keywords=${encodeURIComponent(words)}` }}
            onClick={close}
          >
            <FormattedMessage id="HeroDrop.new12.suggestions.searchAll" values={{ words }} />
          </NamedLink>
        </li>
      </ul>
    </nav>
  );
};

export default SearchSuggestions;
