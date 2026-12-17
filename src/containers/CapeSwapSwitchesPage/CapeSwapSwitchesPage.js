import React, { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import classNames from 'classnames';

import configBuying from '../../config/configCapeSwapBuying';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { isScrollingDisabled } from '../../ducks/ui.duck';
import { getJson } from '../../util/capeswapOneTap';

import { LayoutSingleColumn, NamedLink, Page } from '../../components';
import { OneTapCard, StatusLine } from '../../components/CapeSwapOneTap/CapeSwapOneTap';

import TopbarContainer from '../../containers/TopbarContainer/TopbarContainer';
import FooterContainer from '../../containers/FooterContainer/FooterContainer';

import css from './CapeSwapSwitchesPage.module.css';

// The purchase process versions the two offer builds run on (shown in "Check by hand")
const PROCESS_OF = {
  offersProcess: configBuying.offers?.processAlias,
  autopayProcess: configBuying.offers?.autopay?.processAlias,
  // Klarna at checkout (CHECKOUT_KLARNA)
  klarnaProcess: configBuying.klarna?.processAlias,
};

// The numbers a build's own sentence names
const dollars = cents => Math.round((cents || 0) / 100).toLocaleString('en-US');
const WHAT_VALUES = {
  checkoutKlarna: {
    low: dollars(configBuying.klarna?.minTotalInCents),
    high: dollars(configBuying.klarna?.maxTotalInCents),
  },
};
// A build that touches payments without changing what a buyer pays has its own sentence
const MONEY_TEXT = {
  checkoutKlarna: 'HeroDrop.switches.moneyKlarna',
};

// Which sentence says where a need stands
const needTextOf = (need, data) => {
  if (need.kind === 'switch') {
    return need.met ? 'HeroDrop.switches.need.switch.met' : 'HeroDrop.switches.need.switch.missing';
  }
  if (need.id === 'emailService' && !need.met && data.emailPracticeRun) {
    return 'HeroDrop.switches.need.emailService.practice';
  }
  return `HeroDrop.switches.need.${need.id}.${need.met ? 'met' : 'missing'}`;
};

/**
 * One switch: its name in plain words, its server setting, on or off, what it does, and
 * whether what it needs is in place.
 */
const SwitchCard = ({ entry, step, data, settingOf }) => {
  const state = !entry.on ? 'off' : entry.working ? 'on' : 'notWorking';
  const titleId = `capeswapSwitch-${entry.id}`;
  return (
    <li className={css.item}>
      <OneTapCard as="article" aria-labelledby={titleId} data-testid={`switch-${entry.id}`}>
        <div className={css.head}>
          <div className={css.names}>
            <p className={css.step}>
              <FormattedMessage id="HeroDrop.switches.step" values={{ number: step }} />
            </p>
            <h2 id={titleId} className={css.name}>
              <FormattedMessage id={`HeroDrop.switches.name.${entry.id}`} />
            </h2>
            <code className={css.setting}>{entry.setting}</code>
          </div>
          <p
            className={classNames(css.state, {
              [css.stateOn]: state === 'on',
              [css.stateOff]: state === 'off',
              [css.stateWarn]: state === 'notWorking',
            })}
            data-testid={`switch-state-${entry.id}`}
          >
            <FormattedMessage id={`HeroDrop.switches.state.${state}`} />
          </p>
        </div>
        <p className={css.what}>
          <FormattedMessage
            id={`HeroDrop.switches.what.${entry.id}`}
            values={WHAT_VALUES[entry.id] || {}}
          />
        </p>
        {entry.needs.length > 0 || entry.byHand.length > 0 || entry.money ? (
          <ul className={css.needs}>
            {entry.needs.map(need => (
              <li
                key={need.id}
                className={classNames(css.need, {
                  [css.needMet]: need.met,
                  [css.needMissing]: !need.met && need.kind !== 'optional',
                })}
              >
                <FormattedMessage
                  id={needTextOf(need, data)}
                  values={{ setting: settingOf(need.id) }}
                />
              </li>
            ))}
            {entry.byHand.map(id => (
              <li key={id} className={css.need}>
                <FormattedMessage
                  id={`HeroDrop.switches.byHand.${id}`}
                  values={{ alias: PROCESS_OF[id] || '' }}
                />
              </li>
            ))}
            {entry.id === 'offers' && Number.isInteger(data.lowestOfferPercent) ? (
              <li className={css.need}>
                <FormattedMessage
                  id="HeroDrop.switches.lowestOffer"
                  values={{ percent: data.lowestOfferPercent }}
                />
              </li>
            ) : null}
            {entry.money ? (
              <li className={classNames(css.need, css.money)}>
                <FormattedMessage id={MONEY_TEXT[entry.id] || 'HeroDrop.switches.money'} />
              </li>
            ) : null}
          </ul>
        ) : null}
      </OneTapCard>
    </li>
  );
};

/**
 * CapeSwap "best checkout, price check, offers, alerts", Build 8: the owner's switches page
 * (/admin/switches). Each build's switch, whether it is on, and whether what it needs is in
 * place, in the order to switch them on.
 *
 * Only for the user IDs in the server's ADMIN_USER_IDS: the server checks it for every request,
 * so this page shows nothing to anyone else. It only shows. Switches are changed on Render.
 *
 * @component
 * @returns {JSX.Element}
 */
const CapeSwapSwitchesPage = () => {
  const intl = useIntl();
  const scrollingDisabled = useSelector(state => isScrollingDisabled(state));
  const [data, setData] = useState({ loading: true });

  useEffect(() => {
    let live = true;
    getJson('/api/capeswap/admin/switches').then(result => {
      if (live) {
        setData({ loading: false, ...result });
      }
    });
    return () => {
      live = false;
    };
  }, []);

  const title = intl.formatMessage({ id: 'HeroDrop.switches.pageTitle' });
  const switches = Array.isArray(data.switches) ? data.switches : [];
  const settingOf = id => switches.find(s => s.id === id)?.setting || id;

  let body;
  if (data.loading) {
    body = <StatusLine>{intl.formatMessage({ id: 'HeroDrop.review.loading' })}</StatusLine>;
  } else if (data.status === 401 || data.status === 403 || data.ok === false) {
    body = (
      <OneTapCard tone="tile" className={css.howCard}>
        <p className={css.notAllowed}>
          <FormattedMessage
            id={
              data.status === 401 || data.status === 403
                ? 'HeroDrop.review.notAllowed'
                : 'HeroDrop.switches.failed'
            }
          />
        </p>
      </OneTapCard>
    );
  } else {
    body = (
      <>
        <OneTapCard tone="cream" className={css.howCard}>
          <p className={css.how}>
            <FormattedMessage id="HeroDrop.switches.how" />
          </p>
        </OneTapCard>
        <ol className={css.list}>
          {switches.map((entry, index) => (
            <SwitchCard
              key={entry.id}
              entry={entry}
              step={index + 1}
              data={data}
              settingOf={settingOf}
            />
          ))}
        </ol>
        <p className={css.back}>
          <NamedLink name="CapeSwapAdminPage" className={css.link}>
            <FormattedMessage id="HeroDrop.switches.back" />
          </NamedLink>
        </p>
      </>
    );
  }

  return (
    <Page title={title} scrollingDisabled={scrollingDisabled} noIndex>
      <LayoutSingleColumn topbar={<TopbarContainer />} footer={<FooterContainer />}>
        <div className={css.content}>
          <header className={css.header}>
            <h1 className={css.title}>
              <FormattedMessage id="HeroDrop.switches.title" />
            </h1>
            <p className={css.intro}>
              <FormattedMessage id="HeroDrop.switches.intro" />
            </p>
          </header>
          {body}
        </div>
      </LayoutSingleColumn>
    </Page>
  );
};

export default CapeSwapSwitchesPage;
