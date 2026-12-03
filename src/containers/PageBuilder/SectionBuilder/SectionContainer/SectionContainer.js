import React from 'react';
import classNames from 'classnames';

import Field from '../../Field';

import css from './SectionContainer.module.css';

/**
 * @typedef {Object} FieldComponentConfig
 * @property {ReactNode} component
 * @property {Function} pickValidProps
 */

/**
 * This component can be used to wrap some common styles and features of Section-level components.
 * E.g: const SectionHero = props => (<SectionContainer><H1>Hello World!</H1></SectionContainer>);
 *
 * HeroDrop: it also centers the section in the page column and leaves 40px above it.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className add more style rules in addition to components own css.root
 * @param {string?} props.rootClassName overwrite components own css.root
 * @param {string?} props.contentClassName add more style rules to the column inside the section
 * @param {boolean?} props.isInsideContainer true when the section is shown inside something narrower
 * than the page (the Terms pop-up on the sign-up page). Then it has no side space of its own.
 * @param {string?} props.id id of the section
 * @param {string?} props.as tag/element name. Defaults to 'section'.
 * @param {ReactNode} props.children
 * @param {Object} props.appearance
 * @param {Object} props.options extra options for the section component (e.g. custom fieldComponents)
 * @param {Object<string,FieldComponentConfig>?} props.options.fieldComponents custom fields
 * @returns {JSX.Element} containing wrapper that can be used inside Block components.
 */
const SectionContainer = props => {
  const {
    className,
    rootClassName,
    contentClassName,
    isInsideContainer = false,
    id,
    as,
    children,
    appearance,
    options,
    ...otherProps
  } = props;
  const Tag = as || 'section';
  const classes = classNames(rootClassName || css.root, className);

  // A background color or picture the owner picked for this section in Console
  const hasCustomAppearance = appearance?.fieldType === 'customAppearance';
  const contentClasses = classNames(css.sectionContent, contentClassName, {
    [css.withBackground]: hasCustomAppearance,
    [css.insideContainer]: isInsideContainer,
  });

  return (
    <Tag className={classes} id={id} {...otherProps}>
      {hasCustomAppearance ? (
        <Field
          data={{ alt: `Background image for ${id}`, ...appearance }}
          className={className}
          options={options}
        />
      ) : null}

      <div className={contentClasses}>{children}</div>
    </Tag>
  );
};

export default SectionContainer;
