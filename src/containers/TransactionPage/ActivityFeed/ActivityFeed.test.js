import React from 'react';
import '@testing-library/jest-dom';

import { types as sdkTypes } from '../../../util/sdkLoader';
import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';
import {
  fakeIntl,
  createUser,
  createCurrentUser,
  createMessage,
  createListing,
  createTransaction,
} from '../../../util/testData';

import {
  TX_TRANSITION_ACTOR_CUSTOMER,
  TX_TRANSITION_ACTOR_PROVIDER,
  TX_TRANSITION_ACTOR_OPERATOR,
  getProcess,
} from '../../../transactions/transaction';

import { ActivityFeed } from './ActivityFeed';

const processTransitions = getProcess('default-purchase')?.transitions;
const { UUID } = sdkTypes;

const { screen, within, fireEvent } = testingLibrary;
const noop = () => null;

const createFileAttachment = (id, fileName) => ({
  id: new UUID(id),
  file: {
    attributes: {
      name: fileName,
      state: 'available',
      deleted: false,
      size: 100 * 1024,
    },
  },
});

const createPendingFileAttachment = (id, fileName) => ({
  id: new UUID(id),
  file: {
    attributes: {
      name: fileName,
      state: 'pendingVerification',
      deleted: false,
      size: 100 * 1024,
    },
  },
});

const createFailedFileAttachment = (id, fileName) => ({
  id: new UUID(id),
  file: {
    attributes: {
      name: fileName,
      state: 'verificationFailed',
      deleted: false,
      size: 100 * 1024,
    },
  },
});

export const createTxTransition = options => {
  return {
    createdAt: new Date(Date.UTC(2023, 4, 1)),
    by: TX_TRANSITION_ACTOR_CUSTOMER,
    transition: processTransitions.REQUEST_PAYMENT,
    ...options,
  };
};

describe('ActivityFeed', () => {
  it('verify that messages and relevant transition are shown', () => {
    const customer = createUser('user1');
    const provider = createUser('user2');
    const listing = createListing('listing');
    const props = {
      messages: [
        createMessage(
          'msg1',
          { content: 'message 1', createdAt: new Date(Date.UTC(2023, 10, 9, 8, 12)) },
          { sender: customer }
        ),
        createMessage(
          'msg2',
          { content: 'message 2', createdAt: new Date(Date.UTC(2023, 10, 10, 8, 12)) },
          { sender: provider }
        ),
      ],
      transaction: createTransaction({
        id: 'tx1',
        customer,
        provider,
        listing,
        lastTransitionedAt: new Date(Date.UTC(2023, 4, 1)),
        transitions: [
          createTxTransition({
            createdAt: new Date(Date.UTC(2023, 4, 1)),
            by: TX_TRANSITION_ACTOR_CUSTOMER,
            transition: processTransitions.REQUEST_PAYMENT,
          }),
          createTxTransition({
            createdAt: new Date(Date.UTC(2023, 4, 1, 0, 0, 1)),
            by: TX_TRANSITION_ACTOR_CUSTOMER,
            transition: processTransitions.CONFIRM_PAYMENT,
          }),
        ],
      }),
      stateData: {
        processName: 'default-purchase',
        processState: 'inquiry',
      },
      currentUser: createCurrentUser('user2'),
      hasOlderMessages: false,
      fetchMessagesInProgress: false,
      onOpenReviewModal: noop,
      onShowOlderMessages: noop,
      intl: fakeIntl,
    };

    render(<ActivityFeed {...props} />);

    const list = screen.getByRole('list');
    expect(list).toBeInTheDocument();

    const fragment = within(list);
    const items = fragment.getAllByRole('listitem');
    // 1 transition and 2 messages
    expect(items.length).toBe(3);

    // Find processTransitions.CONFIRM_PAYMENT
    // The first relevant transition in the process
    const firstLI = within(items[0]);
    expect(
      firstLI.getByText('TransactionPage.ActivityFeed.default-purchase.purchased')
    ).toBeInTheDocument();
    expect(firstLI.getByText('2023-05-01')).toBeInTheDocument();

    // Find first message
    const firstMsg = within(items[1]);
    expect(firstMsg.getByText('message 1')).toBeInTheDocument();
    expect(firstMsg.getByText('2023-11-09')).toBeInTheDocument();

    // Find first message
    const secondMsg = within(items[2]);
    expect(secondMsg.getByText('message 2')).toBeInTheDocument();
    expect(secondMsg.getByText('2023-11-10')).toBeInTheDocument();
  });

  // CapeSwap offers (Build 6B): the server pays an accepted offer with the buyer's saved card.
  // The step is run by the operator, but it is the buyer's order.
  describe('an offer paid automatically', () => {
    const feedFor = viewer => {
      const customer = createUser('user1');
      const provider = createUser('user2');
      const formatMessage = jest.fn(message => message.id);
      render(
        <ActivityFeed
          messages={[]}
          transaction={createTransaction({
            id: 'tx-autopaid',
            customer,
            provider,
            listing: createListing('listing'),
            lastTransitionedAt: new Date(Date.UTC(2023, 4, 1)),
            transitions: [
              createTxTransition({
                createdAt: new Date(Date.UTC(2023, 4, 1)),
                by: TX_TRANSITION_ACTOR_CUSTOMER,
                transition: processTransitions.MAKE_OFFER_1,
              }),
              createTxTransition({
                createdAt: new Date(Date.UTC(2023, 4, 1, 0, 0, 1)),
                by: TX_TRANSITION_ACTOR_PROVIDER,
                transition: processTransitions.ACCEPT_OFFER_1,
              }),
              createTxTransition({
                createdAt: new Date(Date.UTC(2023, 4, 1, 0, 0, 2)),
                by: TX_TRANSITION_ACTOR_OPERATOR,
                transition: processTransitions.AUTOPAY_OFFER,
              }),
            ],
          })}
          stateData={{ processName: 'default-purchase', processState: 'purchased' }}
          currentUser={createCurrentUser(viewer)}
          hasOlderMessages={false}
          fetchMessagesInProgress={false}
          onOpenReviewModal={noop}
          onShowOlderMessages={noop}
          intl={{ ...fakeIntl, formatMessage }}
        />
      );
      const placed = formatMessage.mock.calls.filter(
        ([message]) => message.id === 'TransactionPage.ActivityFeed.default-purchase.purchased'
      );
      return { placed, items: within(screen.getByRole('list')).getAllByRole('listitem') };
    };

    it('tells the buyer that they placed the order', () => {
      const { placed, items } = feedFor('user1');
      // Only the payment shows, as for any order
      expect(items.length).toBe(1);
      expect(placed.length).toBe(1);
      expect(placed[0][1].actor).toBe('you');
    });

    it('tells the seller that the buyer placed the order', () => {
      const { placed, items } = feedFor('user2');
      expect(items.length).toBe(1);
      expect(placed.length).toBe(1);
      const { actor, otherUsersName } = placed[0][1];
      // The buyer's name, never "you" and never "operator"
      expect(typeof actor).not.toBe('string');
      expect(actor).toBe(otherUsersName);
      expect(otherUsersName.props.user.id.uuid).toBe('user1');
    });
  });

  // Klarna at checkout (CHECKOUT_KLARNA): the buyer paid at Klarna. The order is finished by
  // the buyer's own return page, or by CapeSwap's server when the buyer never came back. Either
  // way it is the buyer's order.
  describe('an order paid with Klarna', () => {
    const feedFor = (viewer, finishedBy) => {
      const customer = createUser('user1');
      const provider = createUser('user2');
      const formatMessage = jest.fn(message => message.id);
      render(
        <ActivityFeed
          messages={[]}
          transaction={createTransaction({
            id: 'tx-klarna',
            customer,
            provider,
            listing: createListing('listing'),
            lastTransitionedAt: new Date(Date.UTC(2023, 4, 1)),
            transitions: [
              createTxTransition({
                createdAt: new Date(Date.UTC(2023, 4, 1)),
                by: TX_TRANSITION_ACTOR_CUSTOMER,
                transition: processTransitions.REQUEST_KLARNA_PAYMENT,
              }),
              createTxTransition({
                createdAt: new Date(Date.UTC(2023, 4, 1, 0, 0, 1)),
                by: finishedBy,
                transition:
                  finishedBy === TX_TRANSITION_ACTOR_OPERATOR
                    ? processTransitions.OPERATOR_CONFIRM_KLARNA_PAYMENT
                    : processTransitions.CONFIRM_KLARNA_PAYMENT,
              }),
            ],
          })}
          stateData={{ processName: 'default-purchase', processState: 'purchased' }}
          currentUser={createCurrentUser(viewer)}
          hasOlderMessages={false}
          fetchMessagesInProgress={false}
          onOpenReviewModal={noop}
          onShowOlderMessages={noop}
          intl={{ ...fakeIntl, formatMessage }}
        />
      );
      const placed = formatMessage.mock.calls.filter(
        ([message]) => message.id === 'TransactionPage.ActivityFeed.default-purchase.purchased'
      );
      return { placed, items: within(screen.getByRole('list')).getAllByRole('listitem') };
    };

    it.each([
      ['the buyer came back', TX_TRANSITION_ACTOR_CUSTOMER],
      ["the server finished it because the buyer didn't come back", TX_TRANSITION_ACTOR_OPERATOR],
    ])('tells the buyer that they placed the order (%s)', (name, finishedBy) => {
      const { placed, items } = feedFor('user1', finishedBy);
      // Only the payment shows, as for a card order
      expect(items.length).toBe(1);
      expect(placed.length).toBe(1);
      expect(placed[0][1].actor).toBe('you');
    });

    it.each([
      ['the buyer came back', TX_TRANSITION_ACTOR_CUSTOMER],
      ["the server finished it because the buyer didn't come back", TX_TRANSITION_ACTOR_OPERATOR],
    ])('tells the seller that the buyer placed the order (%s)', (name, finishedBy) => {
      const { placed, items } = feedFor('user2', finishedBy);
      expect(items.length).toBe(1);
      expect(placed.length).toBe(1);
      const { actor, otherUsersName } = placed[0][1];
      // The buyer's name, never "you" and never "operator"
      expect(typeof actor).not.toBe('string');
      expect(actor).toBe(otherUsersName);
      expect(otherUsersName.props.user.id.uuid).toBe('user1');
    });
  });

  it('hide message if the sender is banned', () => {
    const customer = createUser('user1', { banned: true });
    const provider = createUser('user2');
    const listing = createListing('listing');
    const props = {
      messages: [
        createMessage(
          'msg1',
          { content: 'message 1', createdAt: new Date(Date.UTC(2023, 10, 9, 8, 12)) },
          { sender: customer }
        ),
        createMessage(
          'msg2',
          { content: 'message 2', createdAt: new Date(Date.UTC(2023, 10, 10, 8, 12)) },
          { sender: provider }
        ),
      ],
      transaction: createTransaction({
        id: 'tx1',
        customer,
        provider,
        listing,
        lastTransitionedAt: new Date(Date.UTC(2023, 4, 1)),
        transitions: [
          createTxTransition({
            createdAt: new Date(Date.UTC(2023, 4, 1)),
            by: TX_TRANSITION_ACTOR_CUSTOMER,
            transition: processTransitions.INQUIRE,
          }),
        ],
      }),
      stateData: {
        processName: 'default-purchase',
        processState: 'inquiry',
      },
      currentUser: createCurrentUser('user2'),
      hasOlderMessages: false,
      fetchMessagesInProgress: false,
      onOpenReviewModal: noop,
      onShowOlderMessages: noop,
      intl: fakeIntl,
    };

    render(<ActivityFeed {...props} />);

    const list = screen.getByRole('list');
    expect(list).toBeInTheDocument();

    const fragment = within(list);
    const items = fragment.getAllByRole('listitem');
    // 1 transition and 2 messages
    expect(items.length).toBe(2);

    // Ensure that first message sent by a banned user
    // is replaced with marketplace text key
    const firstMsg = within(items[0]);
    expect(firstMsg.getByText('TransactionPage.messageSenderBanned')).toBeInTheDocument();
    expect(firstMsg.getByText('2023-11-09')).toBeInTheDocument();

    // Find second message
    const secondMsg = within(items[1]);
    expect(secondMsg.getByText('message 2')).toBeInTheDocument();
    expect(secondMsg.getByText('2023-11-10')).toBeInTheDocument();
  });
});

describe('ActivityFeed file display and download', () => {
  it('own message with one attached file renders the file name and icon', () => {
    const customer = createUser('user1');
    const provider = createUser('user2');
    const listing = createListing('listing');

    const props = {
      messages: [
        createMessage(
          'msg1',
          { content: 'hello', createdAt: new Date(Date.UTC(2023, 10, 9, 8, 12)) },
          { sender: provider, publicFileAttachments: [createFileAttachment('pf1', 'invoice.pdf')] }
        ),
      ],
      transaction: createTransaction({
        id: 'tx1',
        customer,
        provider,
        listing,
        lastTransitionedAt: new Date(Date.UTC(2023, 4, 1)),
        transitions: [],
      }),
      stateData: { processName: 'default-purchase', processState: 'inquiry' },
      currentUser: createCurrentUser('user2'),
      hasOlderMessages: false,
      fetchMessagesInProgress: false,
      onOpenReviewModal: noop,
      onShowOlderMessages: noop,
      allowFiles: true,
      onDownloadFile: noop,
      intl: fakeIntl,
    };

    render(<ActivityFeed {...props} />);

    expect(screen.getByText('invoice')).toBeInTheDocument();
    expect(screen.getByText('.pdf')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'FileAttachments.downloadFile' })
    ).toBeInTheDocument();
  });
  it('own message with one attached file renders an error instead of file links when files are not allowed', () => {
    const customer = createUser('user1');
    const provider = createUser('user2');
    const listing = createListing('listing');

    const props = {
      messages: [
        createMessage(
          'msg1',
          { content: 'hello', createdAt: new Date(Date.UTC(2023, 10, 9, 8, 12)) },
          { sender: provider, publicFileAttachments: [createFileAttachment('pf1', 'invoice.pdf')] }
        ),
      ],
      transaction: createTransaction({
        id: 'tx1',
        customer,
        provider,
        listing,
        lastTransitionedAt: new Date(Date.UTC(2023, 4, 1)),
        transitions: [],
      }),
      stateData: { processName: 'default-purchase', processState: 'inquiry' },
      currentUser: createCurrentUser('user2'),
      hasOlderMessages: false,
      fetchMessagesInProgress: false,
      onOpenReviewModal: noop,
      onShowOlderMessages: noop,
      allowFiles: false,
      onDownloadFile: noop,
      intl: fakeIntl,
    };

    render(<ActivityFeed {...props} />);

    expect(screen.queryByText('invoice')).not.toBeInTheDocument();
    expect(screen.queryByText('.pdf')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'FileAttachments.downloadFile' })
    ).not.toBeInTheDocument();
    expect(screen.getByText('TransactionPage.messageFilesDisabled')).toBeInTheDocument();
  });

  it('own message with no publicFileAttachments array renders no file links', () => {
    const customer = createUser('user1');
    const provider = createUser('user2');
    const listing = createListing('listing');
    const props = {
      messages: [
        createMessage(
          'msg1',
          { content: 'hello', createdAt: new Date(Date.UTC(2023, 10, 9, 8, 12)) },
          { sender: provider, publicFileAttachments: [] }
        ),
      ],
      transaction: createTransaction({
        id: 'tx1',
        customer,
        provider,
        listing,
        lastTransitionedAt: new Date(Date.UTC(2023, 4, 1)),
        transitions: [],
      }),
      stateData: { processName: 'default-purchase', processState: 'inquiry' },
      currentUser: createCurrentUser('user2'),
      hasOlderMessages: false,
      fetchMessagesInProgress: false,
      onOpenReviewModal: noop,
      onShowOlderMessages: noop,
      allowFiles: true,
      onDownloadFile: noop,
      intl: fakeIntl,
    };

    render(<ActivityFeed {...props} />);

    expect(
      screen.queryByRole('button', { name: 'FileAttachments.downloadFile' })
    ).not.toBeInTheDocument();
  });

  it('own message with multiple attached files renders all file names and icons', () => {
    const customer = createUser('user1');
    const provider = createUser('user2');
    const listing = createListing('listing');

    const props = {
      messages: [
        createMessage(
          'msg1',
          { content: 'hello', createdAt: new Date(Date.UTC(2023, 10, 9, 8, 12)) },
          {
            sender: provider,
            publicFileAttachments: [
              createFileAttachment('pf1', 'invoice.pdf'),
              createFileAttachment('pf2', 'photo.jpg'),
            ],
          }
        ),
      ],
      transaction: createTransaction({
        id: 'tx1',
        customer,
        provider,
        listing,
        lastTransitionedAt: new Date(Date.UTC(2023, 4, 1)),
        transitions: [],
      }),
      stateData: { processName: 'default-purchase', processState: 'inquiry' },
      currentUser: createCurrentUser('user2'),
      hasOlderMessages: false,
      fetchMessagesInProgress: false,
      onOpenReviewModal: noop,
      onShowOlderMessages: noop,
      allowFiles: true,
      onDownloadFile: noop,
      intl: fakeIntl,
    };

    render(<ActivityFeed {...props} />);

    expect(screen.getByText('invoice')).toBeInTheDocument();
    expect(screen.getByText('.pdf')).toBeInTheDocument();
    expect(screen.getByText('photo')).toBeInTheDocument();
    expect(screen.getByText('.jpg')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'FileAttachments.downloadFile' })).toHaveLength(2);
  });

  it('message from another user renders file links when publicFileAttachments is present', () => {
    const customer = createUser('user1');
    const provider = createUser('user2');
    const listing = createListing('listing');

    const props = {
      messages: [
        createMessage(
          'msg1',
          { content: 'hello', createdAt: new Date(Date.UTC(2023, 10, 9, 8, 12)) },
          { sender: customer, publicFileAttachments: [createFileAttachment('pf1', 'spec.pdf')] }
        ),
      ],
      transaction: createTransaction({
        id: 'tx1',
        customer,
        provider,
        listing,
        lastTransitionedAt: new Date(Date.UTC(2023, 4, 1)),
        transitions: [],
      }),
      stateData: { processName: 'default-purchase', processState: 'inquiry' },
      currentUser: createCurrentUser('user2'),
      hasOlderMessages: false,
      fetchMessagesInProgress: false,
      onOpenReviewModal: noop,
      onShowOlderMessages: noop,
      allowFiles: true,
      onDownloadFile: noop,
      intl: fakeIntl,
    };

    render(<ActivityFeed {...props} />);

    expect(screen.getByText('spec')).toBeInTheDocument();
  });

  it('only clicking a file link calls onDownloadFile with the fileAttachmentId', () => {
    const onDownloadFile = jest.fn();

    const customer = createUser('user1');
    const provider = createUser('user2');
    const listing = createListing('listing');
    const props = {
      messages: [
        createMessage(
          'msg1',
          { content: 'hello', createdAt: new Date(Date.UTC(2023, 10, 9, 8, 12)) },
          {
            sender: provider,
            publicFileAttachments: [createFileAttachment('pf-uuid-1', 'report.pdf')],
          }
        ),
      ],
      transaction: createTransaction({
        id: 'tx1',
        customer,
        provider,
        listing,
        lastTransitionedAt: new Date(Date.UTC(2023, 4, 1)),
        transitions: [],
      }),
      stateData: { processName: 'default-purchase', processState: 'inquiry' },
      currentUser: createCurrentUser('user2'),
      hasOlderMessages: false,
      fetchMessagesInProgress: false,
      onOpenReviewModal: noop,
      allowFiles: true,
      onShowOlderMessages: noop,
      onDownloadFile,
      intl: fakeIntl,
    };

    render(<ActivityFeed {...props} />);

    expect(onDownloadFile).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('report'));
    expect(onDownloadFile).toHaveBeenCalledTimes(1);
    expect(onDownloadFile).toHaveBeenCalledWith(expect.objectContaining({ uuid: 'pf-uuid-1' }));
  });

  it('clicking the second of two file links calls onDownloadFile with the correct id', () => {
    const onDownloadFile = jest.fn();

    const customer = createUser('user1');
    const provider = createUser('user2');
    const listing = createListing('listing');
    const props = {
      messages: [
        createMessage(
          'msg1',
          { content: 'hello', createdAt: new Date(Date.UTC(2023, 10, 9, 8, 12)) },
          {
            sender: provider,
            publicFileAttachments: [
              createFileAttachment('pf-uuid-1', 'first.pdf'),
              createFileAttachment('pf-uuid-2', 'second.pdf'),
            ],
          }
        ),
      ],
      transaction: createTransaction({
        id: 'tx1',
        customer,
        provider,
        listing,
        lastTransitionedAt: new Date(Date.UTC(2023, 4, 1)),
        transitions: [],
      }),
      stateData: { processName: 'default-purchase', processState: 'inquiry' },
      currentUser: createCurrentUser('user2'),
      hasOlderMessages: false,
      fetchMessagesInProgress: false,
      onOpenReviewModal: noop,
      allowFiles: true,
      onShowOlderMessages: noop,
      onDownloadFile,
      intl: fakeIntl,
    };

    render(<ActivityFeed {...props} />);

    expect(onDownloadFile).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('second'));
    expect(onDownloadFile).toHaveBeenCalledTimes(1);
    expect(onDownloadFile).toHaveBeenCalledWith(expect.objectContaining({ uuid: 'pf-uuid-2' }));
    expect(onDownloadFile).not.toHaveBeenCalledWith(expect.objectContaining({ uuid: 'pf-uuid-1' }));
  });
});

describe('ActivityFeed file verification states', () => {
  const customer = createUser('user1');
  const provider = createUser('user2');

  const makeBaseProps = messages => ({
    messages,
    transaction: createTransaction({
      id: 'tx1',
      customer,
      provider,
      listing: createListing('listing'),
      lastTransitionedAt: new Date(Date.UTC(2023, 4, 1)),
      transitions: [],
    }),
    stateData: { processName: 'default-purchase', processState: 'inquiry' },
    currentUser: createCurrentUser('user2'),
    hasOlderMessages: false,
    fetchMessagesInProgress: false,
    onOpenReviewModal: noop,
    allowFiles: true,
    onShowOlderMessages: noop,
    onDownloadFile: noop,
    intl: fakeIntl,
  });

  it('own message with pending files shows spinner icon and pending verification note', () => {
    const props = makeBaseProps([
      createMessage(
        'msg1',
        { content: 'hello', createdAt: new Date(Date.UTC(2023, 10, 9, 8, 12)) },
        {
          sender: provider,
          publicFileAttachments: [createPendingFileAttachment('pf-pending-1', 'contract.pdf')],
        }
      ),
    ]);

    render(<ActivityFeed {...props} />);

    expect(screen.getByText('contract')).toBeInTheDocument();
    expect(screen.getByText('Message.pendingVerificationNote')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'FileAttachments.downloadFile' })
    ).not.toBeInTheDocument();
    expect(screen.queryByText('Message.securityCheckFailedNote')).not.toBeInTheDocument();
  });

  it('own message with failed files shows error icon and security check failed note', () => {
    const props = makeBaseProps([
      createMessage(
        'msg1',
        { content: 'hello', createdAt: new Date(Date.UTC(2023, 10, 9, 8, 12)) },
        {
          sender: provider,
          publicFileAttachments: [createFailedFileAttachment('pf-failed-1', 'suspicious.zip')],
        }
      ),
    ]);

    render(<ActivityFeed {...props} />);

    expect(screen.getByText('suspicious')).toBeInTheDocument();
    expect(screen.getByText('Message.securityCheckFailedNote')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'FileAttachments.downloadFile' })
    ).not.toBeInTheDocument();
    expect(screen.queryByText('Message.pendingVerificationNote')).not.toBeInTheDocument();
  });

  it('own message with mixed available and pending files shows pending verification note', () => {
    const props = makeBaseProps([
      createMessage(
        'msg1',
        { content: 'hello', createdAt: new Date(Date.UTC(2023, 10, 9, 8, 12)) },
        {
          sender: provider,
          publicFileAttachments: [
            createFileAttachment('pf-avail', 'ready.pdf'),
            createPendingFileAttachment('pf-pending', 'pending.pdf'),
          ],
        }
      ),
    ]);

    render(<ActivityFeed {...props} />);

    expect(screen.getByText('Message.pendingVerificationNote')).toBeInTheDocument();
    expect(screen.queryByText('Message.securityCheckFailedNote')).not.toBeInTheDocument();
  });

  it('own message with all available files shows no verification note', () => {
    const props = makeBaseProps([
      createMessage(
        'msg1',
        { content: 'hello', createdAt: new Date(Date.UTC(2023, 10, 9, 8, 12)) },
        {
          sender: provider,
          publicFileAttachments: [createFileAttachment('pf-avail', 'report.pdf')],
        }
      ),
    ]);

    render(<ActivityFeed {...props} />);

    expect(screen.queryByText('Message.pendingVerificationNote')).not.toBeInTheDocument();
    expect(screen.queryByText('Message.securityCheckFailedNote')).not.toBeInTheDocument();
  });

  it('other-party message with pending files is not shown in the feed', () => {
    const props = makeBaseProps([
      createMessage(
        'msg1',
        { content: 'hidden message', createdAt: new Date(Date.UTC(2023, 10, 9, 8, 12)) },
        {
          sender: customer,
          publicFileAttachments: [
            createPendingFileAttachment('pf-pending-other', 'pending-file.pdf'),
          ],
        }
      ),
    ]);

    render(<ActivityFeed {...props} />);

    expect(screen.queryByText('hidden message')).not.toBeInTheDocument();
    expect(screen.queryByText('pending-file')).not.toBeInTheDocument();
  });
});
