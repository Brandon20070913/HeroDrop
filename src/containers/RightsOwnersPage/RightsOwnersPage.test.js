import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import configHeroDrop from '../../config/configHeroDrop';

import RightsOwnersPage, { CopyrightAgent, SEND_ITEMS } from './RightsOwnersPage';

const { screen, within } = testingLibrary;
const en = require('../../translations/en.json');

const AGENT_TITLE = 'Our copyright agent';

const stateWith = agent => ({ capeswapCopyrightAgent: { agent } });
const renderPage = (agent = null) =>
  render(<RightsOwnersPage />, { messages: en, initialState: stateWith(agent) });

const agentBlock = () => screen.getByRole('heading', { name: AGENT_TITLE }).closest('section');

// Words never used about an item or a seller (owner's rule)
const BANNED = /authentic|verified|official|licensed|guaranteed real/i;

describe('RightsOwnersPage', () => {
  it('tells a rights owner what to send to the support address', () => {
    renderPage();

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Report a listing as a rights owner'
    );
    const email = screen.getByRole('link', { name: configHeroDrop.supportEmail });
    expect(email).toHaveAttribute('href', 'mailto:support@capeswap.com');

    const send = screen.getByRole('heading', { name: 'What to send' }).closest('section');
    const items = within(send)
      .getAllByRole('listitem')
      .map(li => li.textContent);
    expect(items).toEqual(SEND_ITEMS.map(id => en[`HeroDrop.rightsOwners.send.${id}`]));
    expect(items).toHaveLength(6);

    expect(screen.getByRole('heading', { name: 'Who this page is for' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'What CapeSwap does' })).toBeInTheDocument();
  });

  it("links to What you can't sell, Customer Service and the Terms", () => {
    renderPage();
    expect(screen.getByRole('link', { name: "What you can't sell" })).toHaveAttribute(
      'href',
      '/prohibited-items'
    );
    expect(screen.getByRole('link', { name: 'Customer Service' })).toHaveAttribute(
      'href',
      '/customer-service'
    );
    expect(screen.getByRole('link', { name: 'Terms of Service' })).toHaveAttribute(
      'href',
      '/terms-of-service'
    );
  });

  it('hides the whole agent block while every setting is empty', () => {
    renderPage(null);
    expect(screen.queryByRole('heading', { name: AGENT_TITLE })).not.toBeInTheDocument();

    renderPage({ name: '', address: '  ', phone: '', email: '' });
    expect(screen.queryByRole('heading', { name: AGENT_TITLE })).not.toBeInTheDocument();
  });

  it('shows only the agent lines that have a value', () => {
    renderPage({ name: 'Sample Agent Name', address: '', phone: '', email: 'agent@example.com' });

    const block = agentBlock();
    const labels = within(block)
      .getAllByRole('term')
      .map(dt => dt.textContent);
    expect(labels).toEqual(['Name', 'Email']);
    expect(within(block).getByText('Sample Agent Name')).toBeInTheDocument();
    expect(within(block).getByRole('link', { name: 'agent@example.com' })).toHaveAttribute(
      'href',
      'mailto:agent@example.com'
    );
    expect(within(block).queryByText('Address')).not.toBeInTheDocument();
    expect(within(block).queryByText('Phone')).not.toBeInTheDocument();
  });

  it('shows all four lines when all are set, with a call link for the phone', () => {
    render(
      <CopyrightAgent
        agent={{
          name: 'Sample Agent Name',
          address: '1 Sample Street\nSample City, ST 00000',
          phone: '+1 555 010 0000',
          email: 'agent@example.com',
        }}
      />,
      { messages: en }
    );

    const block = agentBlock();
    expect(
      within(block)
        .getAllByRole('term')
        .map(dt => dt.textContent)
    ).toEqual(['Name', 'Address', 'Phone', 'Email']);
    expect(within(block).getByRole('link', { name: '+1 555 010 0000' })).toHaveAttribute(
      'href',
      'tel:+15550100000'
    );
  });

  it('keeps its words plain: no banned words, every line in the words file', () => {
    const keys = Object.keys(en).filter(key => key.startsWith('HeroDrop.rightsOwners.'));
    expect(keys.length).toBeGreaterThan(20);
    keys.forEach(key => expect(en[key]).not.toMatch(BANNED));
    expect(typeof en['HeroDrop.customerService.options.rightsOwners']).toBe('string');
  });
});
