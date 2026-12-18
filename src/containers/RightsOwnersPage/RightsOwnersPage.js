import React from 'react';
import { useSelector } from 'react-redux';

import { useConfiguration } from '../../context/configurationContext';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { isScrollingDisabled } from '../../ducks/ui.duck';
import configHeroDrop from '../../config/configHeroDrop';
import { agentLines, isEmailAddress } from '../../util/capeswapCopyrightAgentCore';

import { Page, LayoutSingleColumn, NamedLink } from '../../components';

import TopbarContainer from '../../containers/TopbarContainer/TopbarContainer';
import FooterContainer from '../../containers/FooterContainer/FooterContainer';

import css from './RightsOwnersPage.module.css';

// What a report needs, in the order listed (HeroDrop.rightsOwners.send.<id>)
export const SEND_ITEMS = ['name', 'rights', 'links', 'why', 'goodFaith', 'contact'];

// A phone number a "call" link can be made from: digits, with an optional + in front
const telHref = value => {
  const digits = `${value}`.replace(/[^\d+]/g, '');
  return /^\+?\d{7,15}$/.test(digits) ? `tel:${digits}` : null;
};

// One line's value: the email and the phone are links when they can be, the rest is text
const AgentValue = ({ id, value }) => {
  if (id === 'email' && isEmailAddress(value)) {
    return (
      <a className={css.link} href={`mailto:${value}`}>
        {value}
      </a>
    );
  }
  const tel = id === 'phone' ? telHref(value) : null;
  return tel ? (
    <a className={css.link} href={tel}>
      {value}
    </a>
  ) : (
    <>{value}</>
  );
};

/**
 * The copyright agent block: one line per setting that has a value (name, address, phone,
 * email). Nothing at all while every setting is empty.
 *
 * @param {Object} props
 * @param {Object?} props.agent { name, address, phone, email } from the server's settings
 * @returns {JSX.Element|null}
 */
export const CopyrightAgent = ({ agent }) => {
  const lines = agentLines(agent);
  if (lines.length === 0) {
    return null;
  }
  return (
    <section className={css.card} aria-labelledby="rights-owners-agent">
      <div className={css.section}>
        <h2 id="rights-owners-agent" className={css.sectionTitle}>
          <FormattedMessage id="HeroDrop.rightsOwners.agent.title" />
        </h2>
        <p className={css.sectionText}>
          <FormattedMessage id="HeroDrop.rightsOwners.agent.intro" />
        </p>
        <dl className={css.agent}>
          {lines.map(({ id, value }) => (
            <div key={id} className={css.agentLine}>
              <dt className={css.agentLabel}>
                <FormattedMessage id={`HeroDrop.rightsOwners.agent.${id}`} />
              </dt>
              <dd className={css.agentValue}>
                <AgentValue id={id} value={value} />
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
};

/**
 * CapeSwap: the help page for rights owners, at /help/rights-owners. It tells a brand or
 * copyright owner how to report a listing to the support address (configHeroDrop.supportEmail)
 * and shows the copyright agent from the CAPESWAP_COPYRIGHT_AGENT_* settings
 * (src/util/capeswapCopyrightAgentCore.js). The Customer Service page and the "What you can't
 * sell" page link here.
 *
 * The wording waits for the lawyer's review.
 *
 * @component
 * @returns {JSX.Element}
 */
const RightsOwnersPage = () => {
  const intl = useIntl();
  const config = useConfiguration();
  const scrollingDisabled = useSelector(state => isScrollingDisabled(state));
  const agent = useSelector(state => state?.capeswapCopyrightAgent?.agent);
  const email = configHeroDrop.supportEmail;
  const marketplaceName = config.marketplaceName;

  const title = intl.formatMessage({ id: 'HeroDrop.rightsOwners.pageTitle' }, { marketplaceName });
  const description = intl.formatMessage({ id: 'HeroDrop.rightsOwners.pageDescription' });

  return (
    <Page title={title} description={description} scrollingDisabled={scrollingDisabled}>
      <LayoutSingleColumn topbar={<TopbarContainer />} footer={<FooterContainer />}>
        <div className={css.root}>
          <header className={css.header}>
            <h1 className={css.title}>
              <FormattedMessage id="HeroDrop.rightsOwners.title" />
            </h1>
            <p className={css.lead}>
              <FormattedMessage id="HeroDrop.rightsOwners.lead" />
            </p>
          </header>

          <div className={css.card}>
            <section className={css.section} aria-labelledby="rights-owners-who">
              <h2 id="rights-owners-who" className={css.sectionTitle}>
                <FormattedMessage id="HeroDrop.rightsOwners.who.title" />
              </h2>
              <p className={css.sectionText}>
                <FormattedMessage id="HeroDrop.rightsOwners.who.text" />
              </p>
              <p className={css.sectionText}>
                <FormattedMessage
                  id="HeroDrop.rightsOwners.who.orders"
                  values={{
                    link: (
                      <NamedLink name="CustomerServicePage" className={css.link}>
                        <FormattedMessage id="HeroDrop.rightsOwners.who.ordersLink" />
                      </NamedLink>
                    ),
                  }}
                />
              </p>
            </section>

            <section className={css.section} aria-labelledby="rights-owners-send">
              <h2 id="rights-owners-send" className={css.sectionTitle}>
                <FormattedMessage id="HeroDrop.rightsOwners.send.title" />
              </h2>
              <p className={css.sectionText}>
                <FormattedMessage
                  id="HeroDrop.rightsOwners.send.intro"
                  values={{
                    email: (
                      <a className={css.link} href={`mailto:${email}`}>
                        {email}
                      </a>
                    ),
                  }}
                />
              </p>
              <ul className={css.list}>
                {SEND_ITEMS.map(id => (
                  <li key={id} className={css.listItem}>
                    <FormattedMessage id={`HeroDrop.rightsOwners.send.${id}`} />
                  </li>
                ))}
              </ul>
              <p className={css.sectionText}>
                <FormattedMessage
                  id="HeroDrop.rightsOwners.send.terms"
                  values={{
                    link: (
                      <NamedLink name="TermsOfServicePage" className={css.link}>
                        <FormattedMessage id="HeroDrop.rightsOwners.send.termsLink" />
                      </NamedLink>
                    ),
                  }}
                />
              </p>
            </section>

            <section className={css.section} aria-labelledby="rights-owners-next">
              <h2 id="rights-owners-next" className={css.sectionTitle}>
                <FormattedMessage id="HeroDrop.rightsOwners.next.title" />
              </h2>
              <p className={css.sectionText}>
                <FormattedMessage id="HeroDrop.rightsOwners.next.text" />
              </p>
            </section>
          </div>

          <CopyrightAgent agent={agent} />

          <p className={css.help}>
            <FormattedMessage
              id="HeroDrop.rightsOwners.prohibited"
              values={{
                link: (
                  <NamedLink name="ProhibitedItemsPage" className={css.link}>
                    <FormattedMessage id="HeroDrop.rightsOwners.prohibitedLink" />
                  </NamedLink>
                ),
              }}
            />
          </p>
        </div>
      </LayoutSingleColumn>
    </Page>
  );
};

export default RightsOwnersPage;
