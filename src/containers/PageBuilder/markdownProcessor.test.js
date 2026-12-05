import React from 'react';
import '@testing-library/jest-dom';
import { render } from '@testing-library/react';

import renderMarkdown, { getMarkdownHeadings } from './markdownProcessor';

const draw = (text, options) => render(<div>{renderMarkdown(text, {}, options)}</div>).container;

describe('markdownProcessor', () => {
  describe('tables (HeroDrop)', () => {
    const TABLE = [
      '| Order | The buyer pays | The seller receives |',
      '| --- | --- | --- |',
      '| $100 item with $10 shipping | $115 | $105 |',
      '| $20 item with $5 shipping | $27 | $24 |',
    ].join('\n');

    it('draws rows written with bars as a table', () => {
      const container = draw(TABLE);
      const table = container.querySelector('table');
      expect(table).toBeInTheDocument();

      const headers = Array.from(table.querySelectorAll('th')).map(th => th.textContent);
      expect(headers).toEqual(['Order', 'The buyer pays', 'The seller receives']);

      const rows = Array.from(table.querySelectorAll('tbody tr')).map(tr =>
        Array.from(tr.querySelectorAll('td')).map(td => td.textContent)
      );
      expect(rows).toEqual([
        ['$100 item with $10 shipping', '$115', '$105'],
        ['$20 item with $5 shipping', '$27', '$24'],
      ]);
    });

    it('keeps bold text and links inside a cell', () => {
      const container = draw('| A | B |\n| --- | --- |\n| **Bold** | [Fees](/p/fees) |');
      expect(container.querySelector('td strong')).toHaveTextContent('Bold');
      expect(container.querySelector('td a')).toHaveAttribute('href', '/p/fees');
    });

    it('draws the table with the part it is given for tables', () => {
      const Table = ({ children }) => (
        <div data-testid="scroll-box">
          <table>{children}</table>
        </div>
      );
      const { getByTestId } = render(
        <div>{renderMarkdown('| A | B |\n| --- | --- |\n| 1 | 2 |', { table: Table })}</div>
      );
      expect(getByTestId('scroll-box').querySelector('td')).toHaveTextContent('1');
    });

    it('leaves a sentence with a bar in it alone', () => {
      const container = draw('Marvel | DC | Star Wars');
      expect(container.querySelector('table')).not.toBeInTheDocument();
      expect(container.querySelector('p')).toHaveTextContent('Marvel | DC | Star Wars');
    });
  });

  describe('text without tables reads as before', () => {
    it('draws headings, lists, links and bold text', () => {
      const container = draw(
        '## Rules\n\nShip **fast**.\n\n1. One\n2. Two\n\n- A\n- B\n\n[About](/p/about)'
      );
      expect(container.querySelector('h2')).toHaveTextContent('Rules');
      expect(container.querySelector('strong')).toHaveTextContent('fast');
      expect(container.querySelectorAll('ol li')).toHaveLength(2);
      expect(container.querySelectorAll('ul li')).toHaveLength(2);
      expect(container.querySelector('a')).toHaveAttribute('href', '/p/about');
    });

    it('does not turn a bare web address into a link', () => {
      const container = draw('See https://example.com for more.');
      expect(container.querySelector('a')).not.toBeInTheDocument();
    });

    it('keeps an email link and drops a script link', () => {
      const container = draw('[Mail](mailto:hello@example.com) [Bad](javascript:alert(1))');
      const hrefs = Array.from(container.querySelectorAll('a')).map(a => a.getAttribute('href'));
      expect(hrefs).toContain('mailto:hello@example.com');
      expect(hrefs.filter(href => /^javascript:/i.test(href || ''))).toEqual([]);
    });

    it('gives no heading an anchor unless asked', () => {
      const container = draw('## Rules\n\nText');
      expect(container.querySelector('h2')).not.toHaveAttribute('id');
    });
  });

  describe('heading anchors (HeroDrop)', () => {
    it('gives the headings of one size their anchors, in order', () => {
      const container = draw('## First\n\nText\n\n### Smaller\n\n## Second', {
        headingIds: { tagName: 'h2', ids: ['first', 'second'] },
      });
      const h2 = container.querySelectorAll('h2');
      expect(h2[0]).toHaveAttribute('id', 'first');
      expect(h2[1]).toHaveAttribute('id', 'second');
      expect(container.querySelector('h3')).not.toHaveAttribute('id');
    });

    it('leaves a heading without an anchor when the list is shorter', () => {
      const container = draw('## First\n\n## Second', {
        headingIds: { tagName: 'h2', ids: ['first'] },
      });
      const h2 = container.querySelectorAll('h2');
      expect(h2[0]).toHaveAttribute('id', 'first');
      expect(h2[1]).not.toHaveAttribute('id');
    });
  });

  describe('getMarkdownHeadings (HeroDrop)', () => {
    it('lists the headings with their size, without their marks', () => {
      expect(
        getMarkdownHeadings('## For **sellers**\n\nText\n\n### A [link](/p/fees)\n\n## For buyers')
      ).toEqual([
        { depth: 2, text: 'For sellers' },
        { depth: 3, text: 'A link' },
        { depth: 2, text: 'For buyers' },
      ]);
    });

    it('gives an empty list for no text', () => {
      expect(getMarkdownHeadings('')).toEqual([]);
      expect(getMarkdownHeadings(undefined)).toEqual([]);
      expect(getMarkdownHeadings('Just a sentence.')).toEqual([]);
    });

    it('does not take a "#" inside a table for a heading', () => {
      expect(getMarkdownHeadings('| # | Name |\n| --- | --- |\n| 1 | A |')).toEqual([]);
    });
  });
});
