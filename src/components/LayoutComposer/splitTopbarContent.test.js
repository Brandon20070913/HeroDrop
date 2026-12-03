import React from 'react';

import splitTopbarContent from './splitTopbarContent';

const Header = () => <div>header</div>;
const Tabs = () => <div>tabs</div>;

describe('splitTopbarContent()', () => {
  it('returns a single header as it is, with nothing after it', () => {
    const header = <Header />;
    const [first, rest] = splitTopbarContent(header);
    expect(first).toBe(header);
    expect(rest).toBeNull();
  });

  it('splits a bundle into the header and what comes after it', () => {
    const [first, rest] = splitTopbarContent(
      <>
        <Header />
        <Tabs />
      </>
    );
    expect(first.type).toBe(Header);
    expect(rest).toHaveLength(1);
    expect(rest[0].type).toBe(Tabs);
  });

  it('gives nothing after the header when the bundle holds only the header', () => {
    const [first, rest] = splitTopbarContent(
      <>
        <Header />
      </>
    );
    expect(first.type).toBe(Header);
    expect(rest).toBeNull();
  });

  it('skips empty places in a bundle', () => {
    const showTabs = false;
    const [first, rest] = splitTopbarContent(
      <>
        <Header />
        {showTabs ? <Tabs /> : null}
      </>
    );
    expect(first.type).toBe(Header);
    expect(rest).toBeNull();
  });

  it('copes with no content', () => {
    expect(splitTopbarContent(undefined)).toEqual([undefined, null]);
    expect(splitTopbarContent(null)).toEqual([null, null]);
  });
});
