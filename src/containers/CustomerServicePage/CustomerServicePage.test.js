import React from 'react';
import '@testing-library/jest-dom';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';

import configureStore from '../../store';
import configHeroDrop from '../../config/configHeroDrop';
import configHeroDropHelp from '../../config/configHeroDropHelp';
import configCapeSwapBuying from '../../config/configCapeSwapBuying';
import configRepairPartners from '../../config/configRepairPartners';
import { createCurrentUser } from '../../util/testData';
import { getPolicyLinkProps } from '../../util/heroDropPolicy';
import {
  getRouteConfiguration,
  renderWithProviders as render,
  testingLibrary,
  TestProvider,
} from '../../util/testHelpers';
import enMessages from '../../translations/en.json';

import CustomerServicePage from './CustomerServicePage';
import { linkTargetsOf, questionIdsOf, topicAnchor } from './CustomerServicePage.helpers';

const { screen, within, act, userEvent } = testingLibrary;

const { topics, popular, links } = configHeroDropHelp;
const EMAIL = configHeroDrop.supportEmail;
const ORDERS = '/inbox/orders';

// The header loads parts of itself a moment later, so each render waits for that.
const renderPage = async options => {
  let result;
  await act(async () => {
    result = render(<CustomerServicePage />, options);
  });
  return result;
};

const signedInState = () => {
  const base = configureStore({}).getState();
  const currentUser = createCurrentUser('buyer-1');
  currentUser.attributes.profile.firstName = 'Sam';
  return {
    ...base,
    auth: { ...base.auth, isAuthenticated: true },
    user: { ...base.user, currentUser },
  };
};

const section = titleKey =>
  screen.getByRole('heading', { level: 2, name: titleKey }).closest('section');

const hrefsIn = element =>
  within(element)
    .getAllByRole('link')
    .map(link => link.getAttribute('href'));

// In tests every text is shown as its own key
describe('CustomerServicePage', () => {
  it('has the trail, the title and the six sections in order', async () => {
    await renderPage();
    const main = screen.getByRole('main');

    const trail = within(main).getByRole('navigation', {
      name: 'HeroDrop.customerService.trailLabel',
    });
    expect(within(trail).getByRole('link')).toHaveAttribute('href', '/');
    expect(within(trail).getByText('HeroDrop.customerService.title')).toBeInTheDocument();

    expect(
      within(main).getByRole('heading', { level: 1, name: 'HeroDrop.customerService.title' })
    ).toBeInTheDocument();

    const sectionTitles = within(main)
      .getAllByRole('heading', { level: 2 })
      .map(heading => heading.textContent);
    expect(sectionTitles).toEqual([
      'HeroDrop.customerService.search.title',
      'HeroDrop.customerService.suggestions.title',
      'HeroDrop.customerService.browse.title',
      'HeroDrop.customerService.contact.title',
      'HeroDrop.customerService.options.title',
      'HeroDrop.customerService.topics.title',
    ]);
  });

  it('asks a signed-out visitor to log in, and comes back here after', async () => {
    await renderPage();

    const column = screen.getByTestId('help-account-signed-out');
    expect(within(column).getByText('HeroDrop.customerService.account.logInText')).toBeVisible();
    expect(
      within(column)
        .getByText('HeroDrop.customerService.account.logIn')
        .closest('a')
    ).toHaveAttribute('href', '/login');
    expect(
      within(column)
        .getByText('HeroDrop.customerService.account.createAccount')
        .closest('a')
    ).toHaveAttribute('href', '/signup');
    expect(screen.queryByTestId('help-account-signed-in')).not.toBeInTheDocument();
  });

  it('greets a signed-in user by first name and links to their orders', async () => {
    await renderPage({
      initialState: signedInState(),
      messages: { 'HeroDrop.customerService.account.greeting': 'Hi {firstName}' },
    });

    const column = screen.getByTestId('help-account-signed-in');
    expect(within(column).getByText('Hi Sam')).toBeInTheDocument();
    expect(
      within(column)
        .getByText('HeroDrop.customerService.account.seeOrders')
        .closest('a')
    ).toHaveAttribute('href', ORDERS);
    expect(screen.queryByTestId('help-account-signed-out')).not.toBeInTheDocument();
  });

  it('has the six popular links, three in each column, each going to its question', async () => {
    await renderPage();

    const lists = within(section('HeroDrop.customerService.suggestions.title')).getAllByRole(
      'list'
    );
    expect(lists).toHaveLength(2);
    lists.forEach(list => expect(within(list).getAllByRole('link')).toHaveLength(3));

    const popularLinks = lists.flatMap(list => within(list).getAllByRole('link'));
    expect(popularLinks.map(link => link.textContent)).toEqual(popular.map(item => item.label));
    expect(popularLinks.map(link => link.getAttribute('href'))).toEqual([
      '/customer-service#item-not-arrived',
      '/customer-service#report-problem',
      '/customer-service#how-fees-work',
      '/customer-service#how-shipping-works',
      '/customer-service#create-account',
      '/customer-service#reset-password',
    ]);
  });

  it('opens the question a popular link goes to', async () => {
    const user = userEvent.setup();
    await renderPage();

    const button = screen.getByRole('button', { name: /forgot my password/i });
    expect(button).toHaveAttribute('aria-expanded', 'false');

    await user.click(screen.getByText('HeroDrop.customerService.popular.resetPassword'));
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(document.getElementById('reset-password-answer')).toBeVisible();
  });

  it('has six topic tiles that go to their topic in "Help topics"', async () => {
    await renderPage();

    const tiles = section('HeroDrop.customerService.browse.title');
    expect(hrefsIn(tiles)).toEqual([
      '/customer-service#topic-buying',
      '/customer-service#topic-selling',
      '/customer-service#topic-account',
      '/customer-service#topic-returns',
      '/customer-service#topic-shipping',
      '/customer-service#topic-fees',
    ]);
    topics.forEach(topic => {
      expect(document.getElementById(topicAnchor(topic.id))).toBeInTheDocument();
    });
  });

  it('writes an email to HeroDrop from "Contact us"', async () => {
    await renderPage();

    const card = section('HeroDrop.customerService.contact.title');
    const button = within(card).getByRole('link', {
      name: 'HeroDrop.customerService.contact.buttonLabel',
    });
    expect(button).toHaveAttribute('href', `mailto:${EMAIL}`);
    // The address itself lives in one place, configHeroDrop.supportEmail. The test only checks
    // that it is a whole email address, so changing it stays a one-line edit.
    expect(EMAIL).toMatch(/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i);
  });

  it('sends claims and missing items to the orders page, and links the returns rules', async () => {
    const listed = configRepairPartners.partners;
    configRepairPartners.partners = [
      { name: 'Comic Care', fixes: 'Comic restoration', contact: 'mailto:care@example.com' },
    ];
    try {
      await renderPage();

      const card = section('HeroDrop.customerService.options.title');
      // Then Seller help (fix #40) and What you can't sell (fix #39). The last one: CapeSwap
      // Repair Desk (20), "Something broke later? Fix it instead", once a partner is listed
      expect(hrefsIn(card)).toEqual([
        ORDERS,
        ORDERS,
        '/p/returns-and-refunds',
        '/help/sellers',
        '/prohibited-items',
        '/help/rights-owners',
        '/repair',
      ]);
    } finally {
      configRepairPartners.partners = listed;
    }
  });

  // User friction 50: the repair page would only say "Repair partners are coming soon"
  it('has no repair link while no repair partner is listed', async () => {
    const listed = configRepairPartners.partners;
    configRepairPartners.partners = [];
    try {
      await renderPage();

      const card = section('HeroDrop.customerService.options.title');
      expect(hrefsIn(card)).not.toContain('/repair');
      expect(hrefsIn(card)).toContain('/prohibited-items');
      expect(hrefsIn(card)).toContain('/help/rights-owners');
    } finally {
      configRepairPartners.partners = listed;
    }
  });

  it('shows the matching questions as the visitor types', async () => {
    const user = userEvent.setup();
    await renderPage();

    await user.type(screen.getByRole('searchbox'), 'refund');
    const results = screen.getByRole('list', {
      name: 'HeroDrop.customerService.search.resultsLabel',
    });
    const resultLinks = within(results).getAllByRole('link');
    expect(resultLinks.length).toBeGreaterThan(0);
    resultLinks.forEach(link =>
      expect(link.getAttribute('href')).toMatch(/^\/customer-service#[a-z0-9-]+$/)
    );
    expect(screen.getByRole('status')).toHaveTextContent('HeroDrop.customerService.search.count');
    expect(screen.queryByTestId('help-no-results')).not.toBeInTheDocument();

    // Enter goes to the best match and opens it
    const firstId = resultLinks[0].getAttribute('href').split('#')[1];
    await user.keyboard('{Enter}');
    expect(document.getElementById(`${firstId}-button`)).toHaveAttribute('aria-expanded', 'true');
  });

  it('offers the email address when nothing matches', async () => {
    const user = userEvent.setup();
    await renderPage();

    await user.type(screen.getByRole('searchbox'), 'zzzzqx');
    const noResults = screen.getByTestId('help-no-results');
    expect(noResults).toHaveTextContent('HeroDrop.customerService.search.noResults');
    expect(
      screen.queryByRole('list', { name: 'HeroDrop.customerService.search.resultsLabel' })
    ).not.toBeInTheDocument();
  });

  it('shows "No results. Email us at ..." with a link to write the email', async () => {
    const user = userEvent.setup();
    await renderPage({
      messages: {
        'HeroDrop.customerService.search.noResults':
          enMessages['HeroDrop.customerService.search.noResults'],
      },
    });

    await user.type(screen.getByRole('searchbox'), 'zzzzqx');
    const noResults = screen.getByTestId('help-no-results');
    expect(noResults).toHaveTextContent(`No results. Email us at ${EMAIL}`);
    expect(within(noResults).getByRole('link')).toHaveAttribute('href', `mailto:${EMAIL}`);
  });

  it('opens and closes a question, with the keyboard too', async () => {
    const user = userEvent.setup();
    await renderPage();

    const button = screen.getByRole('button', { name: /how do i buy/i });
    const answer = document.getElementById(button.getAttribute('aria-controls'));
    expect(answer).not.toBeVisible();

    await user.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(answer).toBeVisible();

    await user.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'false');

    button.focus();
    await user.keyboard('{Enter}');
    expect(button).toHaveAttribute('aria-expanded', 'true');
    await user.keyboard(' ');
    expect(button).toHaveAttribute('aria-expanded', 'false');
  });

  it('shows every question, and none of the notes meant only for the owner', async () => {
    const { container } = await renderPage();
    const text = container.textContent;

    topics.forEach(topic =>
      topic.questions.forEach(q => {
        expect(screen.getByRole('button', { name: q.question })).toBeInTheDocument();
        if (q.check) {
          expect(text).not.toContain(q.check);
        }
      })
    );
  });

  it('links every answer to a real page, an email or another question', async () => {
    const { container } = await renderPage();

    const answerLinks = Array.from(container.querySelectorAll('[id$="-answer"] a'));
    expect(answerLinks.length).toBeGreaterThan(0);
    answerLinks.forEach(link => {
      expect(link.getAttribute('href')).toMatch(/^(\/[a-z]|mailto:)/);
    });
  });
});

describe('questions that show only while their switch is on (Build 8)', () => {
  const { switchQuestions } = configHeroDropHelp;
  const flagIds = configCapeSwapBuying.flags.map(flag => flag.id);
  const allOn = () => ({
    initialState: {
      ...configureStore({}).getState(),
      capeswapBuying: { switches: Object.fromEntries(flagIds.map(id => [id, true])) },
    },
  });

  it('covers checkout, Price Check, offers and alerts', () => {
    expect(switchQuestions.map(entry => [entry.buying, entry.topic, entry.question.id])).toEqual([
      ['buyerPriceCheck', 'buying', 'price-check'],
      ['checkoutFast', 'buying', 'saved-addresses'],
      ['checkoutWallets', 'fees', 'apple-google-pay'],
      ['checkoutKlarna', 'fees', 'klarna'],
      ['offers', 'buying', 'make-offer'],
      ['offersAutopay', 'buying', 'offer-autopay'],
      ['offers', 'selling', 'offers-for-sellers'],
      ['alerts', 'buying', 'alerts'],
    ]);
  });

  it('names a real switch and a real topic, with its own address and real links', () => {
    const routes = getRouteConfiguration();
    const topicIds = topics.map(topic => topic.id);
    const baseIds = topics.flatMap(topic => topic.questions).map(q => q.id);
    const ids = switchQuestions.map(entry => entry.question.id);
    expect(new Set([...baseIds, ...ids]).size).toEqual(baseIds.length + ids.length);
    switchQuestions.forEach(({ topic, buying, question }) => {
      expect(flagIds).toContain(buying);
      expect(topicIds).toContain(topic);
      expect(question.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(question.question.trim().length).toBeGreaterThan(0);
      const lines = [question.answer].flat(2);
      expect(lines.length).toBeGreaterThan(0);
      lines.forEach(line => expect(typeof line).toEqual('string'));
      linkTargetsOf(question.answer).forEach(target => {
        if (target.startsWith('#')) {
          expect([...baseIds, ...ids]).toContain(target.slice(1));
        } else if (target !== 'email') {
          expect(Object.keys(links)).toContain(target);
          const link = links[target];
          expect(routes.some(route => route.name === (link.page || 'CMSPage'))).toBe(true);
        }
      });
    });
  });

  it('keeps to the word rules', () => {
    switchQuestions.forEach(({ question }) => {
      const words = `${question.question} ${[question.answer].flat(2).join(' ')}`;
      expect(words).not.toMatch(/authentic|verified|official|licensed|guaranteed real/i);
      expect(words).not.toMatch(/\bguests?\b|\brewards?\b|\bpremium\b|\bgold\b/i);
      expect(words).not.toMatch(/[^\s@()[\]]+@[^\s@()[\]]+\.[a-z]{2,}|mailto:/i);
    });
  });

  it('shows none of them while the switches are off', async () => {
    await renderPage();
    switchQuestions.forEach(({ question }) =>
      expect(screen.queryByRole('button', { name: question.question })).not.toBeInTheDocument()
    );
  });

  it('shows each one while its switch is on, without the notes for the owner', async () => {
    const { container } = await renderPage(allOn());
    const text = container.textContent;
    switchQuestions.forEach(({ question }) => {
      expect(screen.getByRole('button', { name: question.question })).toBeInTheDocument();
      if (question.check) {
        expect(text).not.toContain(question.check);
      }
    });
    // The answers' links go to real pages
    const hrefs = Array.from(container.querySelectorAll('[id$="-answer"] a')).map(link =>
      link.getAttribute('href')
    );
    expect(hrefs).toContain('/inbox/offers');
    expect(hrefs).toContain('/account/alerts');
    expect(hrefs).toContain('/email-settings');
  });

  it('shows only the questions of the switches that are on', async () => {
    await renderPage({
      initialState: {
        ...configureStore({}).getState(),
        capeswapBuying: { switches: { alerts: true } },
      },
    });
    expect(
      screen.getByRole('button', { name: 'How do I get told when an item is listed?' })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'How do I make an offer?' })
    ).not.toBeInTheDocument();
  });
});

describe('the questions and answers file', () => {
  const routes = getRouteConfiguration();
  const routeExists = name => routes.some(route => route.name === name);
  const allQuestions = topics.flatMap(topic => topic.questions);
  const ids = allQuestions.map(q => q.id);

  it('has the six topics in the order of the tiles, each with 3 to 5 questions', () => {
    expect(topics.map(topic => topic.id)).toEqual([
      'buying',
      'selling',
      'account',
      'returns',
      'shipping',
      'fees',
    ]);
    topics.forEach(topic => {
      expect(topic.questions.length).toBeGreaterThanOrEqual(3);
      expect(topic.questions.length).toBeLessThanOrEqual(5);
    });
  });

  it('gives every question its own short address', () => {
    expect(new Set(ids).size).toEqual(ids.length);
    ids.forEach(id => expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/));
    topics.forEach(topic => expect(ids).not.toContain(topicAnchor(topic.id)));
    expect(questionIdsOf(topics).size).toEqual(ids.length);
  });

  it('has a question and an answer in every entry', () => {
    allQuestions.forEach(q => {
      expect(typeof q.question).toEqual('string');
      expect(q.question.trim().length).toBeGreaterThan(0);
      const lines = [q.answer].flat(2);
      expect(lines.length).toBeGreaterThan(0);
      lines.forEach(line => expect(typeof line).toEqual('string'));
    });
  });

  it('only links to things that exist', () => {
    const anchors = new Set([...ids, ...topics.map(topic => topicAnchor(topic.id))]);
    allQuestions.forEach(q => {
      linkTargetsOf(q.answer).forEach(target => {
        if (target.startsWith('#')) {
          expect(anchors.has(target.slice(1))).toBe(true);
        } else if (target !== 'email') {
          expect(Object.keys(links)).toContain(target);
        }
      });
    });

    Object.values(links).forEach(link => {
      if (link.policy) {
        const props = getPolicyLinkProps(link.policy);
        expect(props).not.toBeNull();
        expect(routeExists(props.name)).toBe(true);
      } else {
        expect(routeExists(link.page)).toBe(true);
      }
    });

    popular.forEach(item => expect(ids).toContain(item.question));
    topics
      .filter(topic => topic.rules)
      .forEach(topic => expect(getPolicyLinkProps(topic.rules)).not.toBeNull());
  });

  it('does not mention guest buying, Rewards, Premium or Gold', () => {
    allQuestions.forEach(q => {
      const words = `${q.question} ${[q.answer].flat(2).join(' ')}`;
      expect(words).not.toMatch(/\bguests?\b|\brewards?\b|\bpremium\b|\bgold\b/i);
    });
  });

  it('never types an email address: email links read the one setting', () => {
    const typedEmail = /[^\s@()[\]]+@[^\s@()[\]]+\.[a-z]{2,}|mailto:/i;
    allQuestions.forEach(q => {
      expect(`${q.question} ${[q.answer].flat(2).join(' ')}`).not.toMatch(typedEmail);
    });
    expect(JSON.stringify(links)).not.toMatch(typedEmail);
    Object.keys(enMessages)
      .filter(id => id.startsWith('HeroDrop.'))
      .forEach(id => expect(enMessages[id]).not.toMatch(typedEmail));
  });

  it('has a text in en.json for every heading, button and label, and none left unused', () => {
    const fixed = [
      'pageTitle',
      'pageDescription',
      'trailLabel',
      'trailHome',
      'title',
      'search.title',
      'search.label',
      'search.placeholder',
      'search.button',
      'search.count',
      'search.noResults',
      'search.resultsLabel',
      'suggestions.title',
      'account.logInText',
      'account.logIn',
      'account.noAccount',
      'account.createAccount',
      'account.greeting',
      'account.greetingNoName',
      'account.seeOrders',
      'browse.title',
      'contact.title',
      'contact.text',
      'contact.button',
      'contact.buttonLabel',
      'options.title',
      'options.startClaim',
      'options.notArrived',
      'options.returnsRules',
      'options.sellerHelp',
      'options.prohibitedItems',
      'options.rightsOwners',
      'topics.title',
    ].map(key => `HeroDrop.customerService.${key}`);
    const idsOnPage = [
      ...fixed,
      ...popular.map(item => item.label),
      ...topics.map(topic => `HeroDrop.customerService.topic.${topic.id}`),
      ...topics
        .filter(topic => topic.rules)
        .map(topic => `HeroDrop.customerService.rules.${topic.rules}`),
    ];

    idsOnPage.forEach(id => {
      expect(typeof enMessages[id]).toEqual('string');
      expect(enMessages[id].length).toBeGreaterThan(0);
    });

    const idsInFile = Object.keys(enMessages).filter(id =>
      id.startsWith('HeroDrop.customerService.')
    );
    expect(idsInFile.sort()).toEqual([...idsOnPage].sort());

    expect(enMessages['HeroDrop.customerService.search.placeholder']).toEqual('Search help');
    expect(enMessages['HeroDrop.footer.link.customerService']).toEqual('Customer Service');
    expect(typeof enMessages['HeroDrop.topbar.help']).toEqual('string');
  });

  it('lives at /customer-service', () => {
    const route = routes.find(r => r.name === 'CustomerServicePage');
    expect(route.path).toEqual('/customer-service');
  });
});

// User friction: the server draws every page signed out, while the browser already knows who is
// signed in on its first draw. Anything that differs makes React throw the server's page away
// and draw it again (errors 418 and 425 in the console), which happened here for a signed-in
// visitor because of "Hi Sam" in "Suggestions for you".
describe('CustomerServicePage: when the page wakes up in the browser', () => {
  const page = state => (
    <TestProvider initialState={state} messages={enMessages}>
      <CustomerServicePage />
    </TestProvider>
  );
  const serverState = () => configureStore({}).getState();
  const drawn = state => renderToString(page(state));

  // React warns that layout effects do nothing on the server, because this "server" draw runs
  // where a browser window exists. That says nothing about the page; anything else is kept.
  let complaints;
  let consoleError;
  beforeEach(() => {
    complaints = [];
    consoleError = jest.spyOn(console, 'error').mockImplementation((...args) => {
      if (!String(args[0]).includes('useLayoutEffect does nothing on the server')) {
        complaints.push(args);
      }
    });
  });
  afterEach(() => {
    consoleError.mockRestore();
  });

  it('first draws the page for a signed-in visitor exactly as the server drew it', () => {
    const onServer = drawn(serverState());
    expect(drawn(signedInState())).toEqual(onServer);
    expect(complaints).toEqual([]);
  });

  it('keeps the server’s page for a signed-in visitor, then greets them', async () => {
    const container = document.createElement('div');
    container.innerHTML = drawn(serverState());
    document.body.appendChild(container);
    const serverMain = container.querySelector('main');
    const recoverableErrors = [];
    let root;
    await act(async () => {
      root = hydrateRoot(container, page(signedInState()), {
        onRecoverableError: e => recoverableErrors.push(e),
      });
    });

    expect(recoverableErrors).toEqual([]);
    expect(complaints).toEqual([]);
    // The very page the server drew is still there: nothing was drawn again
    expect(container.querySelector('main')).toBe(serverMain);
    // The visitor's own column took the place of "Log in"
    expect(within(serverMain).getByTestId('help-account-signed-in')).toHaveTextContent('Hi Sam');
    expect(within(serverMain).queryByTestId('help-account-signed-out')).toBeNull();

    act(() => root.unmount());
    container.remove();
  });
});
