import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { useHistory, useLocation } from 'react-router-dom';
import classNames from 'classnames';

import { useConfiguration } from '../../context/configurationContext';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { isScrollingDisabled } from '../../ducks/ui.duck';
import { useFirst } from '../../util/capeswapFirsts';
import { useMountedBeforePaint } from '../../util/capeswapSafety';
import { hasRepairPartners } from '../../util/capeswapRepair';
import configHeroDrop from '../../config/configHeroDrop';
import configHeroDropHelp from '../../config/configHeroDropHelp';
import { useLaunchBasic } from '../../util/capeswapLaunchBasics';
import { withSwappedAnswers } from '../../util/capeswapLineSwaps';
import { withSwitchQuestions } from '../../util/capeswapHelpQuestions';
import { isBuyingOnIn } from '../../util/capeswapBuying';

import { Page, LayoutSingleColumn, NamedLink, PolicyPageLink } from '../../components';

import TopbarContainer from '../../containers/TopbarContainer/TopbarContainer';
import FooterContainer from '../../containers/FooterContainer/FooterContainer';

import HelpIcon from './HelpIcons';
import HelpSearch from './HelpSearch';
import HelpTopics from './HelpTopics';
import AskCapeSwap from './AskCapeSwap';
import PrioritySupport from './PrioritySupport';
import { questionIdsOf, topicAnchor } from './CustomerServicePage.helpers';

import css from './CustomerServicePage.module.css';

const PAGE_PATH = '/customer-service';

// The address part after "#", e.g. "reset-password"
const idOfHash = hash => {
  try {
    return decodeURIComponent(`${hash || ''}`.replace(/^#/, ''));
  } catch (e) {
    return '';
  }
};

// Moves keyboard focus to a question's button or a topic's title, and scrolls there if asked
const focusOn = (id, scroll) => {
  if (typeof window === 'undefined') {
    return;
  }
  window.setTimeout(() => {
    const place = document.getElementById(id);
    const target =
      document.getElementById(`${id}-button`) || document.getElementById(`${id}-title`);
    if (scroll && place) {
      place.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }
    if (target) {
      target.focus({ preventScroll: true });
    }
  }, 0);
};

// One row of links with a small arrow at the right
const ArrowLink = ({ children, ...linkProps }) => (
  <NamedLink {...linkProps} className={css.arrowLink}>
    <span>{children}</span>
    <HelpIcon name="arrow" size={18} className={css.arrowIcon} />
  </NamedLink>
);

/**
 * The left column of "Suggestions for you": log in, or a greeting and the buyer's orders.
 */
const AccountColumn = ({ isSignedIn, firstName }) => {
  // After logging in or creating an account, the visitor comes back to this page
  const backHere = { state: { from: PAGE_PATH } };

  if (isSignedIn) {
    return (
      <div className={css.accountColumn} data-testid="help-account-signed-in">
        <p className={css.accountTitle}>
          {firstName ? (
            <FormattedMessage
              id="HeroDrop.customerService.account.greeting"
              values={{ firstName }}
            />
          ) : (
            <FormattedMessage id="HeroDrop.customerService.account.greetingNoName" />
          )}
        </p>
        <NamedLink name="InboxPage" params={{ tab: 'orders' }} className={css.wideButton}>
          <FormattedMessage id="HeroDrop.customerService.account.seeOrders" />
        </NamedLink>
      </div>
    );
  }

  return (
    <div className={css.accountColumn} data-testid="help-account-signed-out">
      <p className={css.accountTitle}>
        <FormattedMessage id="HeroDrop.customerService.account.logInText" />
      </p>
      <NamedLink name="LoginPage" to={backHere} className={css.wideButton}>
        <FormattedMessage id="HeroDrop.customerService.account.logIn" />
      </NamedLink>
      <p className={css.accountNote}>
        <FormattedMessage id="HeroDrop.customerService.account.noAccount" />{' '}
        <NamedLink name="SignupPage" to={backHere} className={css.inlineLink}>
          <FormattedMessage id="HeroDrop.customerService.account.createAccount" />
        </NamedLink>
      </p>
    </div>
  );
};

/**
 * HeroDrop: the Customer Service page, at /customer-service.
 *
 * Sections, top to bottom: the trail and title, the search band, "Suggestions for you",
 * "Browse help topics", "Need more help?" with "Other options for you", and "Help topics".
 *
 * Headings, buttons and labels are text keys under "HeroDrop.customerService." in
 * src/translations/en.json. The questions and answers are in src/config/configHeroDropHelp.js.
 *
 * @component
 * @returns {JSX.Element}
 */
const CustomerServicePage = () => {
  const intl = useIntl();
  const config = useConfiguration();
  const location = useLocation();
  const history = useHistory();
  const scrollingDisabled = useSelector(state => isScrollingDisabled(state));
  // The server draws every page signed out, so "Suggestions for you" first shows "Log in" here
  // too, then the visitor's own column once the page runs in the browser. Drawing "Hi Sam" right
  // away made React throw the server's page away and draw it again (errors 418 and 425). The
  // switch lands before the browser paints, so moving here from another page shows no flash.
  const mounted = useMountedBeforePaint();
  const isSignedIn = useSelector(state => !!state.auth?.isAuthenticated) && mounted;
  // User friction 50: no link to the repair page while it would only say "coming soon"
  const repairOn = useFirst('repairDesk') && hasRepairPartners();
  const firstName = useSelector(
    state => state.user?.currentUser?.attributes?.profile?.firstName || null
  );

  const { popular, links } = configHeroDropHelp;
  // Launch basics, Build 5: the payout is counted from delivery
  const afterDelivery = useLaunchBasic('payoutAfterDelivery');
  // Questions about a part of the site with its own switch show only while that switch is on
  // (the first: "How does Price Check work?", Build 5)
  const buyingSwitches = useSelector(state => state.capeswapBuying?.switches);
  // Sealed item protection: the claim answers with the new rules while it is on
  const sealedOn = useSelector(state => state.capeswapSealed?.sealed?.on === true);
  // Anti-swap round 2: the $150 video rule and original photos, on top of the sealed answers
  const antiSwapOn = useSelector(state => state.capeswapSealed?.sealed?.antiSwap === true);
  const topics = useMemo(
    () =>
      withSwitchQuestions(
        withSwappedAnswers(
          afterDelivery
            ? withSwappedAnswers(configHeroDropHelp.topics, configHeroDropHelp.afterDeliveryLines)
            : configHeroDropHelp.topics,
          sealedOn
            ? antiSwapOn
              ? { ...configHeroDropHelp.sealedLines, ...configHeroDropHelp.antiSwapLines }
              : configHeroDropHelp.sealedLines
            : null
        ),
        configHeroDropHelp.switchQuestions,
        id => isBuyingOnIn(buyingSwitches, id)
      ),
    [afterDelivery, buyingSwitches, sealedOn, antiSwapOn]
  );
  const questionIds = useMemo(() => questionIdsOf(topics), [topics]);
  const topicNames = useMemo(
    () =>
      topics.reduce(
        (names, topic) => ({
          ...names,
          [topic.id]: intl.formatMessage({ id: `HeroDrop.customerService.topic.${topic.id}` }),
        }),
        {}
      ),
    [topics, intl]
  );

  const [openIds, setOpenIds] = useState([]);
  const openQuestion = id =>
    setOpenIds(ids => (questionIds.has(id) && !ids.includes(id) ? [...ids, id] : ids));
  const onToggle = id =>
    setOpenIds(ids => (ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]));

  // An address like /customer-service#reset-password opens that question and goes to it.
  // The site itself scrolls to the place when the address changes; on the first visit this
  // page does it, because the answer may not be on the page yet when the site tries.
  const isFirstRun = useRef(true);
  useEffect(() => {
    const id = idOfHash(location.hash);
    const scroll = isFirstRun.current;
    isFirstRun.current = false;
    if (!id) {
      return;
    }
    openQuestion(id);
    focusOn(id, scroll);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.hash]);

  // Follows a link to a question or a topic on this page. When the address already ends with
  // that "#...", it does not change, so the page goes there itself.
  const onJump = (e, id) => {
    openQuestion(id);
    const hash = `#${id}`;
    if (location.hash === hash) {
      if (e) {
        e.preventDefault();
      }
      focusOn(id, true);
    } else if (!e) {
      history.push({ pathname: location.pathname, search: location.search, hash });
    }
  };

  const marketplaceName = config.marketplaceName;
  const title = intl.formatMessage(
    { id: 'HeroDrop.customerService.pageTitle' },
    { marketplaceName }
  );
  const description = intl.formatMessage(
    { id: 'HeroDrop.customerService.pageDescription' },
    { marketplaceName }
  );
  const email = configHeroDrop.supportEmail;
  const half = Math.ceil(popular.length / 2);
  const popularColumns = [popular.slice(0, half), popular.slice(half)];

  return (
    <Page title={title} description={description} scrollingDisabled={scrollingDisabled}>
      <LayoutSingleColumn topbar={<TopbarContainer />} footer={<FooterContainer />}>
        <div className={css.root}>
          {/* 1. The trail and the title */}
          <div className={css.titleBlock}>
            <nav aria-label={intl.formatMessage({ id: 'HeroDrop.customerService.trailLabel' })}>
              <ol className={css.trail}>
                <li>
                  <NamedLink name="LandingPage" className={css.trailLink}>
                    <FormattedMessage id="HeroDrop.customerService.trailHome" />
                  </NamedLink>
                  <span className={css.trailSeparator} aria-hidden="true">
                    ›
                  </span>
                </li>
                <li aria-current="page" className={css.trailCurrent}>
                  <FormattedMessage id="HeroDrop.customerService.title" />
                </li>
              </ol>
            </nav>
            <h1 className={css.title}>
              <FormattedMessage id="HeroDrop.customerService.title" />
            </h1>
          </div>

          {/* 2. The search band */}
          <HelpSearch topics={topics} topicNames={topicNames} onJump={onJump} />

          {/* CapeSwap Ask CapeSwap: the help assistant (the footer's Help link jumps here) */}
          <AskCapeSwap email={email} />

          {/* 3. Suggestions for you */}
          <section className={css.suggestions} aria-labelledby="help-suggestions-title">
            <h2 id="help-suggestions-title" className={css.sectionTitle}>
              <FormattedMessage id="HeroDrop.customerService.suggestions.title" />
            </h2>
            <div className={css.suggestionsGrid}>
              <AccountColumn isSignedIn={isSignedIn} firstName={firstName} />
              {popularColumns.map((column, i) => (
                <ul key={i} className={css.linkList}>
                  {column.map(item => (
                    <li key={item.question}>
                      <ArrowLink
                        name="CustomerServicePage"
                        to={{ hash: `#${item.question}` }}
                        onClick={e => onJump(e, item.question)}
                      >
                        <FormattedMessage id={item.label} />
                      </ArrowLink>
                    </li>
                  ))}
                </ul>
              ))}
            </div>
          </section>

          {/* 4. Browse help topics */}
          <section aria-labelledby="help-browse-title">
            <h2 id="help-browse-title" className={css.sectionTitle}>
              <FormattedMessage id="HeroDrop.customerService.browse.title" />
            </h2>
            <ul className={css.tiles}>
              {topics.map(topic => (
                <li key={topic.id}>
                  <NamedLink
                    name="CustomerServicePage"
                    to={{ hash: `#${topicAnchor(topic.id)}` }}
                    className={css.tile}
                    onClick={e => onJump(e, topicAnchor(topic.id))}
                  >
                    <span className={classNames(css.tileCircle, css[`tint_${topic.id}`])}>
                      <HelpIcon name={topic.id} size={30} />
                    </span>
                    <span className={css.tileLabel}>{topicNames[topic.id]}</span>
                  </NamedLink>
                </li>
              ))}
            </ul>
          </section>

          {/* Trust rebuild 6-3: Priority support, for signed-in Legends only */}
          <PrioritySupport email={email} />

          {/* 5. Need more help? and Other options for you */}
          <div className={css.cards}>
            <section className={css.card} aria-labelledby="help-contact-title">
              <h2 id="help-contact-title" className={css.cardTitle}>
                <FormattedMessage id="HeroDrop.customerService.contact.title" />
              </h2>
              <p className={css.cardText}>
                <FormattedMessage id="HeroDrop.customerService.contact.text" />
              </p>
              <a
                className={css.wideButtonSecondary}
                href={`mailto:${email}`}
                aria-label={intl.formatMessage(
                  { id: 'HeroDrop.customerService.contact.buttonLabel' },
                  { email }
                )}
              >
                <FormattedMessage id="HeroDrop.customerService.contact.button" />
              </a>
              <p className={css.cardSmall}>{email}</p>
            </section>

            <section className={css.card} aria-labelledby="help-options-title">
              <h2 id="help-options-title" className={css.cardTitle}>
                <FormattedMessage id="HeroDrop.customerService.options.title" />
              </h2>
              {/* The orders page asks a signed-out visitor to log in first */}
              <ul className={css.linkList}>
                <li>
                  <ArrowLink name="InboxPage" params={{ tab: 'orders' }}>
                    <FormattedMessage id="HeroDrop.customerService.options.startClaim" />
                  </ArrowLink>
                </li>
                <li>
                  <ArrowLink name="InboxPage" params={{ tab: 'orders' }}>
                    <FormattedMessage id="HeroDrop.customerService.options.notArrived" />
                  </ArrowLink>
                </li>
                <li>
                  <PolicyPageLink page="returns" className={css.arrowLink}>
                    <span>
                      <FormattedMessage id="HeroDrop.customerService.options.returnsRules" />
                    </span>
                    <HelpIcon name="arrow" size={18} className={css.arrowIcon} />
                  </PolicyPageLink>
                </li>
                {/* CapeSwap Seller help (fix #40) and What you can't sell (fix #39) */}
                <li>
                  <ArrowLink name="SellerHelpPage">
                    <FormattedMessage id="HeroDrop.customerService.options.sellerHelp" />
                  </ArrowLink>
                </li>
                <li>
                  <ArrowLink name="ProhibitedItemsPage">
                    <FormattedMessage id="HeroDrop.customerService.options.prohibitedItems" />
                  </ArrowLink>
                </li>
                {/* CapeSwap: how a brand or copyright owner reports a listing */}
                <li>
                  <ArrowLink name="RightsOwnersPage">
                    <FormattedMessage id="HeroDrop.customerService.options.rightsOwners" />
                  </ArrowLink>
                </li>
                {/* CapeSwap Repair Desk (20) */}
                {repairOn ? (
                  <li>
                    <ArrowLink name="RepairPage">
                      <FormattedMessage id="HeroDrop.firsts.repair.link" />
                    </ArrowLink>
                  </li>
                ) : null}
              </ul>
            </section>
          </div>

          {/* 6. Help topics */}
          <section aria-labelledby="help-topics-title">
            <h2 id="help-topics-title" className={css.sectionTitle}>
              <FormattedMessage id="HeroDrop.customerService.topics.title" />
            </h2>
            <HelpTopics
              topics={topics}
              links={links}
              openIds={openIds}
              onToggle={onToggle}
              onJump={onJump}
            />
          </section>
        </div>
      </LayoutSingleColumn>
    </Page>
  );
};

export default CustomerServicePage;
