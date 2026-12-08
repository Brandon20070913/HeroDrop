import React from 'react';
import classNames from 'classnames';

import { FormattedMessage } from '../../../../util/reactIntl';
import { NamedLink } from '../../../../components';
import { getMoneyPercents } from '../../../../util/capeswapMoney';

import { pickFieldOptions } from '../../PageBuilder.helpers';
import Field, { hasDataInFields } from '../../Field';

import css from './SectionHeroPanel.module.css';

/**
 * HeroDrop: the top of the home page. The section whose ID in Console is "hero" is shown as
 * a cream panel: a small line, the section title as the big title, the section description as
 * the paragraph and the section button (a red pill for a link, the search form for the search option).
 * A link button is followed by the blue "Start selling" link.
 * Beside the panel sits the yellow "Sell" card, which opens the new listing page.
 *
 * The section's background picture and text color from Console are not used here.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className add more style rules in addition to components own css.root
 * @param {string?} props.rootClassName overwrite components own css.root
 * @param {string} props.sectionId id of the section
 * @param {Object?} props.title
 * @param {Object?} props.description
 * @param {Object?} props.callToAction
 * @param {Object} props.options extra options for the section component (e.g. custom fieldComponents)
 * @returns {JSX.Element} the hero row of the home page
 */
const SectionHeroPanel = props => {
  const { sectionId, rootClassName, title, description, callToAction, options } = props;

  // If external mapping has been included for fields
  // E.g. { h1: { component: MyAwesomeHeader } }
  const fieldOptions = pickFieldOptions(options);
  const hasCallToAction = hasDataInFields([callToAction], fieldOptions);
  // Beside a link button (the red pill) the mockup has a second, blue link to the new listing page.
  // It is left out when the section button is the search form.
  const isLinkButton = ['internalButtonLink', 'externalButtonLink'].includes(
    callToAction?.fieldType
  );

  // Note: the "dark theme" class in props.className is left out on purpose.
  // The panel is always cream with dark text.
  return (
    <section id={sectionId} className={classNames(rootClassName || css.root)}>
      <div className={css.content}>
        <div className={css.panel}>
          <span className={css.eyebrow}>
            <FormattedMessage id="HeroDrop.home.eyebrow" />
          </span>
          <Field data={title} className={css.title} options={fieldOptions} />
          <Field data={description} className={css.description} options={fieldOptions} />
          {hasCallToAction ? (
            <div className={css.actions}>
              <Field data={callToAction} className={css.ctaButton} options={fieldOptions} />
              {isLinkButton ? (
                <NamedLink name="NewListingPage" className={css.startLink}>
                  <FormattedMessage id="HeroDrop.home.startSelling" />
                </NamedLink>
              ) : null}
            </div>
          ) : null}
        </div>
        <div className={css.side}>
          <NamedLink name="NewListingPage" className={css.sellCard}>
            <span className={css.sellLabel}>
              <FormattedMessage id="HeroDrop.home.sellCard.label" />
            </span>
            <span className={css.sellTitle}>
              <FormattedMessage id="HeroDrop.home.sellCard.title" />
            </span>
            <span className={css.sellText}>
              {/* CapeSwap money: the seller fee comes from config/configMoney.js */}
              <FormattedMessage
                id="HeroDrop.home.sellCard.text"
                values={{ sellerFee: getMoneyPercents().sellerFee }}
              />
            </span>
          </NamedLink>
        </div>
      </div>
    </section>
  );
};

export default SectionHeroPanel;
