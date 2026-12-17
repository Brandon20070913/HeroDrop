import React, { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useHistory, useLocation } from 'react-router-dom';
import classNames from 'classnames';

import { useRouteConfiguration } from '../../context/routeConfigurationContext';
import { FormattedMessage } from '../../util/reactIntl';
import { pathByRouteName } from '../../util/routes';
import { useMounted } from '../../util/capeswapSafety';
import {
  alertsOfUser,
  saveAlert,
  savedItemOf,
  savedSearchOf,
  useAlertsOn,
} from '../../util/capeswapAlerts';
import { fetchCurrentUser } from '../../ducks/user.duck';

import { NamedLink } from '../../components';

import css from './CapeSwapAlerts.module.css';

const PROBLEMS = ['limit', 'nothing'];

const Bell = () => (
  <svg
    className={css.bell}
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
    <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
  </svg>
);

/**
 * CapeSwap alerts (Build 7, switch ALERTS): the "Tell me" button.
 *
 *   kind "search"  "Tell me when one is listed", on search and category pages and on the
 *                  "no results" message. It saves the page's words and filters.
 *   kind "item"    "Tell me when another one is listed", on a sold or closed listing.
 *
 * One press saves the alert. A visitor who is not signed in goes to the sign-in page and
 * comes back to this page. Once the alert is on, the button's place says so, with a link to
 * the Alerts page. The place has the same height either way, so nothing moves.
 *
 * Who is signed in is known only once the page has loaded in the browser, because the server
 * draws pages signed out. Until then the button shows.
 *
 * @component
 * @param {Object} props
 * @param {'search'|'item'} props.kind
 * @param {Object?} props.query kind "search": what the page looks for (searchQueryOf)
 * @param {string?} props.label kind "search": the alert's short name (searchLabelOf)
 * @param {string?} props.listingId kind "item": the sold listing
 * @param {string?} props.className
 * @returns {JSX.Element|null} null while alerts are off or there is nothing to look for
 */
const TellMe = props => {
  const { kind, query = null, label = '', listingId = null, className } = props;
  const on = useAlertsOn();
  const mounted = useMounted();
  const dispatch = useDispatch();
  const history = useHistory();
  const location = useLocation();
  const routeConfiguration = useRouteConfiguration();
  const currentUser = useSelector(state => state.user?.currentUser);
  const [state, setState] = useState({ busy: false, savedFor: null, problem: null, max: null });

  const isItem = kind === 'item';
  // What this button would save: when the page's search changes, an old answer no longer counts
  const target = isItem ? `item:${listingId}` : `search:${JSON.stringify(query)}`;
  if (!on || (isItem ? !listingId : !query)) {
    return null;
  }

  const signedIn = mounted && !!currentUser?.id;
  const alerts = signedIn ? alertsOfUser(currentUser) : null;
  const known = alerts
    ? isItem
      ? savedItemOf(alerts, listingId)
      : savedSearchOf(alerts, query)
    : null;
  const isOn = !!known || state.savedFor === target;
  const problem = state.problem && state.problemFor === target ? state.problem : null;

  const onPress = () => {
    if (!signedIn) {
      // Sign in first, then come back to this page
      history.push(pathByRouteName('LoginPage', routeConfiguration), {
        from: `${location.pathname}${location.search || ''}`,
      });
      return;
    }
    setState({ busy: true, savedFor: null, problem: null, max: null });
    saveAlert(isItem ? { kind: 'item', listingId } : { kind: 'search', query, label }).then(
      answer => {
        if (answer?.ok) {
          setState({ busy: false, savedFor: target, problem: null, max: null });
          // The account as the server saved it, for the rest of the site
          Promise.resolve()
            .then(() => dispatch(fetchCurrentUser({ enforce: true })))
            .catch(() => null);
          return;
        }
        setState({
          busy: false,
          savedFor: null,
          problem: PROBLEMS.includes(answer?.error) ? answer.error : 'error',
          problemFor: target,
          max: answer?.max || null,
        });
      }
    );
  };

  return (
    <div className={classNames(css.tell, className)}>
      {isOn ? (
        <p className={css.tellOn} role="status">
          <Bell />
          <span>
            <FormattedMessage
              id={isItem ? 'HeroDrop.alerts.tell.onItem' : 'HeroDrop.alerts.tell.onSearch'}
            />{' '}
            <NamedLink name="CapeSwapAlertsPage" className={css.tellLink}>
              <FormattedMessage id="HeroDrop.alerts.tell.manage" />
            </NamedLink>
          </span>
        </p>
      ) : (
        <button type="button" className={css.tellButton} onClick={onPress} disabled={state.busy}>
          <Bell />
          <FormattedMessage
            id={
              state.busy
                ? 'HeroDrop.alerts.tell.saving'
                : isItem
                ? 'HeroDrop.alerts.tell.another'
                : 'HeroDrop.alerts.tell.search'
            }
          />
        </button>
      )}
      {problem ? (
        <p className={css.tellProblem} role="alert">
          <FormattedMessage
            id={`HeroDrop.alerts.tell.${problem}`}
            values={{ max: state.max || 25 }}
          />
          {problem === 'limit' ? (
            <>
              {' '}
              <NamedLink name="CapeSwapAlertsPage" className={css.tellLink}>
                <FormattedMessage id="HeroDrop.alerts.tell.manage" />
              </NamedLink>
            </>
          ) : null}
        </p>
      ) : null}
    </div>
  );
};

export default TellMe;
