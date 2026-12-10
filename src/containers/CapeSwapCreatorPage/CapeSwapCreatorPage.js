import React, { useState } from 'react';
import { useSelector } from 'react-redux';

import configFeatures22 from '../../config/configFeatures22';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { useMounted } from '../../util/capeswapSafety';
import { creatorNumbersOf } from '../../util/capeswapDeals';
import { isScrollingDisabled } from '../../ducks/ui.duck';

import { LayoutSingleColumn, Page } from '../../components';
import { PillButton } from '../../components/CapeSwapOneTap/CapeSwapOneTap';

import TopbarContainer from '../../containers/TopbarContainer/TopbarContainer';
import FooterContainer from '../../containers/FooterContainer/FooterContainer';

import deals from '../../components/CapeSwapDeals/CapeSwapDeals.module.css';
import css from '../CapeSwapShopToolsPage/CapeSwapShopToolsPage.module.css';

const usd = (intl, cents) =>
  intl.formatNumber((cents || 0) / 100, {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
  });

const CodeRow = ({ code }) => {
  const intl = useIntl();
  const [copied, setCopied] = useState(false);
  const copy = () => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(code).then(
        () => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 2500);
        },
        () => {}
      );
    }
  };
  return (
    <li className={deals.listRow}>
      <strong className={deals.codeText}>{code}</strong>
      <PillButton
        variant="secondary"
        small
        onClick={copy}
        aria-label={intl.formatMessage({ id: 'HeroDrop.creator.copyLabel' }, { code })}
      >
        <FormattedMessage id={copied ? 'HeroDrop.invite.copied' : 'HeroDrop.creator.copy'} />
      </PillButton>
    </li>
  );
};

/**
 * CapeSwap Creator codes (22 features, 28): a creator's own page, /creator. It shows their
 * codes, how many completed orders used them and the store credit they earned. Everything is
 * read from the creator's metadata, which only the server writes.
 *
 * The page is for signed-in members. A member without a code is told so. What it shows about
 * the member is drawn after the page has loaded in the browser, because the server draws
 * pages signed out.
 *
 * @component
 * @returns {JSX.Element}
 */
export const CapeSwapCreatorPage = () => {
  const intl = useIntl();
  const mounted = useMounted();
  const scrollingDisabled = useSelector(state => isScrollingDisabled(state));
  const currentUser = useSelector(state => state.user?.currentUser);
  const title = intl.formatMessage({ id: 'HeroDrop.creator.title' });
  const numbers = mounted && currentUser?.id ? creatorNumbersOf(currentUser) : null;
  const isCreator = !!numbers && (numbers.codes.length > 0 || numbers.uses > 0);
  const money = {
    off: usd(intl, configFeatures22.creatorCodeOffCents),
    minOrder: usd(intl, configFeatures22.creatorCodeMinOrderCents),
  };

  return (
    <Page title={title} scrollingDisabled={scrollingDisabled} noIndex>
      <LayoutSingleColumn topbar={<TopbarContainer />} footer={<FooterContainer />}>
        <div className={css.content}>
          <header className={css.header}>
            <h1 className={css.title}>{title}</h1>
            {numbers ? (
              <p className={css.intro}>
                <FormattedMessage
                  id={isCreator ? 'HeroDrop.creator.intro' : 'HeroDrop.creator.none'}
                  values={money}
                />
              </p>
            ) : null}
          </header>

          {isCreator ? (
            <>
              <section className={deals.panel} aria-labelledby="capeswapCreatorCodes">
                <h2 id="capeswapCreatorCodes" className={deals.panelTitle}>
                  <FormattedMessage
                    id="HeroDrop.creator.codesTitle"
                    values={{ count: numbers.codes.length }}
                  />
                </h2>
                {numbers.codes.length > 0 ? (
                  <ul className={deals.list}>
                    {numbers.codes.map(code => (
                      <CodeRow key={code} code={code} />
                    ))}
                  </ul>
                ) : (
                  <p className={deals.text}>
                    <FormattedMessage id="HeroDrop.creator.noCodeNow" />
                  </p>
                )}
              </section>

              <section className={deals.panel} aria-labelledby="capeswapCreatorNumbers">
                <h2 id="capeswapCreatorNumbers" className={deals.panelTitle}>
                  <FormattedMessage id="HeroDrop.creator.numbersTitle" />
                </h2>
                <dl className={deals.stats}>
                  <div className={deals.stat}>
                    <dd className={deals.statValue}>{numbers.uses}</dd>
                    <dt className={deals.statLabel}>
                      <FormattedMessage id="HeroDrop.creator.uses" />
                    </dt>
                  </div>
                  <div className={deals.stat}>
                    <dd className={deals.statValue}>{numbers.pending}</dd>
                    <dt className={deals.statLabel}>
                      <FormattedMessage id="HeroDrop.creator.pending" />
                    </dt>
                  </div>
                  <div className={deals.stat}>
                    <dd className={deals.statValue}>{usd(intl, numbers.creditCents)}</dd>
                    <dt className={deals.statLabel}>
                      <FormattedMessage id="HeroDrop.creator.credit" />
                    </dt>
                  </div>
                </dl>
                <p className={deals.note}>
                  <FormattedMessage id="HeroDrop.creator.creditNote" />
                </p>
              </section>
            </>
          ) : null}
        </div>
      </LayoutSingleColumn>
    </Page>
  );
};

export default CapeSwapCreatorPage;
