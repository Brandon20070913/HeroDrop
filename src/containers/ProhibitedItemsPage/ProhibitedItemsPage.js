import React from 'react';
import { useSelector } from 'react-redux';

import { useConfiguration } from '../../context/configurationContext';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { isScrollingDisabled } from '../../ducks/ui.duck';
import configCapeSwapProhibited from '../../config/configCapeSwapProhibited';

import { Page, LayoutSingleColumn, NamedLink } from '../../components';

import TopbarContainer from '../../containers/TopbarContainer/TopbarContainer';
import FooterContainer from '../../containers/FooterContainer/FooterContainer';

import css from './ProhibitedItemsPage.module.css';

const sectionKey = (id, part) => `HeroDrop.prohibitedItems.section.${id}.${part}`;

/**
 * The sections to show: ids from the config that have a heading in the words file.
 */
export const prohibitedSections = (intl, config = configCapeSwapProhibited) =>
  (Array.isArray(config?.sections) ? config.sections : []).filter(
    id => typeof id === 'string' && !!intl.messages?.[sectionKey(id, 'title')]
  );

/**
 * CapeSwap: "What you can't sell", at /prohibited-items (fix #39 of the "50 fixes" job).
 *
 * Built from config/configCapeSwapProhibited.js: one heading per group, in that order, each
 * with its short text. The listing editor's first step, the Customer Service page and Seller
 * help link here; it links on to the rights-owner help page (RightsOwnersPage).
 *
 * @component
 * @returns {JSX.Element}
 */
const ProhibitedItemsPage = () => {
  const intl = useIntl();
  const config = useConfiguration();
  const scrollingDisabled = useSelector(state => isScrollingDisabled(state));
  const marketplaceName = config.marketplaceName;
  const sections = prohibitedSections(intl);

  const title = intl.formatMessage(
    { id: 'HeroDrop.prohibitedItems.pageTitle' },
    { marketplaceName }
  );
  const description = intl.formatMessage({ id: 'HeroDrop.prohibitedItems.pageDescription' });

  return (
    <Page title={title} description={description} scrollingDisabled={scrollingDisabled}>
      <LayoutSingleColumn topbar={<TopbarContainer />} footer={<FooterContainer />}>
        <div className={css.root}>
          <header className={css.header}>
            <h1 className={css.title}>
              <FormattedMessage id="HeroDrop.prohibitedItems.title" />
            </h1>
            <p className={css.lead}>
              <FormattedMessage id="HeroDrop.prohibitedItems.lead" />
            </p>
          </header>
          <div className={css.card}>
            {sections.map(id => {
              const text = intl.messages?.[sectionKey(id, 'text')];
              return (
                <section key={id} className={css.section} aria-labelledby={`prohibited-${id}`}>
                  <h2 id={`prohibited-${id}`} className={css.sectionTitle}>
                    <FormattedMessage id={sectionKey(id, 'title')} />
                  </h2>
                  {text ? (
                    <p className={css.sectionText}>
                      <FormattedMessage id={sectionKey(id, 'text')} />
                    </p>
                  ) : null}
                </section>
              );
            })}
          </div>
          <div className={css.helpLines}>
            <p className={css.help}>
              <FormattedMessage
                id="HeroDrop.prohibitedItems.questions"
                values={{
                  link: (
                    <NamedLink name="CustomerServicePage" className={css.link}>
                      <FormattedMessage id="HeroDrop.prohibitedItems.questionsLink" />
                    </NamedLink>
                  ),
                }}
              />
            </p>
            {/* Brand and copyright owners: how to report a listing */}
            <p className={css.help}>
              <FormattedMessage
                id="HeroDrop.prohibitedItems.rightsOwners"
                values={{
                  link: (
                    <NamedLink name="RightsOwnersPage" className={css.link}>
                      <FormattedMessage id="HeroDrop.prohibitedItems.rightsOwnersLink" />
                    </NamedLink>
                  ),
                }}
              />
            </p>
          </div>
        </div>
      </LayoutSingleColumn>
    </Page>
  );
};

export default ProhibitedItemsPage;
