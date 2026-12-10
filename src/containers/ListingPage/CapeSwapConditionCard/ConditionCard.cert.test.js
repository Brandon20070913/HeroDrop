import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';
import trust from '../../../config/configCapeSwapTrust';
import { certLookupOf, isCertVerified } from '../../../util/capeswapGrades';

import ConditionCard from './ConditionCard';

const { screen } = testingLibrary;

const graded = changes => ({
  condition: 'new-sealed',
  categoryLevel1: 'comics',
  gradingCompany: 'cgc',
  gradeScore: '9.8',
  certNumber: '0234418002',
  ...changes,
});

describe('certLookupOf (trust rebuild 2-3)', () => {
  it("links to each company's own lookup page", () => {
    expect(certLookupOf(graded()).url).toEqual('https://www.cgccomics.com/certlookup/0234418002/');
    expect(certLookupOf(graded({ categoryLevel1: 'trading-cards' })).url).toEqual(
      'https://www.cgccards.com/certlookup/0234418002/'
    );
    expect(
      certLookupOf(graded({ gradingCompany: 'psa', categoryLevel1: 'trading-cards' })).url
    ).toEqual('https://www.psacard.com/cert/0234418002');
    const afa = certLookupOf(graded({ gradingCompany: 'afa', certNumber: '12345678' }));
    expect(afa.url).toEqual(
      'https://apps.cgagrading.com/submissions/serial-number-search?serial=12345678'
    );
    expect(afa.needsAccount).toEqual(true);
  });

  it("sends an AFA number with letters to AFA's search page", () => {
    expect(certLookupOf(graded({ gradingCompany: 'afa', certNumber: 'U85-123' })).url).toEqual(
      'https://apps.cgagrading.com/submissions/serial-number-search'
    );
  });

  it('keeps odd characters in the number out of the address', () => {
    const url = certLookupOf(graded({ certNumber: '12/34?x=1' })).url;
    expect(url).toEqual('https://www.cgccomics.com/certlookup/12%2F34%3Fx%3D1/');
  });

  it('gives no link for CBCS, "other", or without a number', () => {
    expect(certLookupOf(graded({ gradingCompany: 'cbcs' }))).toBeNull();
    expect(certLookupOf(graded({ gradingCompany: 'other' }))).toBeNull();
    expect(certLookupOf(graded({ certNumber: '' }))).toBeNull();
    expect(certLookupOf({ condition: 'like-new' })).toBeNull();
  });
});

describe('isCertVerified (trust rebuild 2-3)', () => {
  it('is true only while the checked number is the listing number', () => {
    expect(isCertVerified(graded(), { certVerified: '0234418002' })).toEqual(true);
    expect(isCertVerified(graded(), { certVerified: ' 0234418002 ' })).toEqual(true);
    expect(isCertVerified(graded(), { certVerified: '0234418003' })).toEqual(false);
    expect(isCertVerified(graded(), { certVerified: true })).toEqual(false);
    expect(isCertVerified(graded(), {})).toEqual(false);
    expect(isCertVerified(graded(), null)).toEqual(false);
    expect(isCertVerified({ condition: 'like-new' }, { certVerified: '0234418002' })).toEqual(
      false
    );
  });
});

describe('ConditionCard certificate (trust rebuild 2-3)', () => {
  it('shows the number and the lookup link on a graded listing', () => {
    render(<ConditionCard publicData={graded()} listingFields={[]} />);
    expect(screen.getByText('HeroDrop.conditionCard.certNumber')).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /HeroDrop.cert.lookup/ });
    expect(link).toHaveAttribute('href', 'https://www.cgccomics.com/certlookup/0234418002/');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.queryByText('HeroDrop.cert.verified')).toBeNull();
  });

  it('shows "Cert verified" when the owner checked this number', () => {
    render(
      <ConditionCard
        publicData={graded()}
        metadata={{ certVerified: '0234418002' }}
        listingFields={[]}
      />
    );
    expect(screen.getByText('HeroDrop.cert.verified')).toBeInTheDocument();
  });

  it('drops the mark once the seller changes the number', () => {
    render(
      <ConditionCard
        publicData={graded({ certNumber: '9999' })}
        metadata={{ certVerified: '0234418002' }}
        listingFields={[]}
      />
    );
    expect(screen.queryByText('HeroDrop.cert.verified')).toBeNull();
  });

  it('shows no link or mark on an item that is not graded', () => {
    render(
      <ConditionCard
        publicData={{ condition: 'like-new', certNumber: '0234418002' }}
        metadata={{ certVerified: '0234418002' }}
        listingFields={[]}
      />
    );
    expect(screen.getByText('HeroDrop.conditionCard.notGraded')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /HeroDrop.cert.lookup/ })).toBeNull();
    expect(screen.queryByText('HeroDrop.cert.verified')).toBeNull();
  });

  it('shows the number alone while the switch is off', () => {
    const before = trust.switches.certDetails;
    trust.switches.certDetails = false;
    try {
      render(
        <ConditionCard
          publicData={graded()}
          metadata={{ certVerified: '0234418002' }}
          listingFields={[]}
        />
      );
      expect(screen.getByText('HeroDrop.conditionCard.certNumber')).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: /HeroDrop.cert.lookup/ })).toBeNull();
      expect(screen.queryByText('HeroDrop.cert.verified')).toBeNull();
    } finally {
      trust.switches.certDetails = before;
    }
  });
});
