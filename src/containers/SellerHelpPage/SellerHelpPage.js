import React from 'react';
import { useSelector } from 'react-redux';

import { useConfiguration } from '../../context/configurationContext';
import { useRouteConfiguration } from '../../context/routeConfigurationContext';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { isScrollingDisabled } from '../../ducks/ui.duck';
import { sealedSettingsOf } from '../../ducks/capeswapSealed.duck';
import { getPolicyLinkProps } from '../../util/heroDropPolicy';
import configHeroDrop from '../../config/configHeroDrop';
import configCapeSwapSellerHelp from '../../config/configCapeSwapSellerHelp';
import configCapeSwapTrust from '../../config/configCapeSwapTrust';
// The same "[words](where)" reading as the Customer Service page (no styles in that file)
import { splitLinks } from '../CustomerServicePage/CustomerServicePage.helpers';
import { useLaunchBasic } from '../../util/capeswapLaunchBasics';
import { useReliability } from '../../util/capeswapSellerReliability';
import configSellerReliability from '../../config/configSellerReliability';
import { swapLines } from '../../util/capeswapLineSwaps';
import { IMPORT_ROUTE, SELL_FORM_ROUTE } from '../../util/capeswapSellLink';
import {
  ID_CHECKED_NAME_ID,
  ID_CHECKED_SENTENCE_ID,
} from '../../components/CapeSwapSellerTrust/SellerTrust';
import SellerProtectionLink from '../../components/CapeSwapSellerProtection/SellerProtectionLink';

import {
  ImportListingsLink,
  Page,
  LayoutSingleColumn,
  NamedLink,
  PolicyPageLink,
  SellLink,
} from '../../components';

import TopbarContainer from '../../containers/TopbarContainer/TopbarContainer';
import FooterContainer from '../../containers/FooterContainer/FooterContainer';

import css from './SellerHelpPage.module.css';

/**
 * One link inside an answer: another question on this page (#id), an email to support, or
 * one of the pages under "links" in configCapeSwapSellerHelp.js. A link that can't be made
 * shows its words as plain text.
 */
const AnswerLink = ({ text, target, links }) => {
  const routeConfiguration = useRouteConfiguration();
  const routeExists = name =>
    Array.isArray(routeConfiguration) && routeConfiguration.some(route => route.name === name);
  if (target.startsWith('#')) {
    return (
      <a className={css.link} href={target}>
        {text}
      </a>
    );
  }
  if (target === 'email') {
    return (
      <a className={css.link} href={`mailto:${configHeroDrop.supportEmail}`}>
        {text}
      </a>
    );
  }
  const link = links?.[target];
  if (link?.policy) {
    const linkProps = getPolicyLinkProps(link.policy);
    return linkProps && routeExists(linkProps.name) ? (
      <PolicyPageLink page={link.policy} className={css.link}>
        {text}
      </PolicyPageLink>
    ) : (
      <>{text}</>
    );
  }
  // The sell form and the eBay import need an account: a visitor gets the public Sell page, or
  // sign up, in their place (util/capeswapSellLink.js)
  if (link?.page === SELL_FORM_ROUTE && routeExists(link.page)) {
    return <SellLink className={css.link}>{text}</SellLink>;
  }
  if (link?.page === IMPORT_ROUTE && routeExists(link.page)) {
    return <ImportListingsLink className={css.link}>{text}</ImportListingsLink>;
  }
  if (link?.page && routeExists(link.page)) {
    return (
      <NamedLink name={link.page} params={link.params} className={css.link}>
        {text}
      </NamedLink>
    );
  }
  return <>{text}</>;
};

const AnswerLine = ({ line, links }) =>
  splitLinks(line).map((part, i) =>
    part.target ? (
      <AnswerLink key={i} text={part.text} target={part.target} links={links} />
    ) : (
      <React.Fragment key={i}>{part.text}</React.Fragment>
    )
  );

const Answer = ({ lines, links }) => {
  const intl = useIntl();
  // Launch basics, Build 3: the ID badge's line is "ID checked" and its one sentence
  const idChecked = useLaunchBasic('idChecked');
  // Launch basics, Build 5: the payout is counted from delivery
  const afterDelivery = useLaunchBasic('payoutAfterDelivery');
  // Seller reliability, Build 5: price help matches on category, cleaned-up title and item number
  const sameItem = useReliability('saleRecords');
  // Sealed item protection: the claim answer with the new rules
  const sealedOn = useSelector(sealedSettingsOf).on === true;
  const swaps = {
    ...(afterDelivery ? configCapeSwapSellerHelp.afterDeliveryLines : {}),
    ...(sameItem ? configCapeSwapSellerHelp.sameItemLines : {}),
    ...(sealedOn ? configCapeSwapSellerHelp.sealedLines : {}),
  };
  const lineOf = item =>
    idChecked && item === configCapeSwapSellerHelp.idBadgeLine
      ? `${intl.formatMessage({ id: ID_CHECKED_NAME_ID })}: ${intl.formatMessage({
          id: ID_CHECKED_SENTENCE_ID,
        })}`
      : swapLines(item, swaps);
  return (lines || []).map((line, i) =>
    Array.isArray(line) ? (
      <ul key={i} className={css.bullets}>
        {line.map((item, j) => (
          <li key={j}>
            <AnswerLine line={lineOf(item)} links={links} />
          </li>
        ))}
      </ul>
    ) : (
      <p key={i} className={css.answerText}>
        <AnswerLine line={lineOf(line)} links={links} />
      </p>
    )
  );
};

/**
 * CapeSwap: Seller help, at /help/sellers (fix #40 of the "50 fixes" job). The questions and
 * answers are in config/configCapeSwapSellerHelp.js: first a list of the questions (each a link
 * to its answer), then every answer, then how to reach support.
 *
 * @component
 * @returns {JSX.Element}
 */
const SellerHelpPage = () => {
  const intl = useIntl();
  const config = useConfiguration();
  const scrollingDisabled = useSelector(state => isScrollingDisabled(state));
  const { questions = [], links } = configCapeSwapSellerHelp;
  const email = configHeroDrop.supportEmail;
  // Launch basics, Build 4: a link to Seller Protection, only while the build is on
  const sellerProtectionOn = useLaunchBasic('sellerProtection');
  // Seller reliability, Build 1: the DRAFT late-shipping lines, only while Build 1 is on
  const lateShippingOn = useReliability('lateShipping');
  const lateLines = configSellerReliability.wording?.lateShipping?.sellerHelp || [];
  const answerOf = q =>
    lateShippingOn && q.id === 'ship-time' ? [...(q.answer || []), ...lateLines] : q.answer;

  const title = intl.formatMessage(
    { id: 'HeroDrop.sellerHelp.pageTitle' },
    { marketplaceName: config.marketplaceName }
  );
  // Trust rebuild 3-1 (decision 8): seller badges in place of the Trusted Seller badge
  const description = intl.formatMessage({
    id:
      configCapeSwapTrust.switches?.retireTrustedSeller === true
        ? 'HeroDrop.sellerHelp.pageDescriptionBadges'
        : 'HeroDrop.sellerHelp.pageDescription',
  });

  return (
    <Page title={title} description={description} scrollingDisabled={scrollingDisabled}>
      <LayoutSingleColumn topbar={<TopbarContainer />} footer={<FooterContainer />}>
        <div className={css.root}>
          <header className={css.header}>
            <h1 className={css.title}>
              <FormattedMessage id="HeroDrop.sellerHelp.title" />
            </h1>
            <p className={css.lead}>
              <FormattedMessage
                id="HeroDrop.sellerHelp.lead"
                values={{ count: `${questions.length}` }}
              />
            </p>
            {sellerProtectionOn ? (
              <p className={css.answerText}>
                <SellerProtectionLink className={css.link}>
                  <FormattedMessage id="HeroDrop.launch.sellerProtection.link" />
                </SellerProtectionLink>
              </p>
            ) : null}
          </header>

          <nav className={css.card} aria-labelledby="seller-help-list">
            <h2 id="seller-help-list" className={css.cardTitle}>
              <FormattedMessage id="HeroDrop.sellerHelp.listTitle" />
            </h2>
            <ol className={css.questionList}>
              {questions.map(q => (
                <li key={q.id}>
                  <a className={css.link} href={`#${q.id}`}>
                    {q.question}
                  </a>
                </li>
              ))}
            </ol>
          </nav>

          <div className={css.card}>
            {questions.map(q => (
              <section key={q.id} className={css.question} aria-labelledby={q.id}>
                <h2 id={q.id} className={css.questionTitle}>
                  {q.question}
                </h2>
                <Answer lines={answerOf(q)} links={links} />
                {/* Seller badges: the progress note only the seller sees on their own profile
                    (Rival Radar fixes, round 1) */}
                {q.id === 'seller-badges' ? (
                  <p className={css.answerText}>
                    <FormattedMessage id="HeroDrop.sellerHelp.badgesPrivateProgress" />
                  </p>
                ) : null}
              </section>
            ))}
          </div>

          <section className={css.contact} aria-labelledby="seller-help-contact">
            <h2 id="seller-help-contact" className={css.cardTitle}>
              <FormattedMessage id="HeroDrop.sellerHelp.contactTitle" />
            </h2>
            <p className={css.answerText}>
              <FormattedMessage id="HeroDrop.sellerHelp.contactText" />
            </p>
            {email ? (
              <a className={css.button} href={`mailto:${email}`}>
                <FormattedMessage id="HeroDrop.customerService.contact.button" />
              </a>
            ) : null}
            <NamedLink name="CustomerServicePage" className={css.link}>
              <FormattedMessage id="HeroDrop.sellerHelp.allHelp" />
            </NamedLink>
          </section>
        </div>
      </LayoutSingleColumn>
    </Page>
  );
};

export default SellerHelpPage;
