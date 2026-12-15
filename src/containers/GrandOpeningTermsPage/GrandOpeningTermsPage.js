import React from 'react';
import { useSelector } from 'react-redux';

import { useConfiguration } from '../../context/configurationContext';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { formatMoneyShort } from '../../util/currency';
import { types as sdkTypes } from '../../util/sdkLoader';
import { isScrollingDisabled } from '../../ducks/ui.duck';
import {
  formatPromoEndDate,
  getPromo,
  getPromoState,
  rememberPromoCode,
} from '../../util/heroDropPromo';

import { Page, LayoutSingleColumn, NamedLink } from '../../components';

import TopbarContainer from '../../containers/TopbarContainer/TopbarContainer';
import FooterContainer from '../../containers/FooterContainer/FooterContainer';

import css from './GrandOpeningTermsPage.module.css';

const { Money } = sdkTypes;

/**
 * CapeSwap: the grand opening offer's terms, at /grand-opening-terms (fix #6 of the "50 fixes"
 * job). Every mention of the offer links here.
 *
 * Every number and date comes from config/configMoney.js (through config/heroDropPromo.js), so
 * the page always says what checkout really does: the percent, the most one order can save and
 * the last day. The Gold line shows only while Gold is switched on.
 *
 * After the last day the page stays, with a line that says the offer has ended.
 *
 * Words: text keys under "HeroDrop.grandOpeningTerms." in src/translations/en.json.
 *
 * @component
 * @returns {JSX.Element}
 */
const GrandOpeningTermsPage = () => {
  const intl = useIntl();
  const config = useConfiguration();
  const scrollingDisabled = useSelector(state => isScrollingDisabled(state));

  const { code, percentOff, maxDiscountInCents } = getPromo();
  const max = formatMoneyShort(intl, new Money(maxDiscountInCents || 0, config.currency));
  const endDate = formatPromoEndDate(intl);
  const state = getPromoState();
  const values = { percent: percentOff, max, endDate, code };

  const marketplaceName = config.marketplaceName;
  const title = intl.formatMessage(
    { id: 'HeroDrop.grandOpeningTerms.pageTitle' },
    { marketplaceName }
  );
  const description = intl.formatMessage(
    { id: 'HeroDrop.grandOpeningTerms.pageDescription' },
    values
  );

  const terms = [
    'firstPurchase',
    'onePerBuyer',
    'amount',
    // User friction Q6: one discount per order, naming every kind (the server's rule), whether
    // or not Gold is on
    'oneDiscount',
    ...(endDate ? ['endDate'] : []),
    'code',
  ];

  return (
    <Page title={title} description={description} scrollingDisabled={scrollingDisabled}>
      <LayoutSingleColumn topbar={<TopbarContainer />} footer={<FooterContainer />}>
        <div className={css.root}>
          <header className={css.header}>
            <h1 className={css.title}>
              <FormattedMessage id="HeroDrop.grandOpeningTerms.title" />
            </h1>
            <p className={css.lead}>
              <FormattedMessage id="HeroDrop.grandOpeningTerms.lead" values={values} />
            </p>
            {state === 'on' ? null : (
              <p className={css.ended} role="note">
                <FormattedMessage
                  id={
                    state === 'ended' && endDate
                      ? 'HeroDrop.grandOpeningTerms.ended'
                      : 'HeroDrop.grandOpeningTerms.off'
                  }
                  values={values}
                />
              </p>
            )}
          </header>

          <section className={css.card} aria-labelledby="grand-opening-terms-list">
            <h2 id="grand-opening-terms-list" className={css.cardTitle}>
              <FormattedMessage id="HeroDrop.grandOpeningTerms.termsTitle" />
            </h2>
            <ul className={css.terms} aria-labelledby="grand-opening-terms-list">
              {terms.map(term => (
                <li key={term} className={css.term}>
                  <FormattedMessage
                    id={`HeroDrop.grandOpeningTerms.term.${term}`}
                    values={values}
                  />
                </li>
              ))}
            </ul>
          </section>

          {state === 'on' ? (
            <NamedLink name="SearchPage" className={css.button} onClick={() => rememberPromoCode()}>
              <FormattedMessage id="HeroDrop.promo.shopNow" />
            </NamedLink>
          ) : null}
        </div>
      </LayoutSingleColumn>
    </Page>
  );
};

export default GrandOpeningTermsPage;
