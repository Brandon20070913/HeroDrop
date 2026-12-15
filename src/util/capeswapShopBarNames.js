/**
 * CapeSwap new 12 (1): the shop bar names in the picked language.
 *
 * The shop bar items are the Top bar links in Console, so their names are Console's English.
 * When a visitor picked a language, an item whose Console name is still the name its menu
 * expects (config/configMegaMenu.js, `barLink.text`) shows the menu's translated name
 * ("HeroDrop.megaMenu.<menu id>.barName"). An item renamed in Console keeps its Console name.
 * In English nothing changes. Which menu an item opens is still decided by the Console name.
 */
import { useCallback } from 'react';

import configMegaMenu from '../config/configMegaMenu';
import { useIntl } from './reactIntl';
import { usePickedLanguage } from './capeswapLanguages';

const sameText = (a, b) =>
  typeof a === 'string' &&
  typeof b === 'string' &&
  a.trim() !== '' &&
  a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * @param {Object?} linkConfig a Top bar link from Console: { text, ... }
 * @param {Object} params
 * @param {Object?} params.intl
 * @param {string?} params.language the picked language, null for English
 * @param {Object?} params.settings config/configMegaMenu.js
 * @returns {string} the name to show
 */
export const shopBarName = (linkConfig, { intl, language, settings = configMegaMenu } = {}) => {
  const text = linkConfig?.text;
  if (!language || typeof text !== 'string') {
    return text;
  }
  const menus = Array.isArray(settings?.menus) ? settings.menus : [];
  const menu = menus.find(m => sameText(m?.barLink?.text, text));
  const id = menu ? `HeroDrop.megaMenu.${menu.id}.barName` : null;
  return id && typeof intl?.messages?.[id] === 'string' ? intl.formatMessage({ id }) : text;
};

/**
 * @returns {Function} linkConfig => the name to show
 */
export const useShopBarName = () => {
  const intl = useIntl();
  const language = usePickedLanguage();
  return useCallback(linkConfig => shopBarName(linkConfig, { intl, language }), [intl, language]);
};
