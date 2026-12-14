import React, { Component } from 'react';

import appSettings from '../../config/settings';
import * as log from '../../util/log';

import { LoadableComponentErrorBoundaryPage } from './LoadableComponentErrorBoundaryPage';

const CHUNK_LOAD_RELOAD_KEY = 'LoadableComponentErrorBoundary.reloaded';

const tryGetChunkLoadReloadFlag = () => {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) {
      return null;
    }
    return window.sessionStorage.getItem(CHUNK_LOAD_RELOAD_KEY) === 'true';
  } catch (e) {
    return null;
  }
};

const trySetChunkLoadReloadFlag = () => {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) {
      return false;
    }
    window.sessionStorage.setItem(CHUNK_LOAD_RELOAD_KEY, 'true');
    return true;
  } catch (e) {
    return false;
  }
};

const tryClearChunkLoadReloadFlag = () => {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.removeItem(CHUNK_LOAD_RELOAD_KEY);
    }
  } catch (e) {
    // Ignore unavailable sessionStorage (e.g. private mode restrictions).
  }
};

// User friction #9: with no connection, a reload would replace the whole site with the
// browser's own "no internet" page. Say so on the site instead.
const isOffline = () =>
  typeof window !== 'undefined' && !!window.navigator && window.navigator.onLine === false;

// Use ErrorBoyndary to catch ChunkLoadError
// https://reactjs.org/docs/error-boundaries.html
class LoadableComponentErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null, offline: false };
    this.reloadWhenOnline = this.reloadWhenOnline.bind(this);
  }

  static getDerivedStateFromError(error) {
    // Update state so the next render will show the fallback UI.
    return { error, offline: error?.name === 'ChunkLoadError' && isOffline() };
  }

  componentDidCatch(error, info) {
    // User friction #8: any other crash shows a page with a way on (see render) and is logged
    if (error?.name !== 'ChunkLoadError') {
      log.error(error, 'page-crashed', { componentStack: info?.componentStack });
      return;
    }
    // After a deploy, long-lived tabs can request removed chunk files.
    // Reload once so the browser picks up the new HTML/chunk map.
    if (typeof window === 'undefined') {
      return;
    }

    // Offline: wait for the connection, then open the page the person tapped
    if (isOffline()) {
      window.addEventListener('online', this.reloadWhenOnline);
      return;
    }

    const hasReloaded = tryGetChunkLoadReloadFlag();
    if (hasReloaded === true) {
      return;
    }

    // Only reload when we can persist the guard; otherwise the error page is shown.
    if (hasReloaded === false && trySetChunkLoadReloadFlag()) {
      window.location.reload();
    }
  }

  componentDidMount() {
    this.clearReloadFlagWhenHealthy();
  }

  componentWillUnmount() {
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.reloadWhenOnline);
    }
  }

  reloadWhenOnline() {
    window.removeEventListener('online', this.reloadWhenOnline);
    window.location.reload();
  }

  componentDidUpdate(prevProps) {
    // User friction #8: going to another page tries again
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null, offline: false });
      return;
    }
    this.clearReloadFlagWhenHealthy();
  }

  clearReloadFlagWhenHealthy() {
    // Successful render means current chunks work; allow a future deploy to reload once again.
    if (!this.state.error) {
      tryClearChunkLoadReloadFlag();
    }
  }

  render() {
    // User friction #8: before, only a failed download was caught; any other crash left a blank
    // page. Both now show a page that says so, with "Try again" and a way home.
    if (this.state.error) {
      return <LoadableComponentErrorBoundaryPage offline={this.state.offline} />;
    }

    return this.props.children;
  }
}

// LoadableComponentErrorBoundary helps in situations
// where production build changes in the server and
// long-living client app tries to fetch code chunks that don't exist anymore.
// Note: in development mode with Hot Module Reloading (HMR) in use, this causes error loops.
const UseLoadableErrorBoundaryOnlyInProdutionMode = props => {
  const { children, resetKey } = props;
  return appSettings.dev ? (
    children
  ) : (
    <LoadableComponentErrorBoundary resetKey={resetKey}>{children}</LoadableComponentErrorBoundary>
  );
};
export default UseLoadableErrorBoundaryOnlyInProdutionMode;
