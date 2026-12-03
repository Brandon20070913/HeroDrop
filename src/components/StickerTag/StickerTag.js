import React from 'react';
import classNames from 'classnames';

import css from './StickerTag.module.css';

/**
 * HeroDrop sticker tag: a small comic label such as NEW or GRAND OPENING.
 * It only draws the label. The parent decides where it sits,
 * for example pinned to the top-left corner of a photo.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className add more style rules in addition to component's own css.root
 * @param {string?} props.rootClassName overwrite components own css.root
 * @param {('small'|'large')?} props.size small (14px) is for listing cards, large (20px) for big photos and banners
 * @param {('yellow'|'ink')?} props.tone yellow sticker with an ink border, or ink label with yellow lettering
 * @param {boolean?} props.tilted the sticker sits slightly tilted by default
 * @param {ReactNode} props.children the label text
 * @returns {JSX.Element} span element that looks like a sticker
 */
const StickerTag = props => {
  const {
    className,
    rootClassName,
    size = 'small',
    tone = 'yellow',
    tilted = true,
    children,
  } = props;
  const classes = classNames(rootClassName || css.root, className, {
    [css.large]: size === 'large',
    [css.ink]: tone === 'ink',
    [css.flat]: !tilted,
  });

  return <span className={classes}>{children}</span>;
};

export default StickerTag;
