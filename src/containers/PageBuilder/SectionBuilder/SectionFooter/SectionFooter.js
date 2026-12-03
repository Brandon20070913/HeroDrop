import React from 'react';
import classNames from 'classnames';

import configHeroDrop from '../../../../config/configHeroDrop';
import { FormattedMessage, useIntl } from '../../../../util/reactIntl';
import { sanitizeUrl } from '../../../../util/sanitize';

import { ExternalLink, NamedLink } from '../../../../components';
import { WORDMARK } from '../../../../components/Logo/Logo';

import Field from '../../Field';
import { exposeSocialMediaProps } from '../../Field/Field.helpers';
import BlockBuilder from '../../BlockBuilder';
import { getPlatformName } from '../../Primitives/Link/SocialMediaLink';

import css from './SectionFooter.module.css';

// An address typed into configHeroDrop counts only when it is a full web address
// (it starts with https:// or http://). Anything else is treated as "not set",
// so the footer never shows a link that leads nowhere.
const getOutsideUrl = value => {
  const url = typeof value === 'string' ? value.trim() : '';
  if (!/^https?:\/\/\S+$/i.test(url)) {
    return null;
  }
  const cleanUrl = sanitizeUrl(url);
  return cleanUrl === 'about:blank' ? null : cleanUrl;
};

// One text tile per social link from Console, in Console order.
// A link with a network the site does not know, or without a usable address, is left out.
const getSocialTiles = (socialMediaLinks, redditUrl) => {
  const links = Array.isArray(socialMediaLinks) ? socialMediaLinks : [];
  const tiles = links
    .map(sml => exposeSocialMediaProps(sml?.link || {}))
    .map(({ platform, href }) => ({ name: getPlatformName(platform), href }))
    .filter(({ name, href }) => name && href && href !== 'about:blank');

  const redditHref = getOutsideUrl(redditUrl);
  return redditHref ? [...tiles, { name: 'Reddit', href: redditHref }] : tiles;
};

/**
 * @typedef {Object} SocialMediaLinkConfig
 * @property {'socialMediaLink'} fieldType
 * @property {string} platform
 * @property {string} url
 */

/**
 * @typedef {Object} BlockConfig
 * @property {string} blockId
 * @property {string} blockName
 * @property {'defaultBlock' | 'footerBlock' | 'socialMediaLink'} blockType
 */

/**
 * @typedef {Object} FieldComponentConfig
 * @property {ReactNode} component
 * @property {Function} pickValidProps
 */

/**
 * HeroDrop footer. It has two parts:
 *
 * 1. A red band: "Follow HeroDrop" with one white text tile per social link from Console
 *    (and Reddit, when configHeroDrop.redditUrl is set) on the left, and the newsletter sign-up
 *    on the right. The newsletter side shows only when configHeroDrop.newsletterUrl is set.
 * 2. A gray area: the HERODROP wordmark and the Console slogan, the Console footer content blocks
 *    as link columns, and under a thin line the non-affiliation sentence and the Console
 *    copyright line.
 *
 * The slogan, social links, content blocks and copyright still come from Console > Content > Footer.
 * The "number of columns" setting there is not used: the columns share the row by themselves.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className add more style rules in addition to components own css.root
 * @param {string?} props.rootClassName overwrite components own css.root
 * @param {string} props.sectionId id of the section
 * @param {'footer'} props.sectionType
 * @param {Array<SocialMediaLinkConfig>?} props.socialMediaLinks array of social media link configs
 * @param {Object?} props.slogan
 * @param {Object?} props.copyright
 * @param {Array<BlockConfig>?} props.blocks array of block configs
 * @param {Object} props.options extra options for the section component (e.g. custom fieldComponents)
 * @param {Object<string,FieldComponentConfig>?} props.options.fieldComponents custom fields
 * @param {string?} props.newsletterUrl address of the newsletter sign-up page. Defaults to configHeroDrop.newsletterUrl
 * @param {string?} props.redditUrl address of the Reddit page. Defaults to configHeroDrop.redditUrl
 * @returns {JSX.Element} the site footer
 */
const SectionFooter = props => {
  const intl = useIntl();
  const {
    sectionId,
    className,
    rootClassName,
    socialMediaLinks = [],
    slogan,
    copyright,
    blocks = [],
    options,
    newsletterUrl = configHeroDrop.newsletterUrl,
    redditUrl = configHeroDrop.redditUrl,
  } = props;

  const socialTiles = getSocialTiles(socialMediaLinks, redditUrl);
  const showSocialTiles = socialTiles.length > 0;
  const newsletterHref = getOutsideUrl(newsletterUrl);
  const showBand = showSocialTiles || !!newsletterHref;

  const termsLink = (
    <NamedLink name="TermsOfServicePage" className={css.smallPrintLink}>
      <FormattedMessage id="HeroDrop.footer.termsLink" />
    </NamedLink>
  );
  const privacyLink = (
    <NamedLink name="PrivacyPolicyPage" className={css.smallPrintLink}>
      <FormattedMessage id="HeroDrop.footer.privacyLink" />
    </NamedLink>
  );

  return (
    <footer id={sectionId} className={classNames(rootClassName || css.root, className)}>
      {showBand ? (
        <div className={css.band}>
          <div className={css.bandContent}>
            {showSocialTiles ? (
              <nav
                className={css.follow}
                aria-label={intl.formatMessage({ id: 'HeroDrop.footer.socialLabel' })}
              >
                <span className={css.bandTitle}>
                  <FormattedMessage id="HeroDrop.footer.followTitle" />
                </span>
                <ul className={css.tiles}>
                  {socialTiles.map(({ name, href }, index) => (
                    <li key={`${name}_${index}`}>
                      <ExternalLink className={css.tile} href={href}>
                        {name}
                      </ExternalLink>
                    </li>
                  ))}
                </ul>
              </nav>
            ) : null}
            {newsletterHref ? (
              <div className={css.newsletter}>
                <span className={css.bandTitle}>
                  <FormattedMessage id="HeroDrop.footer.newsletterTitle" />
                </span>
                <ExternalLink className={css.newsletterButton} href={newsletterHref}>
                  <FormattedMessage id="HeroDrop.footer.newsletterButton" />
                </ExternalLink>
                <p className={css.smallPrint}>
                  <FormattedMessage
                    id="HeroDrop.footer.newsletterSmallPrint"
                    values={{ termsLink, privacyLink }}
                  />
                </p>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className={css.content}>
        <div className={css.brand}>
          <span className={css.wordmark}>{WORDMARK}</span>
          <Field data={slogan} className={css.slogan} />
        </div>

        <BlockBuilder
          blocks={blocks}
          sectionId={sectionId}
          options={options}
          className={css.column}
        />

        <div className={css.legal}>
          <p className={css.disclaimer}>
            <FormattedMessage id="HeroDrop.footer.disclaimer" />
          </p>
          <Field data={copyright} className={css.copyright} />
        </div>
      </div>
    </footer>
  );
};

export default SectionFooter;
