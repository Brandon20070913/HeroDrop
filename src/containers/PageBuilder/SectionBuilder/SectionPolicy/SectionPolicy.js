import React from 'react';
import classNames from 'classnames';

import { FormattedMessage } from '../../../../util/reactIntl';

import { pickFieldOptions } from '../../PageBuilder.helpers';
import Field, { hasDataInFields, getMarkdownComponents } from '../../Field';
import { exposeContentString } from '../../Field/Field.helpers';
import BlockBuilder from '../../BlockBuilder';
import renderMarkdown from '../../markdownProcessor';
import { Link } from '../../Primitives/Link';
import linkCss from '../../Primitives/Link/Link.module.css';

import SectionContainer from '../SectionContainer';
import articleCss from '../SectionArticle/SectionArticle.module.css';
import { getPolicyParts, SUMMARY_BLOCK_ID } from './SectionPolicy.helpers';
import css from './SectionPolicy.module.css';

/**
 * A link inside a policy page's text. An email link ("mailto:") opens the visitor's mail
 * program in place, without opening an empty browser tab first. Every other link is the
 * normal link of Console text.
 */
const PolicyLink = props => {
  const { href, children, title } = props;
  if (typeof href === 'string' && /^mailto:/i.test(href) && children) {
    return (
      <a className={linkCss.link} href={href} title={title}>
        {children}
      </a>
    );
  }
  return <Link {...props} />;
};

/**
 * A policy page's text. It is Console text like any other, with two additions: the headings
 * that start a section get the anchor the "On this page" list jumps to, and email links
 * open in place.
 */
const PolicyMarkdown = props => {
  const { content, components, headingTag, headingIdsByText } = props;
  const ids = headingIdsByText?.[content] || [];
  return renderMarkdown(content, components, { headingIds: { tagName: headingTag, ids } });
};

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
 * HeroDrop: the look of a policy page (Fees, Shipping rules, Returns and refunds).
 *
 * In Console it is an "Article" section with the anchor link ID "policy". The words all come
 * from Console. From top to bottom the section shows:
 * - the section's title (the page title) and its description (the "Last updated" line),
 * - the block with the anchor link ID "short-version" as a summary box,
 * - an "On this page" list of jump links, built from the headings of the text,
 * - every other block as the page's text, with tables that scroll sideways on a phone.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className add more style rules in addition to components own css.root
 * @param {string?} props.rootClassName overwrite components own css.root
 * @param {Object} props.defaultClasses
 * @param {string} props.defaultClasses.blockContainer
 * @param {string} props.defaultClasses.ctaButton
 * @param {string} props.sectionId id of the section
 * @param {'article'} props.sectionType
 * @param {Object?} props.title
 * @param {Object?} props.description
 * @param {Object?} props.appearance
 * @param {Object?} props.callToAction
 * @param {Array<BlockConfig>?} props.blocks array of block configs
 * @param {boolean?} props.isInsideContainer
 * @param {Object} props.options extra options for the section component (e.g. custom fieldComponents)
 * @param {Object<string,FieldComponentConfig>?} props.options.fieldComponents custom fields
 * @returns {JSX.Element} the policy page
 */
const SectionPolicy = props => {
  const {
    sectionId,
    className,
    rootClassName,
    defaultClasses = {},
    title,
    description,
    appearance,
    callToAction,
    blocks = [],
    isInsideContainer = false,
    options,
  } = props;

  const fieldOptions = pickFieldOptions(options);
  const hasHeaderFields = hasDataInFields([title, description, callToAction], fieldOptions);

  const { summaryBlock, bodyBlocks, jumpLinks, headingTag, headingIdsByText } = getPolicyParts(
    blocks,
    sectionId
  );
  const hasSummary =
    !!summaryBlock && hasDataInFields([summaryBlock.title, summaryBlock.text], fieldOptions);
  // One heading needs no list
  const hasJumpLinks = jumpLinks.length > 1;
  const hasBody = bodyBlocks.length > 0;
  const jumpTitleId = `${sectionId}-on-this-page`;

  // The text of the page is drawn with the policy additions (see PolicyMarkdown)
  const bodyOptions = {
    ...options,
    fieldComponents: {
      ...(options?.fieldComponents || {}),
      markdown: {
        component: PolicyMarkdown,
        pickValidProps: exposeContentString,
        options: {
          components: { ...getMarkdownComponents(), a: PolicyLink },
          headingTag,
          headingIdsByText,
        },
      },
    },
  };

  return (
    <SectionContainer
      id={sectionId}
      className={className}
      rootClassName={rootClassName}
      contentClassName={classNames(articleCss.articleContent, css.content)}
      appearance={appearance}
      options={fieldOptions}
      isInsideContainer={isInsideContainer}
    >
      {hasHeaderFields ? (
        <header className={css.header}>
          <Field data={title} className={css.title} options={fieldOptions} />
          <Field data={description} className={css.updated} options={fieldOptions} />
          <Field data={callToAction} className={defaultClasses.ctaButton} options={fieldOptions} />
        </header>
      ) : null}

      {hasSummary ? (
        <div className={css.summary} id={SUMMARY_BLOCK_ID}>
          <Field data={summaryBlock.title} className={css.summaryTitle} options={fieldOptions} />
          <div className={css.summaryText}>
            <Field data={summaryBlock.text} options={fieldOptions} />
          </div>
        </div>
      ) : null}

      {hasJumpLinks ? (
        <nav className={css.jump} aria-labelledby={jumpTitleId}>
          <p className={css.jumpTitle} id={jumpTitleId}>
            <FormattedMessage id="HeroDrop.policy.onThisPage" />
          </p>
          <ul className={css.jumpList}>
            {jumpLinks.map(link => (
              <li key={link.id} className={css.jumpItem}>
                <a className={css.jumpLink} href={`#${link.id}`}>
                  {link.text}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}

      {hasBody ? (
        <div
          className={classNames(defaultClasses.blockContainer, articleCss.articleMain, css.text)}
        >
          <BlockBuilder
            className={articleCss.block}
            blocks={bodyBlocks}
            sectionId={sectionId}
            ctaButtonClass={defaultClasses.ctaButton}
            options={bodyOptions}
          />
        </div>
      ) : null}
    </SectionContainer>
  );
};

export default SectionPolicy;
