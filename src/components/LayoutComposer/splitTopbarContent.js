import React from 'react';

/**
 * HeroDrop: only the dark header row stays at the top of the window.
 *
 * Most pages hand the layout one thing for the top of the page: the header.
 * The account pages hand it two things in one bundle: the header and, after it,
 * a row of account tabs (UserNav). This splits the bundle, so the layout can keep the header
 * in the sticky area and put the rest under the shop menu, where it scrolls away with the page.
 *
 * @param {ReactNode} topbarContent what a page passed in the `topbar` prop
 * @returns {Array} [header, rest], where rest is null when there is nothing after the header
 */
const splitTopbarContent = topbarContent => {
  const isBundle = React.isValidElement(topbarContent) && topbarContent.type === React.Fragment;
  if (!isBundle) {
    return [topbarContent, null];
  }
  const [header, ...rest] = React.Children.toArray(topbarContent.props.children);
  return [header, rest.length > 0 ? rest : null];
};

export default splitTopbarContent;
