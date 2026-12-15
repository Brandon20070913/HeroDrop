import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';

import LanguagePicker from './LanguagePicker';

const { screen, fireEvent } = testingLibrary;

const stateWith = (switches, language = null) => ({
  capeswapNew12: { switches: { languages: false, rightToLeft: false, ...switches }, language },
});

const clearCookie = () => {
  document.cookie = 'capeswap_language=; Max-Age=0; Path=/';
};

describe('LanguagePicker', () => {
  afterEach(clearCookie);

  it('shows nothing while the switch is off', () => {
    const { container } = render(<LanguagePicker />, { initialState: stateWith({}) });
    expect(container).toBeEmptyDOMElement();
  });

  it('lists English and 18 languages, each in its own language', () => {
    render(<LanguagePicker />, { initialState: stateWith({ languages: true }) });
    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(19);
    expect(screen.getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Deutsch' })).toHaveAttribute('lang', 'de');
    expect(screen.getByRole('button', { name: '日本語' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByRole('button', { name: 'العربية' })).not.toBeInTheDocument();
  });

  it('adds Arabic with the right-to-left switch', () => {
    render(<LanguagePicker />, {
      initialState: stateWith({ languages: true, rightToLeft: true }),
    });
    expect(screen.getAllByRole('button')).toHaveLength(20);
    expect(screen.getByRole('button', { name: 'العربية' })).toBeInTheDocument();
  });

  it('marks the language the page is in', () => {
    render(<LanguagePicker />, { initialState: stateWith({ languages: true }, 'fr') });
    expect(screen.getByRole('button', { name: 'Français' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByRole('button', { name: 'English' })).toHaveAttribute(
      'aria-pressed',
      'false'
    );
  });

  it('saves the pick in the cookie the server reads', () => {
    const onPick = jest.fn();
    render(<LanguagePicker onPick={onPick} />, { initialState: stateWith({ languages: true }) });
    fireEvent.click(screen.getByRole('button', { name: 'Deutsch' }));
    expect(onPick).toHaveBeenCalledWith('de');
    expect(document.cookie).toContain('capeswap_language=de');
    expect(screen.getByRole('status')).toHaveTextContent('HeroDrop.new12.languages.switching');
    screen.getAllByRole('button').forEach(button => expect(button).toBeDisabled());
  });

  it('English removes the cookie', () => {
    document.cookie = 'capeswap_language=de; Path=/';
    const onPick = jest.fn();
    render(<LanguagePicker onPick={onPick} />, {
      initialState: stateWith({ languages: true }, 'de'),
    });
    fireEvent.click(screen.getByRole('button', { name: 'English' }));
    expect(onPick).toHaveBeenCalledWith('en');
    expect(document.cookie).not.toContain('capeswap_language=de');
  });

  it('does nothing for the language already showing', () => {
    const onPick = jest.fn();
    render(<LanguagePicker onPick={onPick} />, { initialState: stateWith({ languages: true }) });
    fireEvent.click(screen.getByRole('button', { name: 'English' }));
    expect(onPick).not.toHaveBeenCalled();
  });
});
