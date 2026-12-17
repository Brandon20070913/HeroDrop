import React, { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useHistory, useLocation } from 'react-router-dom';
import classNames from 'classnames';

import { useRouteConfiguration } from '../../context/routeConfigurationContext';
import { useIntl } from '../../util/reactIntl';
import { createResourceLocatorString } from '../../util/routes';
import { MAX_FAVORITES } from '../../util/heroDropFavorites';
import { rememberPendingHeart } from '../../util/heroDropPendingHeart';
import { useMountedBeforePaint } from '../../util/capeswapSafety';
import {
  FAVORITE_ERROR_LIMIT,
  clearFavoriteError,
  selectFavoriteError,
  selectIsFavorite,
  toggleFavorite,
} from '../../ducks/favorites.duck';

import css from './FavoriteButton.module.css';

// How long a "could not save" note stays next to the heart
const ERROR_SHOWN_MS = 6000;

/**
 * HeroDrop: the heart that saves a listing to the visitor's favorites.
 * An outline heart when the listing is not saved, a filled red heart when it is.
 * A click saves or removes the listing. It never opens the listing.
 * A signed-out visitor is sent to the sign-in page and comes back to the same page after, where
 * the listing is saved (user friction #21, see PendingHeartKeeper).
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className more style rules for the wrapper
 * @param {string} props.listingId the listing's ID
 * @param {string} props.listingTitle the listing's title, for the screen reader label
 * @param {('plain'|'round')?} props.variant "plain" for listing cards, "round" for the item page
 * @param {boolean?} props.onDark true when the heart sits on a dark background
 * @returns {JSX.Element|null} the heart button
 */
export const FavoriteButton = props => {
  const { className, listingId, listingTitle = '', variant = 'plain', onDark = false } = props;

  const intl = useIntl();
  const dispatch = useDispatch();
  const history = useHistory();
  const location = useLocation();
  const routeConfiguration = useRouteConfiguration();

  const isAuthenticated = useSelector(state => state.auth.isAuthenticated);
  const savedInStore = useSelector(state => selectIsFavorite(state, listingId));
  const error = useSelector(selectFavoriteError);

  // The server draws every page signed out, so its heart is always the outline one. The first
  // draw in the browser has to be the same heart: React keeps the server's button as it is and
  // does not repair a label or a class that differs, so a saved heart drawn here at once would
  // stay an outline after a reload. The saved heart follows before the browser paints, so a heart
  // on a page opened from another page of the site never shows empty first.
  // Only the look waits. A click acts on the list in the store (see toggleFavorite).
  const mounted = useMountedBeforePaint();
  const isSaved = mounted && savedInStore;

  // A listing can be on the page more than once. Only the heart that was clicked shows the note.
  const [wasClicked, setWasClicked] = useState(false);
  const hasError = wasClicked && !!error && error.listingId === listingId;

  useEffect(() => {
    if (!hasError) {
      return undefined;
    }
    const timer = window.setTimeout(() => dispatch(clearFavoriteError()), ERROR_SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [hasError, dispatch]);

  if (!listingId) {
    return null;
  }

  const onClick = e => {
    // The heart can sit on top of a card that is a link: a click must not open the listing
    e.preventDefault();
    e.stopPropagation();

    if (!isAuthenticated) {
      rememberPendingHeart(listingId);
      const from = `${location.pathname}${location.search}${location.hash}`;
      history.push(createResourceLocatorString('LoginPage', routeConfiguration, {}, {}), { from });
      return;
    }
    setWasClicked(true);
    dispatch(toggleFavorite(listingId));
  };

  const label = intl.formatMessage(
    { id: isSaved ? 'HeroDrop.favorites.remove' : 'HeroDrop.favorites.save' },
    { title: listingTitle }
  );
  const errorMessage = hasError
    ? error.type === FAVORITE_ERROR_LIMIT
      ? intl.formatMessage({ id: 'HeroDrop.favorites.error.limit' }, { max: MAX_FAVORITES })
      : intl.formatMessage({ id: 'HeroDrop.favorites.error.save' })
    : null;

  const buttonClasses = classNames(css.button, {
    [css.round]: variant === 'round',
    [css.saved]: isSaved,
    [css.onDark]: onDark,
  });

  return (
    <span className={classNames(css.root, className)}>
      <button
        type="button"
        className={buttonClasses}
        onClick={onClick}
        aria-label={label}
        title={label}
        data-saved={isSaved ? 'true' : 'false'}
      >
        <svg
          className={css.icon}
          width="20"
          height="20"
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <path d="M12 20.5 4.3 12.9a4.9 4.9 0 0 1 0-7 5 5 0 0 1 7 0l.7.7.7-.7a5 5 0 0 1 7 0 4.9 4.9 0 0 1 0 7Z" />
        </svg>
      </button>
      {errorMessage ? (
        <span className={css.errorArea} role="alert">
          <span className={css.error}>{errorMessage}</span>
        </span>
      ) : null}
    </span>
  );
};

export default FavoriteButton;
