import React from 'react';
import { render, screen } from '@testing-library/react';

import { FormattedMessage, useIntl } from './reactIntl';
import { PageIntlProvider } from './capeswapLanguages';

const messages = { 'Sale.ends': 'Заканчивается {date}.', 'Sale.until': 'До {date}, потом нет.' };

const Lines = () => {
  const intl = useIntl();
  return (
    <>
      <p data-testid="ends">
        <FormattedMessage id="Sale.ends" values={{ date: '31 июля 2027 г.' }} />
      </p>
      <p data-testid="until">
        <FormattedMessage id="Sale.until" values={{ date: '31 июля 2027 г.' }} />
      </p>
      <p data-testid="text">{intl.formatMessage({ id: 'Sale.ends' }, { date: '28 янв.' })}</p>
    </>
  );
};

describe('PageIntlProvider', () => {
  it('on a page in a picked language, a date that ends a sentence shows one period', () => {
    render(
      <PageIntlProvider locale="ru" messages={messages} onePeriod textComponent="span">
        <Lines />
      </PageIntlProvider>
    );
    expect(screen.getByTestId('ends').textContent).toBe('Заканчивается 31 июля 2027 г.');
    expect(screen.getByTestId('until').textContent).toBe('До 31 июля 2027 г., потом нет.');
    expect(screen.getByTestId('text').textContent).toBe('Заканчивается 28 янв.');
  });

  it('without onePeriod, it is exactly IntlProvider', () => {
    render(
      <PageIntlProvider locale="ru" messages={messages} textComponent="span">
        <Lines />
      </PageIntlProvider>
    );
    expect(screen.getByTestId('ends').textContent).toBe('Заканчивается 31 июля 2027 г..');
    expect(screen.getByTestId('text').textContent).toBe('Заканчивается 28 янв..');
  });
});
