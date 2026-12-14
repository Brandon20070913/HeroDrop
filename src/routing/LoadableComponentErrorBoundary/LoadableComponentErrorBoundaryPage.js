import React from 'react';
import { FormattedMessage } from '../../util/reactIntl';
import { pathByRouteName } from '../../util/routes';
import { useRouteConfiguration } from '../../context/routeConfigurationContext';

import { InlineTextButton, Logo, Heading, LayoutSingleColumn } from '../../components';

import css from './LoadableComponentErrorBoundary.module.css';

export const LoadableComponentErrorBoundaryPage = props => {
  const { offline = false } = props || {};
  const routeConfiguration = useRouteConfiguration();
  const landingPagePath = pathByRouteName('LandingPage', routeConfiguration);
  const handleOnClick = () => {
    if (typeof window !== 'undefined') {
      window.location = landingPagePath;
    }
  };

  // Reload only with a connection; offline, the browser would show its own error page
  const handleTryAgain = () => {
    if (typeof window !== 'undefined' && window.navigator?.onLine !== false) {
      window.location.reload();
    }
  };

  return (
    <div>
      <LayoutSingleColumn
        topbar={
          <div className={css.topbar}>
            <InlineTextButton onClick={handleOnClick}>
              <Logo className={css.logoMobile} layout="mobile" />
              <Logo className={css.logoDesktop} layout="desktop" />
            </InlineTextButton>
          </div>
        }
        footer={null}
      >
        <div className={css.root}>
          {offline ? (
            // User friction #9: no connection, said plainly, with a way to try again
            <div className={css.content} role="alert">
              <Heading as="h1" rootClassName={css.heading}>
                <FormattedMessage id="HeroDrop.offline.pageHeading" />
              </Heading>
              <p className={css.description}>
                <FormattedMessage id="HeroDrop.offline.pageText" />
              </p>
              <p className={css.description}>
                <InlineTextButton onClick={handleTryAgain}>
                  <FormattedMessage id="HeroDrop.offline.tryAgain" />
                </InlineTextButton>
              </p>
            </div>
          ) : (
            // User friction #8: no "404" (nothing is missing), what to do, and a way home
            <div className={css.content} role="alert">
              <Heading as="h1" rootClassName={css.heading}>
                <FormattedMessage id="HeroDrop.pageError.heading" />
              </Heading>
              <p className={css.description}>
                <FormattedMessage id="HeroDrop.pageError.text" />
              </p>
              <p className={css.description}>
                <InlineTextButton onClick={handleTryAgain}>
                  <FormattedMessage id="HeroDrop.pageError.tryAgain" />
                </InlineTextButton>
              </p>
              <p className={css.description}>
                <InlineTextButton onClick={handleOnClick}>
                  <FormattedMessage id="HeroDrop.pageError.homeLink" />
                </InlineTextButton>
              </p>
            </div>
          )}
        </div>
      </LayoutSingleColumn>
    </div>
  );
};
