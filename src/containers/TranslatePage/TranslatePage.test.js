import React from 'react';
import '@testing-library/jest-dom';

import configHeroDrop from '../../config/configHeroDrop';
import {
  getHostedConfiguration,
  getRouteConfiguration,
  renderWithProviders as render,
  testingLibrary,
} from '../../util/testHelpers';
import { getResolvedCustomLinks } from '../../util/customLinks';
import enMessages from '../../translations/en.json';

import TranslatePage from './TranslatePage';

const { screen, within, act } = testingLibrary;

// The header loads parts of itself a moment later, so each render waits for that.
const renderPage = async () => {
  let result;
  await act(async () => {
    result = render(<TranslatePage />);
  });
  return result;
};

const LANGUAGES = ['es', 'fr', 'de', 'pt', 'it', 'ja', 'ko', 'zh', 'ar', 'hi', 'ru', 'tr'];

// In tests every text is shown as its own key
describe('TranslatePage', () => {
  it('has the title block, four browser cards, twelve tips and three tiles', async () => {
    await renderPage();

    expect(
      screen.getByRole('heading', { level: 1, name: 'HeroDrop.translate.title' })
    ).toBeInTheDocument();
    expect(screen.getByText('HeroDrop.translate.intro')).toBeInTheDocument();

    ['chrome', 'safari', 'edge', 'phone'].forEach(browser => {
      const heading = screen.getByRole('heading', {
        level: 3,
        name: `HeroDrop.translate.${browser}Name`,
      });
      const steps = within(heading.closest('div').parentElement).getAllByRole('listitem');
      expect(steps.map(step => step.textContent)).toEqual([
        `HeroDrop.translate.${browser}Step1`,
        `HeroDrop.translate.${browser}Step2`,
      ]);
    });

    ['good1', 'good2', 'good3'].forEach(tile => {
      expect(
        screen.getByRole('heading', { level: 3, name: `HeroDrop.translate.${tile}Title` })
      ).toBeInTheDocument();
      expect(screen.getByText(`HeroDrop.translate.${tile}Text`)).toBeInTheDocument();
    });

    expect(screen.getByText('HeroDrop.translate.backToShopping').closest('a')).toHaveAttribute(
      'href',
      '/'
    );
  });

  it('marks each tip with its language and lets it read in its own direction', async () => {
    const { container } = await renderPage();

    const tips = Array.from(container.querySelectorAll('li[lang]'));
    expect(tips.map(tip => tip.getAttribute('lang'))).toEqual(LANGUAGES);
    tips.forEach(tip => {
      expect(tip).toHaveAttribute('dir', 'auto');
    });

    const arabic = container.querySelector('li[lang="ar"]');
    expect(within(arabic).getByText('HeroDrop.translate.tipArName')).toBeInTheDocument();
    expect(within(arabic).getByText('HeroDrop.translate.tipArText')).toBeInTheDocument();
  });

  it('sits inside the normal site layout, under the site header', async () => {
    await renderPage();
    // The footer comes from Console and is empty in tests, so only the header is checked here.
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(within(screen.getByRole('main')).getByRole('heading', { level: 1 })).toBeInTheDocument();
  });

  it('has a text in en.json for everything the page shows', () => {
    const idsOnPage = [
      'pageTitle',
      'eyebrow',
      'title',
      'intro',
      'browsersTitle',
      'browsersNote',
      ...['chrome', 'safari', 'edge', 'phone'].flatMap(b => [
        `${b}Name`,
        `${b}Where`,
        `${b}Step1`,
        `${b}Step2`,
      ]),
      'languagesTitle',
      'languagesNote',
      ...LANGUAGES.flatMap(lang => {
        const code = `${lang.charAt(0).toUpperCase()}${lang.slice(1)}`;
        return [`tip${code}Name`, `tip${code}Text`];
      }),
      'goodTitle',
      ...['good1', 'good2', 'good3'].flatMap(t => [`${t}Title`, `${t}Text`]),
      'backToShopping',
    ].map(key => `HeroDrop.translate.${key}`);

    idsOnPage.forEach(id => {
      expect(typeof enMessages[id]).toEqual('string');
      expect(enMessages[id].length).toBeGreaterThan(0);
    });

    // And nothing under "HeroDrop.translate." is left unused
    const idsInFile = Object.keys(enMessages).filter(id => id.startsWith('HeroDrop.translate.'));
    expect(idsInFile.sort()).toEqual([...idsOnPage].sort());
  });

  it('with the language switch on, starts with "Pick a language." and stops saying the site is English only', async () => {
    await act(async () => {
      render(<TranslatePage />, {
        initialState: { capeswapNew12: { switches: { languages: true }, language: null } },
      });
    });

    expect(screen.getByText('HeroDrop.new12.languages.intro')).toBeInTheDocument();
    expect(screen.queryByText('HeroDrop.translate.intro')).not.toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 2, name: /HeroDrop.new12.languages.title/ })
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Deutsch' })).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 3, name: 'HeroDrop.new12.languages.good1Title' })
    ).toBeInTheDocument();
    expect(screen.queryByText('HeroDrop.translate.good1Text')).not.toBeInTheDocument();
    expect(screen.getByText('HeroDrop.translate.good2Text')).toBeInTheDocument();
    ['intro', 'title', 'note', 'listLabel', 'switching', 'good1Title', 'good1Text'].forEach(k =>
      expect(typeof enMessages[`HeroDrop.new12.languages.${k}`]).toEqual('string')
    );
  });

  it('is the page the header "Translate" link goes to', () => {
    const config = getHostedConfiguration();
    const routeConfiguration = getRouteConfiguration(config.layout);

    const route = routeConfiguration.find(r => r.name === 'TranslatePage');
    expect(route.path).toEqual(configHeroDrop.translatePath);

    const [resolved] = getResolvedCustomLinks(
      [{ type: 'internal', href: configHeroDrop.translatePath }],
      routeConfiguration
    );
    expect(resolved.route.name).toEqual('TranslatePage');
  });
});
