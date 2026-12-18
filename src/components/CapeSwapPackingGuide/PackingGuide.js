import React, { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { postJson } from '../../util/capeswapOneTap';
import { useAiFeatures } from '../../util/capeswapAi';
import { shopOf } from '../../util/capeswapShop';
import { needsSignature } from '../../util/capeswapShipping';
import { packingKind, packingSteps, shipDaysFor } from '../../util/capeswapPackingCore';
import { getPolicyLinkProps, POLICY_SHIPPING } from '../../util/heroDropPolicy';
import NamedLink from '../NamedLink/NamedLink';
import {
  OneTapCard,
  LinkButton,
  AiLabel,
  styles as oneTap,
} from '../CapeSwapOneTap/CapeSwapOneTap';

import css from './PackingGuide.module.css';

/**
 * The steps and the AI tips.
 */
const Steps = ({ listing, shipDays }) => {
  const [tips, setTips] = useState(null);
  const { title = '', publicData = {}, price } = listing?.attributes || {};
  const kind = packingKind(publicData, title);
  const steps = packingSteps(kind, {
    signatureAndInsurance: needsSignature(price),
    promisedShipDays: shipDays,
  });
  const rulesLink = getPolicyLinkProps(POLICY_SHIPPING);
  const listingId = listing?.id?.uuid;

  useEffect(() => {
    let active = true;
    if (listingId) {
      postJson('/api/ai/packing-tips', { listingId }).then(data => {
        if (active && data && data.ok && Array.isArray(data.tips)) {
          setTips(data.tips);
        }
      });
    }
    return () => {
      active = false;
    };
  }, [listingId]);

  return (
    <div className={css.steps}>
      <ol className={css.list}>
        {steps.map(step => (
          <li key={step.id} className={css.step}>
            <FormattedMessage
              id={`HeroDrop.packing.step.${step.id}`}
              values={{ days: shipDaysFor(shipDays) }}
            />
            {step.rule ? (
              <span className={css.ruleTag}>
                <FormattedMessage id="HeroDrop.packing.ruleTag" />
              </span>
            ) : null}
          </li>
        ))}
      </ol>
      {tips && tips.length > 0 ? (
        <div className={css.tips}>
          <p className={css.tipsTitle}>
            <AiLabel>
              <FormattedMessage id="HeroDrop.oneTap.aiLabel" />
            </AiLabel>{' '}
            <FormattedMessage id="HeroDrop.packing.tipsTitle" />
          </p>
          <ul className={css.tipList}>
            {tips.map(tip => (
              <li key={tip}>{tip}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {rulesLink ? (
        <NamedLink {...rulesLink} className={css.rulesLink}>
          <FormattedMessage id="HeroDrop.packing.rulesLink" />
        </NamedLink>
      ) : null}
    </div>
  );
};

/**
 * CapeSwap feature 11, How to pack this: short packing steps from CapeSwap's shipping rules,
 * with tips for the item from the AI when it is available.
 *
 *   variant 'link'  a "How to pack this" link that opens the steps (listing editor)
 *   variant 'card'  a "Ready to ship?" card (the seller's order page after a sale)
 *
 * @param {Object} props
 * @param {Object} props.listing the listing (own listing, or the item of a sale)
 * @param {'link'|'card'} props.variant
 * Shows only while AI_PACKING_GUIDE_ENABLED is on.
 */
const PackingGuide = ({ listing, variant = 'link' }) => {
  const intl = useIntl();
  const currentUser = useSelector(state => state.user?.currentUser);
  const shipDays = shopOf(currentUser)?.shipDays;
  const [open, setOpen] = useState(false);
  const aiFeatures = useAiFeatures();

  // Shows only while AI_PACKING_GUIDE_ENABLED is on. The steps need no AI; the tips do.
  if (!aiFeatures.packingGuide || !listing?.id) {
    return null;
  }
  if (variant === 'card') {
    return (
      <OneTapCard
        tone="cream"
        className={css.card}
        title={intl.formatMessage({ id: 'HeroDrop.packing.readyTitle' })}
        intro={intl.formatMessage({ id: 'HeroDrop.packing.readyIntro' })}
      >
        <Steps listing={listing} shipDays={shipDays} />
      </OneTapCard>
    );
  }
  return (
    <div className={css.linkWrap}>
      <LinkButton type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        <FormattedMessage id={open ? 'HeroDrop.packing.hide' : 'HeroDrop.packing.link'} />
      </LinkButton>
      {open ? (
        <div className={css.panel}>
          <p className={oneTap.cardTitle}>
            <FormattedMessage id="HeroDrop.packing.title" />
          </p>
          <Steps listing={listing} shipDays={shipDays} />
        </div>
      ) : null}
    </div>
  );
};

export default PackingGuide;
