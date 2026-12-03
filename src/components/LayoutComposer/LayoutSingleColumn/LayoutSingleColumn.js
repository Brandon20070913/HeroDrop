import React from 'react';
import classNames from 'classnames';

import LayoutComposer from '../LayoutComposer';
import splitTopbarContent from '../splitTopbarContent';
import ShopMenuBar from '../../ShopMenuBar/ShopMenuBar';

import css from './LayoutSingleColumn.module.css';

/**
 * Commonly used layout: single column
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className add more style rules in addition to component's own css.root
 * @param {string?} props.rootClassName overwrite components own css.root
 * @param {string?} props.mainColumnClassName add more style rules in addition to css.main
 * @param {ReactNode} props.children
 * @param {ReactNode} props.topbar
 * @param {ReactNode?} props.footer
 * @returns {JSX.Element} LayoutComposer that expects children to be a function.
 */
const LayoutSingleColumn = props => {
  const {
    className,
    rootClassName,
    mainColumnClassName,
    children,
    topbar: topbarContent,
    footer: footerContent,
    ...rest
  } = props;

  const classes = classNames(rootClassName || css.root, className);
  // HeroDrop: anything a page sends after the header (the account tabs) goes under the shop menu.
  const [headerContent, afterHeaderContent] = splitTopbarContent(topbarContent);

  // HeroDrop: "shop-menu" is the white menu row and the guarantee strip.
  // It has its own area, so only the dark header row above it stays at the top of the window.
  const layoutAreas = `
    topbar
    shop-menu
    main
    footer
  `;

  return (
    <LayoutComposer areas={layoutAreas} className={classes} {...rest}>
      {layoutProps => {
        const { Topbar, ShopMenu, Main, Footer } = layoutProps;
        return (
          <>
            <Topbar as="header" className={css.topbar}>
              {headerContent}
            </Topbar>
            <ShopMenu>
              <ShopMenuBar />
              {afterHeaderContent}
            </ShopMenu>
            <Main as="main" id="main-content" className={classNames(css.main, mainColumnClassName)}>
              {children}
            </Main>
            <Footer>{footerContent}</Footer>
          </>
        );
      }}
    </LayoutComposer>
  );
};

LayoutSingleColumn.displayName = 'LayoutSingleColumn';

export default LayoutSingleColumn;
