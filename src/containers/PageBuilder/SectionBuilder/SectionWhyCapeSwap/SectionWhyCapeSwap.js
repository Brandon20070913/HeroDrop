import React from 'react';
import { useSelector } from 'react-redux';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../../../util/reactIntl';
import { isSiteLink } from '../../../../util/capeswapHomeSections';
import { usePremiumSettings } from '../../../../util/capeswapRewards';
import configHomeSections from '../../../../config/configHomeSections';
import { PERK_GUARANTEE, PERK_SHIPPING, perksToShow } from '../../../../util/capeswapPerks';
import { useLaunchBasic } from '../../../../util/capeswapLaunchBasics';
import { sealedSettingsOf } from '../../../../ducks/capeswapSealed.duck';
import { NamedLink, PolicyPageLink } from '../../../../components';
import PerkIcon from '../../../../components/PerkIcon/PerkIcon';

import { HomeHeading, SeeAllButton, homeSectionCss } from '../HomeSectionParts/HomeSectionParts';
import css from './SectionWhyCapeSwap.module.css';
import SellerProtectionBand from '../../../../components/CapeSwapAntiSwap/SellerProtectionBand';

const DEFAULT_PERKS_PAGE = '/why-capeswap';

// The home page's own words for a perk, in place of the perks page's (Rival Radar)
const HOME_TEXT = 'HeroDrop.homeSections.whyCapeSwap.perk';

/**
 * CapeSwap Why Collectors Pick CapeSwap: four perks with line icons, and a red
 * "SEE ALL THE PERKS" button (to the right on wide screens, under the perks on phones).
 *
 * The perks and their numbers are in util/capeswapPerks.js; their words are text keys under
 * "HeroDrop.perks.". The button's address is in config/configHomeSections.js.
 *
 * Two cards have words of their own here (text keys "HeroDrop.homeSections.whyCapeSwap.perk."):
 *   - CapeSwap Guarantee (finding 11): what a buyer gets, that sellers are protected too, and
 *     links to what a claim needs and to Seller Protection. The rules themselves (the unboxing
 *     video for sealed items) are on those pages, on sealed listings and at checkout.
 *   - Tracked shipping (finding 7): "US shipping only", while US-only shipping is on.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.sectionId the section's id
 * @param {string?} props.className more style rules
 * @returns {JSX.Element|null}
 */
const SectionWhyCapeSwap = props => {
  const { sectionId = 'why-capeswap', className } = props;
  const intl = useIntl();
  // CapeSwap Rewards (new 12, 12): the rewards perk shows while the Rewards switch is on
  const premiumSettings = usePremiumSettings();
  // US-only shipping: launch basics Build 1, or the anti-swap rules, which need it too
  const usOnlyBasic = useLaunchBasic('usOnly');
  const usOnly = useSelector(sealedSettingsOf).antiSwap === true || usOnlyBasic;
  const sellerProtectionOn = useLaunchBasic('sellerProtection');

  if (configHomeSections.sections?.whyCapeSwap === false) {
    return null;
  }

  const perks = perksToShow(premiumSettings);
  const link = configHomeSections.whyCapeSwap?.perksPageLink;
  const perksPageLink = isSiteLink(link) ? link : DEFAULT_PERKS_PAGE;
  const titleId = `${sectionId}-title`;
  const homeTextOf = perk =>
    perk.id === PERK_GUARANTEE
      ? `${HOME_TEXT}.guarantee`
      : perk.id === PERK_SHIPPING && usOnly
      ? `${HOME_TEXT}.shippingUsOnly`
      : `HeroDrop.perks.${perk.textKey || perk.id}.text`;

  return (
    <section
      id={sectionId}
      className={classNames(homeSectionCss.section, className)}
      aria-labelledby={titleId}
    >
      <div className={homeSectionCss.content}>
        <HomeHeading
          titleId={titleId}
          title={<FormattedMessage id="HeroDrop.homeSections.whyCapeSwap.title" />}
          subtitle={<FormattedMessage id="HeroDrop.homeSections.whyCapeSwap.subtitle" />}
        />
        <div className={css.layout}>
          <ul className={css.perks} role="list">
            {perks.map(perk => (
              <li key={perk.id} className={css.perk}>
                <span className={classNames(css.iconCircle, css[`tint_${perk.id}`])}>
                  <PerkIcon name={perk.id} size={28} />
                </span>
                <span className={css.words}>
                  <h3 className={css.perkTitle}>
                    <FormattedMessage id={`HeroDrop.perks.${perk.textKey || perk.id}.title`} />
                  </h3>
                  <p className={css.perkText}>
                    <FormattedMessage id={homeTextOf(perk)} values={perk.values} />
                  </p>
                  {perk.id === PERK_GUARANTEE ? (
                    <span className={css.perkLinks}>
                      <PolicyPageLink page="returns" className={css.perkLink}>
                        <FormattedMessage id={`${HOME_TEXT}.claimNeeds`} />
                      </PolicyPageLink>
                      {sellerProtectionOn ? (
                        <NamedLink name="SellerProtectionPage" className={css.perkLink}>
                          <FormattedMessage id={`${HOME_TEXT}.sellerProtection`} />
                        </NamedLink>
                      ) : null}
                    </span>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
          <SeeAllButton
            className={css.buttonRow}
            to={perksPageLink}
            ariaLabel={intl.formatMessage({ id: 'HeroDrop.homeSections.whyCapeSwap.buttonLabel' })}
          >
            <FormattedMessage id="HeroDrop.homeSections.whyCapeSwap.button" />
          </SeeAllButton>
        </div>
        {/* Anti-swap round 2, gap 5: Seller Protection next to the perks (ANTI_SWAP_PLUS) */}
        <SellerProtectionBand className={css.sellerBand} headingId={`${sectionId}-sellers`} />
      </div>
    </section>
  );
};

export default SectionWhyCapeSwap;
