import React from 'react';

import configHeroDropGold from '../../../../config/configHeroDropGold';
import { FormattedMessage, useIntl } from '../../../../util/reactIntl';
import { formatMoneyShort } from '../../../../util/currency';
import { types as sdkTypes } from '../../../../util/sdkLoader';
import {
  GOLD_ANCHOR,
  getGoldPercents,
  getGoldPrices,
  isGoldOn,
} from '../../../../util/heroDropGold';
import {
  formatBuyingOpens,
  useBuyingClosed,
  useBuyingOpens,
} from '../../../../util/capeswapLaunchMode';
import { NamedLink, StickerTag } from '../../../../components';

import css from './GoldHomeCard.module.css';

const { Money } = sdkTypes;

/**
 * CapeSwap Gold on the home page (Rival Radar, finding 7): a card beside the Premium panel with
 * the price, what a member gets and that it renews. The numbers come from config/configMoney.js.
 *
 * Gold saves on orders, so it is no use while buying is closed (LAUNCH_MODE sellers_only): then
 * the card says "Opens January 20" and has no join button. Once buying is open, the button opens
 * the Gold card on the membership page, where joining is.
 *
 * @component
 * @param {Object} props
 * @param {string} props.titleId the heading's ID
 * @param {Object?} props.goldConfig the Gold settings. Defaults to config/configHeroDropGold.js
 * @returns {JSX.Element|null} the card, or nothing while Gold is switched off
 */
const GoldHomeCard = props => {
  const { titleId, goldConfig = configHeroDropGold } = props;
  const intl = useIntl();
  const buyingClosed = useBuyingClosed();
  const buyingOpens = useBuyingOpens();
  const { yearlyInCents } = getGoldPrices(goldConfig);

  if (!isGoldOn(goldConfig) || !yearlyInCents) {
    return null;
  }

  const yearly = formatMoneyShort(intl, new Money(yearlyInCents, 'USD'));
  const { gold: percent } = getGoldPercents(goldConfig);
  const opensOn = formatBuyingOpens(intl, buyingOpens);
  const goldPlace = { name: 'PremiumPage', to: { hash: `#${GOLD_ANCHOR}` } };

  return (
    <section className={css.card} aria-labelledby={titleId} data-testid="gold-home-card">
      <StickerTag size="large" className={css.sticker}>
        <span aria-hidden="true">
          <FormattedMessage id="HeroDrop.gold.badge" />
        </span>
      </StickerTag>
      <h2 id={titleId} className={css.title}>
        <FormattedMessage id="HeroDrop.gold.page.title" />
      </h2>
      <p className={css.price}>
        <FormattedMessage id="HeroDrop.gold.home.price" values={{ yearly }} />
      </p>
      <ul className={css.lines}>
        <li>
          <FormattedMessage id="HeroDrop.gold.home.discount" values={{ percent }} />
        </li>
        <li>
          <FormattedMessage id="HeroDrop.gold.home.billed" />
        </li>
        <li>
          <FormattedMessage id="HeroDrop.gold.home.renews" />
        </li>
      </ul>
      {buyingClosed ? (
        <div className={css.action}>
          <p className={css.opens}>
            {opensOn ? (
              <FormattedMessage id="HeroDrop.gold.opensOn" values={{ date: opensOn }} />
            ) : (
              <FormattedMessage id="HeroDrop.gold.opensWithBuyingOnly" />
            )}
          </p>
          <NamedLink {...goldPlace} className={css.textLink}>
            <FormattedMessage id="HeroDrop.gold.home.how" />
          </NamedLink>
        </div>
      ) : (
        <div className={css.action}>
          <NamedLink {...goldPlace} className={css.button}>
            <FormattedMessage id="HeroDrop.gold.home.see" />
          </NamedLink>
        </div>
      )}
    </section>
  );
};

export default GoldHomeCard;
