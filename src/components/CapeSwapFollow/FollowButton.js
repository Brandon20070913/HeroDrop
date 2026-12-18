import React, { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useHistory, useLocation } from 'react-router-dom';
import classNames from 'classnames';

import { useRouteConfiguration } from '../../context/routeConfigurationContext';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { createResourceLocatorString } from '../../util/routes';
import { isBlockBetween, useMountedBeforePaint } from '../../util/capeswapSafety';
import {
  fetchFollowerCount,
  followProblemOf,
  followSeller,
  followingOfUser,
  followsCore,
  unfollowSeller,
  useFollowsOn,
} from '../../util/capeswapFollows';
import { fetchCurrentUser } from '../../ducks/user.duck';

import css from './FollowButton.module.css';

const lower = value => `${value}`.toLowerCase();

/**
 * CapeSwap Follow a seller (switch FOLLOW_SELLERS): the Follow button, on a seller's page and
 * next to the seller's name on a listing.
 *
 * "Follow" (dark) while the member does not follow the seller, "Following" (white, with a
 * check) while they do. A click follows or unfollows. A signed-out visitor is sent to the
 * sign-in page and comes back to the same page after.
 *
 * It shows nothing while the switch is off, on the member's own page, and when there is a
 * block between the two (a blocked member cannot follow; the server refuses it too).
 *
 * The server draws every page signed out, so the first draw is always "Follow". What depends
 * on who is signed in follows before the browser paints.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className more style rules for the wrapper
 * @param {string} props.sellerId the seller's ID
 * @param {string?} props.sellerName the seller's name as the page shows it, for the label
 * @param {boolean?} props.small the smaller pill next to a name
 * @returns {JSX.Element|null}
 */
export const FollowButton = props => {
  const { className, sellerId, sellerName = '', small = false } = props;

  const on = useFollowsOn();
  const intl = useIntl();
  const dispatch = useDispatch();
  const history = useHistory();
  const location = useLocation();
  const routeConfiguration = useRouteConfiguration();
  const mounted = useMountedBeforePaint();

  const isAuthenticated = useSelector(state => state.auth?.isAuthenticated === true);
  const currentUser = useSelector(state => state.user?.currentUser);

  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  // What the member just chose, shown at once while their account is read again
  const [chosen, setChosen] = useState(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const id = followsCore.isId(sellerId) ? lower(sellerId) : null;
  // Another seller's page: what was chosen or went wrong on the last one does not carry over
  useEffect(() => {
    setChosen(null);
    setProblem(null);
  }, [id]);

  const me = mounted ? currentUser : null;
  const myId = me?.id?.uuid ? lower(me.id.uuid) : null;
  if (!on || !id || (myId && (myId === id || isBlockBetween(me, id)))) {
    return null;
  }

  const saved = myId ? followingOfUser(me).includes(id) : false;
  const following = chosen != null ? chosen : saved;

  const onClick = e => {
    // The button can sit inside a card that is a link
    e.preventDefault();
    e.stopPropagation();
    if (busy) {
      return;
    }
    if (!isAuthenticated) {
      const from = `${location.pathname}${location.search}${location.hash}`;
      history.push(createResourceLocatorString('LoginPage', routeConfiguration, {}, {}), { from });
      return;
    }
    const next = !following;
    setBusy(true);
    setProblem(null);
    (next ? followSeller(id) : unfollowSeller(id)).then(answer => {
      if (!alive.current) {
        return null;
      }
      if (!answer?.ok) {
        setProblem(followProblemOf(answer));
        setBusy(false);
        return null;
      }
      setChosen(next);
      // The account as the server saved it
      return Promise.resolve(dispatch(fetchCurrentUser({ enforce: true })))
        .then(() => true, () => false)
        .then(read => {
          if (alive.current) {
            setBusy(false);
            if (read) {
              setChosen(null);
            }
          }
        });
    });
  };

  const name = sellerName || intl.formatMessage({ id: 'HeroDrop.follow.thisSeller' });
  const label = intl.formatMessage(
    { id: following ? 'HeroDrop.follow.followingLabel' : 'HeroDrop.follow.followLabel' },
    { name }
  );

  return (
    <span className={classNames(css.root, className)}>
      <button
        type="button"
        className={classNames(css.button, { [css.small]: small, [css.following]: following })}
        onClick={onClick}
        aria-label={label}
        aria-disabled={busy ? 'true' : undefined}
        data-following={following ? 'true' : 'false'}
        data-testid="follow-button"
      >
        <svg
          className={css.icon}
          width="16"
          height="16"
          viewBox="0 0 16 16"
          aria-hidden="true"
          focusable="false"
        >
          {following ? <path d="M3 8.5 6.5 12 13 4.5" /> : <path d="M8 3v10M3 8h10" />}
        </svg>
        <span>
          <FormattedMessage
            id={following ? 'HeroDrop.follow.following' : 'HeroDrop.follow.follow'}
          />
        </span>
      </button>
      <span className={css.problem} role="alert">
        {problem ? (
          <FormattedMessage
            id={`HeroDrop.follow.problem.${problem}`}
            values={{ max: followsCore.maxFollowing() }}
          />
        ) : null}
      </span>
    </span>
  );
};

/**
 * CapeSwap Follow a seller: how many members follow the signed-in member, for their own eyes
 * only ("12 followers. Only you see this number."). It shows on the member's own seller page
 * and on their Following page. Nobody else ever sees the number, and nobody sees who follows.
 *
 * Nothing shows for anyone else, while the switch is off, or when the number cannot be read.
 *
 * @component
 * @param {Object} props
 * @param {string} props.userId whose page this is: it shows only when that is the signed-in member
 * @param {string?} props.className
 * @param {boolean?} props.hideZero true: nothing shows for a member nobody follows yet
 * @returns {JSX.Element|null}
 */
export const FollowerCount = props => {
  const { userId, className, hideZero = false } = props;
  const on = useFollowsOn();
  const mounted = useMountedBeforePaint();
  const myId = useSelector(state => state.user?.currentUser?.id?.uuid) || null;
  const isOwner = on && mounted && !!myId && !!userId && lower(myId) === lower(userId);
  const [count, setCount] = useState(null);

  useEffect(() => {
    if (!isOwner) {
      setCount(null);
      return undefined;
    }
    let active = true;
    fetchFollowerCount().then(answer => {
      if (active) {
        setCount(answer?.ok && Number.isInteger(answer.followers) ? answer.followers : null);
      }
    });
    return () => {
      active = false;
    };
  }, [isOwner]);

  if (!isOwner || count == null || (hideZero && count === 0)) {
    return null;
  }
  return (
    <p className={classNames(css.count, className)} data-testid="follower-count">
      <span className={css.countNumber}>
        <FormattedMessage id="HeroDrop.follow.count" values={{ count }} />
      </span>{' '}
      <span className={css.countNote}>
        <FormattedMessage id="HeroDrop.follow.countNote" />
      </span>
    </p>
  );
};

export default FollowButton;
