import React, { useState } from 'react';
import { useSelector } from 'react-redux';
import classNames from 'classnames';

import configHeroDrop from '../../../../config/configHeroDrop';
import configHeroDropFooter from '../../../../config/configHeroDropFooter';
import { useConfiguration } from '../../../../context/configurationContext';
import { useRouteConfiguration } from '../../../../context/routeConfigurationContext';
import { FormattedMessage, useIntl } from '../../../../util/reactIntl';
import { getPolicyLinkProps } from '../../../../util/heroDropPolicy';
import { useAiFeatures } from '../../../../util/capeswapAi';
import { isLaunchBasicOnIn } from '../../../../util/capeswapLaunchBasics';
import { SELL_FORM_ROUTE } from '../../../../util/capeswapSellLink';

import { ExternalLink, LinkedLogo, NamedLink, SellLink } from '../../../../components';

import Field from '../../Field';
import { Link } from '../../Primitives/Link';

import {
  getConsoleGroups,
  getFilterGroups,
  getOutsideUrl,
  getSocialLinks,
  withCurrentYear,
} from './SectionFooter.helpers';

import css from './SectionFooter.module.css';

/**
 * CapeSwap Ask CapeSwap (AI feature 16): "Help" in the bottom row, to the help assistant on the
 * Customer Service page. Shown while the assistant is switched on.
 */
const HelpLinkMaybe = () => {
  const features = useAiFeatures();
  return features.helpAssistant ? (
    <li className={css.legalItem}>
      <NamedLink name="CustomerServicePage" to={{ hash: '#ask' }} className={css.legalLink}>
        <FormattedMessage id="HeroDrop.footer.helpLink" />
      </NamedLink>
    </li>
  ) : null;
};

// The small arrow at the right end of a group's row on a phone
const IconChevron = () => (
  <svg
    className={css.chevron}
    width="16"
    height="16"
    viewBox="0 0 16 16"
    aria-hidden="true"
    focusable="false"
  >
    <path d="M3.5 6l4.5 4.5L12.5 6" />
  </svg>
);

/**
 * One group of links: a heading and a list.
 *
 * On a computer and a tablet the heading is plain text and the list is always shown.
 * On a phone the heading is a button that opens and closes the list. Both headings are in the
 * page; the style file shows the one that fits the screen, so only one is ever seen or read.
 *
 * @param {Object} props
 * @param {string} props.id the group's own name, used in the list's ID
 * @param {string} props.title the heading
 * @param {boolean} props.isOpen whether the list is open on a phone
 * @param {Function} props.onToggle opens or closes the list
 * @param {ReactNode} props.children the links, each in an <li>
 * @returns {JSX.Element} the group
 */
const LinkGroup = props => {
  const { id, title, isOpen, onToggle, children } = props;
  const listId = `footer-links-${id}`;

  return (
    <div className={css.group}>
      <h3 className={css.groupHeading}>
        <span className={css.groupTitle}>{title}</span>
        <button
          type="button"
          className={css.groupToggle}
          aria-expanded={isOpen}
          aria-controls={listId}
          onClick={onToggle}
        >
          <span className={css.groupToggleText}>{title}</span>
          <IconChevron />
        </button>
      </h3>
      <ul id={listId} className={classNames(css.links, { [css.linksOpen]: isOpen })}>
        {children}
      </ul>
    </div>
  );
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
 * HeroDrop footer: one dark block at the bottom of every page.
 *
 * - Left: two rows of link groups.
 *   Row 1 is the owner's footer content blocks from Console, one group per block. Until Console
 *   has blocks that begin with a heading, the starter groups from configHeroDropFooter.js show.
 *   Row 2 is built from the listing settings in Console: Universes, Categories, Condition.
 * - Right: the CAPESWAP sticker, the Console slogan, the social icons (Instagram from Console;
 *   TikTok, YouTube, Reddit and Discord only when their settings in configHeroDrop.socialUrls are
 *   set, see getSocialLinks), and the newsletter button. The newsletter part shows only when
 *   configHeroDrop.newsletterUrl is set.
 * - Bottom: a thin line, then the Console copyright line (its year is always this year),
 *   Privacy Policy, Terms of Service and the non-affiliation sentence.
 *
 * On a phone the right side comes first and each link group is a row that opens and closes.
 *
 * The "number of columns" setting in Console is not used.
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
 * @param {Object?} props.linkLogoToExternalSite where the logo goes, when Console sends it off the site
 * @param {Object} props.options extra options for the section component (e.g. custom fieldComponents)
 * @param {Object<string,FieldComponentConfig>?} props.options.fieldComponents custom fields
 * @param {string?} props.newsletterUrl address of the newsletter sign-up page. Defaults to configHeroDrop.newsletterUrl
 * @param {Object?} props.socialUrls { tiktok, youtube, reddit, discord } addresses. Defaults to configHeroDrop.socialUrls
 * @param {Array<Object>?} props.starterGroups row 1 until Console has its own. Defaults to configHeroDropFooter.starterGroups
 * @returns {JSX.Element} the site footer
 */
const SectionFooter = props => {
  const intl = useIntl();
  const config = useConfiguration();
  const routeConfiguration = useRouteConfiguration();
  // Launch basics: a starter link with "launchBasic" shows only while that build is on
  const launchSwitches = useSelector(state => state?.capeswapLaunchBasics?.switches);
  // Which link groups are open on a phone. They all start closed.
  const [openGroups, setOpenGroups] = useState([]);

  const {
    sectionId,
    className,
    rootClassName,
    socialMediaLinks = [],
    slogan,
    copyright,
    blocks = [],
    linkLogoToExternalSite,
    newsletterUrl = configHeroDrop.newsletterUrl,
    socialUrls = configHeroDrop.socialUrls,
    starterGroups = configHeroDropFooter.starterGroups,
  } = props;

  const toggleGroup = id =>
    setOpenGroups(open => (open.includes(id) ? open.filter(g => g !== id) : [...open, id]));
  const groupProps = group => ({
    id: group.id,
    isOpen: openGroups.includes(group.id),
    onToggle: () => toggleGroup(group.id),
  });

  // Row 1: the owner's groups from Console, or else the starter groups.
  // A starter link to a page the site does not have is left out, and so is a group left empty.
  const consoleGroups = getConsoleGroups(blocks);
  const hasPage = name => (routeConfiguration || []).some(route => route.name === name);
  // A link to a policy page (Fees, Shipping rules, Returns and refunds) gets its page from the
  // policy settings, and is left out while those links are switched off.
  const withPolicyPage = link => {
    if (!link.policy) {
      return link;
    }
    const linkProps = getPolicyLinkProps(link.policy);
    return linkProps ? { ...link, page: linkProps.name, params: linkProps.params } : null;
  };
  const starterGroupsWithPages = (starterGroups || [])
    .map(group => ({
      ...group,
      links: (group.links || [])
        .filter(link => !link.launchBasic || isLaunchBasicOnIn(launchSwitches, link.launchBasic))
        .map(withPolicyPage)
        .filter(link => link && hasPage(link.page)),
    }))
    .filter(group => group.links.length > 0);

  // Row 2: built from the listing settings
  const filterGroups = getFilterGroups(config);
  const canBrowse = hasPage('SearchPage');

  const socialLinks = getSocialLinks(socialMediaLinks, socialUrls);
  const newsletterHref = getOutsideUrl(newsletterUrl);
  const hasCopyright =
    typeof copyright?.content === 'string' && copyright.content.trim().length > 0;

  return (
    <footer id={sectionId} className={classNames(rootClassName || css.root, className)}>
      <div className={css.content}>
        <div className={css.main}>
          <nav
            className={css.groups}
            aria-label={intl.formatMessage({ id: 'HeroDrop.footer.linksLabel' })}
          >
            <div className={css.groupRow}>
              {consoleGroups.length > 0
                ? consoleGroups.map(group => (
                    <LinkGroup key={group.id} {...groupProps(group)} title={group.title}>
                      {group.links.map(link => (
                        <li key={link.key} className={css.linkItem}>
                          <Link href={link.href} rootClassName={css.link}>
                            {link.label}
                          </Link>
                        </li>
                      ))}
                    </LinkGroup>
                  ))
                : starterGroupsWithPages.map(group => (
                    <LinkGroup
                      key={group.id}
                      {...groupProps(group)}
                      title={intl.formatMessage({ id: group.title })}
                    >
                      {group.links.map(link => {
                        // "Start selling" follows the site's sell link rule
                        const PageLink = link.page === SELL_FORM_ROUTE ? SellLink : NamedLink;
                        return (
                          <li key={link.label} className={css.linkItem}>
                            <PageLink
                              name={link.page}
                              params={link.params}
                              to={link.hash ? { hash: `#${link.hash}` } : {}}
                              className={css.link}
                            >
                              <FormattedMessage id={link.label} />
                            </PageLink>
                          </li>
                        );
                      })}
                    </LinkGroup>
                  ))}
            </div>

            {canBrowse && filterGroups.length > 0 ? (
              <div className={css.groupRow}>
                {filterGroups.map(group => (
                  <LinkGroup
                    key={group.id}
                    {...groupProps(group)}
                    title={intl.formatMessage({ id: group.title })}
                  >
                    {group.links.map(link => (
                      <li key={link.key} className={css.linkItem}>
                        <NamedLink
                          name="SearchPage"
                          to={{ search: link.search }}
                          className={css.link}
                        >
                          {link.label}
                        </NamedLink>
                      </li>
                    ))}
                    {group.allLabel ? (
                      <li className={css.linkItem}>
                        <NamedLink name="SearchPage" className={css.link}>
                          <FormattedMessage id={group.allLabel} />
                        </NamedLink>
                      </li>
                    ) : null}
                  </LinkGroup>
                ))}
              </div>
            ) : null}
          </nav>

          <div className={css.brand}>
            <LinkedLogo
              rootClassName={css.logoLink}
              logoClassName={css.logo}
              linkToExternalSite={linkLogoToExternalSite}
            />
            <Field data={slogan} className={css.slogan} />

            {socialLinks.length > 0 ? (
              <nav
                className={css.social}
                aria-label={intl.formatMessage({ id: 'HeroDrop.footer.socialLabel' })}
              >
                <ul className={css.socialLinks}>
                  {socialLinks.map(({ name, Icon, href }, index) => (
                    <li key={`${name}_${index}`}>
                      {/* An icon has no words to read, so the link says where it goes */}
                      <ExternalLink
                        className={css.socialLink}
                        href={href}
                        title={name}
                        aria-label={intl.formatMessage(
                          { id: 'HeroDrop.footer.socialLinkLabel' },
                          { platform: name }
                        )}
                      >
                        <span className={css.socialIcon} aria-hidden="true">
                          <Icon />
                        </span>
                      </ExternalLink>
                    </li>
                  ))}
                </ul>
              </nav>
            ) : null}

            {newsletterHref ? (
              <div className={css.newsletter}>
                <span className={css.newsletterTitle}>
                  <FormattedMessage id="HeroDrop.footer.newsletterTitle" />
                </span>
                <ExternalLink className={css.newsletterButton} href={newsletterHref}>
                  <FormattedMessage id="HeroDrop.footer.newsletterButton" />
                </ExternalLink>
              </div>
            ) : null}
          </div>
        </div>

        <div className={css.legal}>
          <ul className={css.legalRow}>
            <li className={css.legalItem}>
              {hasCopyright ? (
                <Field
                  data={{
                    ...copyright,
                    content: withCurrentYear(copyright.content, new Date().getFullYear()),
                  }}
                  className={css.copyright}
                />
              ) : (
                <span className={css.copyright}>
                  <FormattedMessage
                    id="HeroDrop.footer.copyright"
                    values={{ year: `${new Date().getFullYear()}` }}
                  />
                </span>
              )}
            </li>
            <HelpLinkMaybe />
            <li className={css.legalItem}>
              <NamedLink name="PrivacyPolicyPage" className={css.legalLink}>
                <FormattedMessage id="HeroDrop.footer.privacyLink" />
              </NamedLink>
            </li>
            <li className={css.legalItem}>
              <NamedLink name="TermsOfServicePage" className={css.legalLink}>
                <FormattedMessage id="HeroDrop.footer.termsLink" />
              </NamedLink>
            </li>
          </ul>
          <p className={css.disclaimer}>
            <FormattedMessage id="HeroDrop.footer.disclaimer" />
          </p>
        </div>
      </div>
    </footer>
  );
};

export default SectionFooter;
