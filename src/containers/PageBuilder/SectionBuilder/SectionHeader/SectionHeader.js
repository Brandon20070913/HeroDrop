import React from 'react';
import classNames from 'classnames';

import Field, { hasDataInFields } from '../../Field';

/**
 * HeroDrop: the heading row every Console section shares.
 * The section title in ink, then the section description on the same line in gray,
 * and the section button at the right (a red pill, or the class given in ctaClassName).
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className add more style rules to the row
 * @param {Object} props.defaultClasses the shared classes from SectionBuilder
 * @param {Object?} props.title
 * @param {Object?} props.description
 * @param {Object?} props.callToAction
 * @param {string?} props.ctaClassName the look of the section button. Defaults to the red pill.
 * @param {Object} props.options field options (e.g. custom fieldComponents)
 * @returns {JSX.Element|null} the heading row, or nothing when the section has none of the three
 */
const SectionHeader = props => {
  const {
    className,
    defaultClasses,
    title,
    description,
    callToAction,
    ctaClassName,
    options,
  } = props;

  const hasHeadingText = hasDataInFields([title, description], options);
  const hasCallToAction = hasDataInFields([callToAction], options);

  if (!hasHeadingText && !hasCallToAction) {
    return null;
  }

  // "Heading 1" in Console is the main title of a page, so it is shown larger
  const isPageTitle = title?.fieldType === 'heading1';
  const headingClasses = classNames(defaultClasses.heading, {
    [defaultClasses.headingLarge]: isPageTitle,
  });

  return (
    <header className={classNames(defaultClasses.sectionDetails, className)}>
      {hasHeadingText ? (
        <div className={headingClasses}>
          <Field data={title} className={defaultClasses.title} options={options} />{' '}
          <Field data={description} className={defaultClasses.description} options={options} />
        </div>
      ) : null}
      <Field
        data={callToAction}
        className={ctaClassName || defaultClasses.ctaButton}
        options={options}
      />
    </header>
  );
};

export default SectionHeader;
