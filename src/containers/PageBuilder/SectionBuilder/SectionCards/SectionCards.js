import React from 'react';
import classNames from 'classnames';

import { pickFieldOptions } from '../../PageBuilder.helpers';

import BlockBuilder from '../../BlockBuilder';

import SectionContainer from '../SectionContainer';
import SectionHeader from '../SectionHeader';

import css from './SectionCards.module.css';

// The big number follows the text alignment the owner picked for the block in Console
const NUMBER_ALIGNMENT = {
  center: css.numberCenter,
  right: css.numberRight,
};

/**
 * The part both looks share: the section starts 56px down (a big feature block),
 * with the heading row and the section button as a red pill at its right.
 */
const SectionCards = props => {
  const {
    sectionId,
    className,
    rootClassName,
    defaultClasses,
    title,
    description,
    appearance,
    callToAction,
    isInsideContainer = false,
    options,
    children,
  } = props;

  // If external mapping has been included for fields
  // E.g. { h1: { component: MyAwesomeHeader } }
  const fieldOptions = pickFieldOptions(options);

  return (
    <SectionContainer
      id={sectionId}
      className={className}
      rootClassName={rootClassName}
      contentClassName={css.content}
      appearance={appearance}
      options={fieldOptions}
      isInsideContainer={isInsideContainer}
    >
      <SectionHeader
        defaultClasses={defaultClasses}
        title={title}
        description={description}
        callToAction={callToAction}
        options={fieldOptions}
      />
      {children}
    </SectionContainer>
  );
};

/**
 * HeroDrop: the "how it works" steps. The section whose ID in Console is "how-it-works" shows
 * each of its blocks as a gray card with a large red number above the block's title.
 * The numbers are 1, 2, 3 and so on, in the order of the blocks.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className add more style rules in addition to components own css.root
 * @param {string?} props.rootClassName overwrite components own css.root
 * @param {Object} props.defaultClasses
 * @param {string} props.sectionId id of the section
 * @param {Object?} props.title
 * @param {Object?} props.description
 * @param {Object?} props.appearance
 * @param {Object?} props.callToAction
 * @param {Array<Object>?} props.blocks array of block configs
 * @param {boolean?} props.isInsideContainer
 * @param {Object} props.options extra options for the section component (e.g. custom fieldComponents)
 * @returns {JSX.Element} the numbered cards
 */
export const SectionSteps = props => {
  const { sectionId, defaultClasses, blocks = [], options } = props;
  const hasBlocks = blocks?.length > 0;

  return (
    <SectionCards {...props}>
      {hasBlocks ? (
        <ol className={classNames(defaultClasses.blockContainer, css.steps)}>
          {blocks.map((block, index) => (
            <li
              key={`${block.blockId || 'step'}_${index}`}
              className={classNames(defaultClasses.blockCard, css.step)}
            >
              {/* The list itself tells a screen reader which step this is */}
              <span
                className={classNames(css.number, NUMBER_ALIGNMENT[block.alignment])}
                aria-hidden="true"
              >
                {index + 1}
              </span>
              <BlockBuilder
                rootClassName={css.stepBlock}
                ctaButtonClass={defaultClasses.blockLink}
                blocks={[block]}
                sectionId={sectionId}
                responsiveImageSizes="(max-width: 767px) 100vw, 400px"
                options={options}
              />
            </li>
          ))}
        </ol>
      ) : null}
    </SectionCards>
  );
};

/**
 * HeroDrop: the "built on trust" cards. The section whose ID in Console is "trust" shows each
 * of its blocks as a gray card. A block's picture, if the owner added one, is shown small
 * (54px wide) above the block's title.
 *
 * @component
 * @param {Object} props the same props as SectionSteps
 * @returns {JSX.Element} the cards
 */
export const SectionTrust = props => {
  const { sectionId, defaultClasses, blocks = [], options } = props;
  const hasBlocks = blocks?.length > 0;

  return (
    <SectionCards {...props}>
      {hasBlocks ? (
        <div className={classNames(defaultClasses.blockContainer, css.trustCards)}>
          <BlockBuilder
            className={defaultClasses.blockCard}
            mediaClassName={css.icon}
            ctaButtonClass={defaultClasses.blockLink}
            blocks={blocks}
            sectionId={sectionId}
            responsiveImageSizes="54px"
            options={options}
          />
        </div>
      ) : null}
    </SectionCards>
  );
};
