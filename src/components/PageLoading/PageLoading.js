import React, { useEffect, useState } from 'react';
import classNames from 'classnames';

import { FormattedMessage } from '../../util/reactIntl';
import IconSpinner from '../IconSpinner/IconSpinner';

import css from './PageLoading.module.css';

/**
 * User friction #9: a thin moving line at the very top of the screen, the usual sign that a page
 * is still on its way. It fades in only after a moment, so fast loads never see it.
 *
 * @param {Object} props
 * @param {boolean} [props.late] wait a whole second before showing (first load of the site)
 * @returns {JSX.Element}
 */
export const LoadingBar = props => {
  const { late = false, id } = props;
  return <div id={id} className={classNames(css.bar, { [css.late]: late })} aria-hidden="true" />;
};

const FIRST_LOAD_BAR_ID = 'first-load-bar';

// Set once the site has woken up in the browser. Effects never run on the server, so there it
// stays false.
let siteAwake = false;

// The browser's first draw must match the server's HTML exactly (React error 418 otherwise).
// Members-only pages come from the server empty, so the line is drawn only where the server
// drew it.
const showFirstLoadBar = () => {
  if (siteAwake) {
    return false;
  }
  return typeof document === 'undefined' || !!document.getElementById(FIRST_LOAD_BAR_ID);
};

/**
 * Shown by the server's page, and kept until the page has woken up in the browser (until then
 * its buttons can't be pressed). Gone after the first draw in the browser, and never drawn again
 * on later pages.
 *
 * @returns {JSX.Element|null}
 */
export const FirstLoadBar = () => {
  const [show, setShow] = useState(showFirstLoadBar);
  useEffect(() => {
    siteAwake = true;
    setShow(false);
  }, []);
  return show ? <LoadingBar id={FIRST_LOAD_BAR_ID} late /> : null;
};

/**
 * Takes the place of a page whose code is still downloading, after a tap on a link. Drawn only
 * once the page is awake: while the browser wakes up a page the server left empty, it must draw
 * nothing too.
 *
 * @returns {JSX.Element|null}
 */
export const PageLoadingFallback = () => {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  return mounted ? (
    <div className={css.fallback} role="status">
      <LoadingBar />
      <IconSpinner />
      <span className={css.fallbackText}>
        <FormattedMessage id="HeroDrop.pageLoading" />
      </span>
    </div>
  ) : null;
};

/**
 * A line at the top while the device has no internet connection, so a tap that does nothing
 * has a reason.
 *
 * @returns {JSX.Element|null}
 */
export const OfflineNotice = () => {
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const update = () => setOffline(window.navigator?.onLine === false);
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return offline ? (
    <p className={css.offline} role="status">
      <FormattedMessage id="HeroDrop.offline.notice" />
    </p>
  ) : null;
};
