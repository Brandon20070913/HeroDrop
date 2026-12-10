import React, { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useHistory, useLocation } from 'react-router-dom';

import { useRouteConfiguration } from '../../context/routeConfigurationContext';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { pathByRouteName } from '../../util/routes';
import { isScrollingDisabled } from '../../ducks/ui.duck';
import { useFeature22 } from '../../util/capeswapFeatures22';
import {
  NO_HEROES,
  clearJustSignedUp,
  heroCount,
  heroesOf,
  saveHeroes,
} from '../../util/capeswapHeroes';

import { LayoutSingleColumn, NamedRedirect, Page, PrimaryButton } from '../../components';
import HeroPicker from '../../components/CapeSwapHeroes/HeroPicker';
import TopbarContainer from '../../containers/TopbarContainer/TopbarContainer';
import FooterContainer from '../../containers/FooterContainer/FooterContainer';

import css from './PickHeroesPage.module.css';

// Only a page of this site is a place to go on to
const isSitePath = path => typeof path === 'string' && /^\/(?!\/)/.test(path);

/**
 * CapeSwap Pick your heroes (22 features, 24): /welcome/heroes, the one optional screen a new
 * member sees right after signing up. Tap favorite universes and characters, then "Save and
 * continue", or "Skip". Either way the member goes on to where they were heading (or to the
 * sign-up page, which shows "check your email" or the home page, as it did before).
 *
 * The picks can be changed later in account settings.
 */
export const PickHeroesPageComponent = () => {
  const intl = useIntl();
  const dispatch = useDispatch();
  const history = useHistory();
  const location = useLocation();
  const routeConfiguration = useRouteConfiguration();
  const isOn = useFeature22('pickHeroes');
  const currentUser = useSelector(state => state.user?.currentUser);
  const scrollingDisabled = useSelector(state => isScrollingDisabled(state));
  const savedKey = JSON.stringify(currentUser?.id ? heroesOf(currentUser) : NO_HEROES);
  const [picks, setPicks] = useState(NO_HEROES);
  const [status, setStatus] = useState('idle'); // idle | saving | failed

  // The screen is offered once: reaching it uses the offer up
  useEffect(() => {
    clearJustSignedUp();
  }, []);
  // A member who comes back to this page starts from what they picked before
  useEffect(() => {
    setPicks(JSON.parse(savedKey));
  }, [savedKey]);

  if (!isOn) {
    return <NamedRedirect name="LandingPage" />;
  }

  const from = location.state?.from;
  const goOn = () =>
    history.replace(isSitePath(from) ? from : pathByRouteName('SignupPage', routeConfiguration));
  const save = () => {
    setStatus('saving');
    dispatch(saveHeroes(picks)).then(ok => {
      if (ok) {
        goOn();
      } else {
        setStatus('failed');
      }
    });
  };
  const title = intl.formatMessage({ id: 'HeroDrop.heroes.page.title' });

  return (
    <Page title={title} scrollingDisabled={scrollingDisabled} noIndex>
      <LayoutSingleColumn topbar={<TopbarContainer />} footer={<FooterContainer />}>
        <div className={css.content}>
          <h1 className={css.title}>{title}</h1>
          <p className={css.intro}>
            <FormattedMessage id="HeroDrop.heroes.page.intro" />
          </p>
          <HeroPicker
            idPrefix="capeswap-pick-heroes"
            value={picks}
            disabled={status === 'saving'}
            onChange={next => {
              setPicks(next);
              setStatus('idle');
            }}
          />
          {status === 'failed' ? (
            <p className={css.error} role="alert">
              <FormattedMessage id="HeroDrop.heroes.saveFailed" />
            </p>
          ) : null}
          <div className={css.actions}>
            <PrimaryButton
              type="button"
              className={css.save}
              onClick={save}
              inProgress={status === 'saving'}
              disabled={status === 'saving' || heroCount(picks) === 0}
            >
              <FormattedMessage id="HeroDrop.heroes.page.save" />
            </PrimaryButton>
            <button
              type="button"
              className={css.skip}
              onClick={goOn}
              disabled={status === 'saving'}
            >
              <FormattedMessage id="HeroDrop.heroes.page.skip" />
            </button>
          </div>
        </div>
      </LayoutSingleColumn>
    </Page>
  );
};

export default PickHeroesPageComponent;
