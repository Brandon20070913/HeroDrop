import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';
import { certLookupOf } from '../../../util/capeswapGrades';
import {
  certKeyOf,
  compactCertNumber,
  gradedUpdateOf,
  isGradingCompany,
} from '../../../util/capeswapGradesCore';
import messages from '../../../translations/en.json';

import ConditionCard from './ConditionCard';

const { screen } = testingLibrary;

const graded = changes => ({
  condition: 'new-sealed',
  categoryLevel1: 'comics',
  gradingCompany: 'cgc',
  gradeScore: '9.8',
  certNumber: '4363925-001',
  ...changes,
});

const ON = { capeswapLaunchBasics: { switches: { certCheck: true } } };
const OFF = { capeswapLaunchBasics: { switches: { certCheck: false } } };

describe('Launch basics, Build 2: certificate numbers', () => {
  it('reads Beckett and SGC as grading companies', () => {
    expect(isGradingCompany('beckett')).toBe(true);
    expect(isGradingCompany('sgc')).toBe(true);
    expect(isGradingCompany('nope')).toBe(false);
    expect(gradedUpdateOf({ graded: true, company: 'sgc', score: '9', certNumber: '12' })).toEqual({
      gradingCompany: 'sgc',
      gradeScore: '9',
      certNumber: '12',
      grade: null,
      // RR-12: the same grade for the grade filter
      gradeTimes10: 90,
    });
  });

  it('makes one key of the company and the number, spaces and dashes aside', () => {
    expect(compactCertNumber(' 4363925 - 001 ')).toBe('4363925001');
    expect(certKeyOf(graded())).toBe('cgc:4363925001');
    expect(certKeyOf(graded({ certNumber: 'ab 12' }))).toBe('cgc:AB12');
    expect(certKeyOf(graded({ gradingCompany: 'other' }))).toBe(null);
    expect(certKeyOf(graded({ certNumber: '' }))).toBe(null);
    expect(certKeyOf({ condition: 'like-new', certNumber: '1' })).toBe(null);
  });
});

describe('Launch basics, Build 2: lookup links', () => {
  const urlOf = changes => certLookupOf(graded(changes), true)?.url || null;

  it("links CGC comics and cards to CGC's own pages", () => {
    expect(urlOf()).toBe('https://www.cgcgrading.com/certlookup/comics/4363925001/');
    expect(urlOf({ categoryLevel1: 'trading-cards' })).toBe(
      'https://www.cgcgrading.com/certlookup/cards/4363925001/'
    );
    expect(urlOf({ categoryLevel1: 'statues' })).toBe('https://www.cgcgrading.com/certlookup/');
  });

  it('links PSA, Beckett, SGC and AFA, and nothing for CBCS or "other"', () => {
    expect(urlOf({ gradingCompany: 'psa', certNumber: '12345678' })).toBe(
      'https://www.psacard.com/cert/12345678'
    );
    expect(
      urlOf({
        gradingCompany: 'beckett',
        categoryLevel1: 'trading-cards',
        certNumber: '0012345678',
      })
    ).toBe('https://www.beckett.com/grading/card-lookup?item_type=BGS&item_id=0012345678');
    expect(
      urlOf({ gradingCompany: 'beckett', categoryLevel1: 'trading-cards', certNumber: 'B12' })
    ).toBe('https://www.beckett.com/grading/card-lookup');
    expect(urlOf({ gradingCompany: 'beckett' })).toBe(
      'https://www.beckett.com/grading/card-lookup'
    );
    expect(urlOf({ gradingCompany: 'sgc' })).toBe('https://gosgc.com/cert-code-lookup');
    expect(certLookupOf(graded({ gradingCompany: 'afa', certNumber: '1234' }), true)).toEqual({
      url: 'https://apps.cgagrading.com/submissions/serial-number-search?serial=1234',
      company: 'afa',
      needsAccount: true,
    });
    expect(urlOf({ gradingCompany: 'cbcs' })).toBe(null);
    expect(urlOf({ gradingCompany: 'other' })).toBe(null);
  });

  it('keeps the older addresses while Build 2 is off', () => {
    expect(certLookupOf(graded({ certNumber: '0234418002' })).url).toBe(
      'https://www.cgccomics.com/certlookup/0234418002/'
    );
    expect(certLookupOf(graded({ gradingCompany: 'sgc' }))).toBe(null);
  });
});

describe('Launch basics, Build 2: the condition card', () => {
  it('says "Check this certificate on CGC\'s site", in a new tab, and never "Cert verified"', () => {
    render(
      <ConditionCard
        publicData={graded()}
        metadata={{ certVerified: '4363925-001' }}
        listingFields={[]}
      />,
      { initialState: ON, messages }
    );
    const link = screen.getByRole('link', { name: /Check this certificate on CGC's site/ });
    expect(link).toHaveAttribute(
      'href',
      'https://www.cgcgrading.com/certlookup/comics/4363925001/'
    );
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.getByText('Certificate number 4363925-001')).toBeInTheDocument();
    expect(screen.queryByText('Cert verified')).toBeNull();
    expect(document.body.textContent).not.toMatch(/verified|authentic|guaranteed real/i);
  });

  it('shows Beckett 9.5 with its link, and SGC with its lookup page', () => {
    render(
      <ConditionCard
        publicData={graded({
          gradingCompany: 'beckett',
          gradeScore: '9.5',
          categoryLevel1: 'trading-cards',
          certNumber: '0012345678',
        })}
        listingFields={[]}
      />,
      { initialState: ON, messages }
    );
    expect(screen.getByText('Beckett 9.5')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /Check this certificate on Beckett's site/ })
    ).toBeInTheDocument();
  });

  it('says a free account is needed for AFA', () => {
    render(
      <ConditionCard
        publicData={graded({ gradingCompany: 'afa', gradeScore: '85', certNumber: '1234' })}
        listingFields={[]}
      />,
      { initialState: ON, messages }
    );
    expect(
      screen.getByRole('link', {
        name: /Check this certificate on AFA's site \(free account needed\)/,
      })
    ).toBeInTheDocument();
  });

  it('shows the number alone for CBCS', () => {
    render(<ConditionCard publicData={graded({ gradingCompany: 'cbcs' })} listingFields={[]} />, {
      initialState: ON,
      messages,
    });
    expect(screen.getByText('Certificate number 4363925-001')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Check this certificate/ })).toBeNull();
  });

  it('works as before while Build 2 is off', () => {
    render(
      <ConditionCard
        publicData={graded({ certNumber: '0234418002' })}
        metadata={{ certVerified: '0234418002' }}
        listingFields={[]}
      />,
      { initialState: OFF, messages }
    );
    expect(
      screen.getByRole('link', { name: /Look up this number on the CGC site/ })
    ).toHaveAttribute('href', 'https://www.cgccomics.com/certlookup/0234418002/');
    expect(screen.getByText('Cert verified')).toBeInTheDocument();
  });
});
