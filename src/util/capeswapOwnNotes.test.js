import { ownNoteOf } from './capeswapOwnNotes';

const user = profile => ({ attributes: { profile } });

describe('CapeSwap private notes: what the signed-in member reads', () => {
  it('reads private data, and metadata only for a note that was not moved yet', () => {
    const note = { by: 'a' };
    expect(ownNoteOf(user({ privateData: { capeswapInvite: note } }), 'capeswapInvite')).toBe(note);
    expect(ownNoteOf(user({ metadata: { capeswapInvite: note } }), 'capeswapInvite')).toBe(note);
    const both = user({
      privateData: { capeswapInvite: note },
      metadata: { capeswapInvite: { by: 'b' } },
    });
    expect(ownNoteOf(both, 'capeswapInvite')).toBe(note);
    expect(ownNoteOf(user({}), 'capeswapInvite')).toBeUndefined();
    expect(ownNoteOf(null, 'capeswapInvite')).toBeUndefined();
  });
});
