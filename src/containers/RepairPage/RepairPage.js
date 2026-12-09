import React from 'react';
import { useSelector } from 'react-redux';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { useFirst } from '../../util/capeswapFirsts';
import { types as sdkTypes } from '../../util/sdkLoader';
import { cleanPartners } from '../../util/capeswapRepair';
import { isScrollingDisabled } from '../../ducks/ui.duck';
import configRepairPartners from '../../config/configRepairPartners';

import { LayoutSingleColumn, Page } from '../../components';
import { useFirstsPrice } from '../../components/CapeSwapFirsts/firstsPrice';
import TopbarContainer from '../TopbarContainer/TopbarContainer';
import FooterContainer from '../FooterContainer/FooterContainer';
import NotFoundPage from '../NotFoundPage/NotFoundPage';

import css from './RepairPage.module.css';

const { Money } = sdkTypes;

/**
 * CapeSwap Repair Desk (20): /repair, "Fix it instead". Repair partners from
 * src/config/configRepairPartners.js: name, what they fix, area or mail-in, starting price,
 * photo and a contact link. It doesn't change any refund rule: an extra option, not a
 * replacement for a refund. "Not found" while switched off.
 *
 * @component
 * @param {Object} props
 * @param {Array<Object>?} props.partners tests: the partners (else the config file's)
 * @returns {JSX.Element}
 */
export const RepairPageComponent = props => {
  const { staticContext, partners: partnersProp } = props;
  const intl = useIntl();
  const isOn = useFirst('repairDesk');
  const scrollingDisabled = useSelector(state => isScrollingDisabled(state));
  const price = useFirstsPrice(intl);

  if (!isOn) {
    return <NotFoundPage staticContext={staticContext} />;
  }
  const partners = cleanPartners(partnersProp || configRepairPartners.partners);
  const email = configRepairPartners.partnersEmail;
  const t = (id, values) => intl.formatMessage({ id: `HeroDrop.firsts.repair.${id}` }, values);

  return (
    <Page title={t('pageTitle')} scrollingDisabled={scrollingDisabled}>
      <LayoutSingleColumn topbar={<TopbarContainer />} footer={<FooterContainer />}>
        <main className={css.root}>
          <header className={css.head}>
            <h1 className={css.title}>{t('title')}</h1>
            <p className={css.independent}>{t('independent')}</p>
            <p className={css.intro}>{t('intro')}</p>
            <p className={css.notRefund}>{t('notRefund')}</p>
          </header>

          {partners.length === 0 ? (
            <p className={css.empty}>
              <FormattedMessage
                id="HeroDrop.firsts.repair.empty"
                values={{
                  email: (
                    <a className={css.emailLink} href={`mailto:${email}`}>
                      {email}
                    </a>
                  ),
                }}
              />
            </p>
          ) : (
            <ul className={css.grid}>
              {partners.map(partner => {
                const where =
                  partner.area && partner.mailIn
                    ? t('areaAndMailIn', { area: partner.area })
                    : partner.area
                    ? partner.area
                    : partner.mailIn
                    ? t('mailIn')
                    : null;
                const isWeb = partner.contact.startsWith('https://');
                return (
                  <li key={partner.id} className={css.card}>
                    {partner.photo ? (
                      <img className={css.photo} src={partner.photo} alt="" loading="lazy" />
                    ) : (
                      <span className={css.noPhoto} aria-hidden="true" />
                    )}
                    <div className={css.cardBody}>
                      <h2 className={css.name}>{partner.name}</h2>
                      <p className={css.fixes}>{partner.fixes}</p>
                      {where ? <p className={css.where}>{where}</p> : null}
                      {partner.startingPriceCents ? (
                        <p className={css.from}>
                          {t('from', {
                            price: price(new Money(partner.startingPriceCents, 'USD')),
                          })}
                        </p>
                      ) : null}
                      <a
                        className={css.contact}
                        href={partner.contact}
                        {...(isWeb ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                        aria-label={t('contactLabel', { name: partner.name })}
                      >
                        {t('contact')}
                      </a>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </main>
      </LayoutSingleColumn>
    </Page>
  );
};

export default RepairPageComponent;
