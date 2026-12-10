/**
 * CapeSwap off-site deal blocker (22 features, 1): does a chat message try to move the deal
 * or the payment off CapeSwap?
 *
 * findOffsite(text) looks for:
 *   - 'phone':   a phone number, also spaced out or written in words ("five five five ...")
 *   - 'email':   an email address, also written as "name at gmail dot com"
 *   - 'handle':  a social handle (@name) or the name of a chat or social app
 *   - 'link':    a web link (links to CapeSwap and to the carriers' tracking pages are fine)
 *   - 'payment': Zelle, Venmo, Cash App, PayPal, friends and family (F&F) and the like, also
 *                with tricks such as "z e l l e", "ze11e" or "ven.mo"
 *   - 'outside': words like "pay outside", "off the site", "skip the fees", "text me"
 *
 * It answers { blocked, kinds }. It never says what a person meant: it only spots the signs,
 * and the person can edit the message and send it again.
 *
 * One file, shared by the website (which stops the message before it is sent) and the server
 * (which checks every message again from Sharetribe's events, so the check can't be skipped).
 * It is a plain "module.exports" file with no imports, so the server can read it without a
 * build step.
 */

// ================ The word lists ================ //

// Payment apps and ways to pay that are not CapeSwap's checkout. One word each: "cash app"
// is found as "cashapp" (two words next to each other are also tried joined).
const PAYMENT_WORDS = [
  'zelle',
  'venmo',
  'cashapp',
  'paypal',
  'applecash',
  'westernunion',
  'moneygram',
  'wiretransfer',
  'banktransfer',
  'bitcoin',
  'crypto',
  'giftcard',
  'giftcards',
];

// Chat and social apps. ("Signal", "Line", "X" and "Snap" are left out: they are everyday
// words here. "ig" is handled on its own below.)
const SOCIAL_WORDS = [
  'instagram',
  'insta',
  'snapchat',
  'whatsapp',
  'telegram',
  'discord',
  'facebook',
  'fbmessenger',
  'tiktok',
  'twitter',
  'wechat',
  'kik',
];

// Email services, when someone spells an address out without the @
const EMAIL_WORDS = ['gmail', 'hotmail', 'icloud', 'protonmail', 'yahoomail'];

// Link shorteners and "pay me" links. Always stopped.
const SHORT_LINK_HOSTS = [
  'bit.ly',
  'tinyurl.com',
  't.co',
  'goo.gl',
  'linktr.ee',
  'discord.gg',
  'wa.me',
  't.me',
  'm.me',
  'paypal.me',
  'cash.app',
  'venmo.com',
  'ig.me',
];

// Endings that make "word.ending" a web address even without "http" or "www". (Endings that
// are also everyday words, like "shop", "store", "info" or "app", are left out: "Thanks.Shop
// looks great" with a missing space is not a link. With "http" or "www" they still count.)
const BARE_LINK_ENDINGS = ['com', 'net', 'org', 'io', 'gg', 'biz', 'xyz', 'co.uk'];

const NUMBER_WORDS = {
  zero: '0',
  oh: '0',
  one: '1',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
};

// Letters people swap in to dodge a word check
const LEET = {
  '0': 'o',
  '1': 'l',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '@': 'a',
  $: 's',
  '!': 'i',
};

// ================ Small helpers ================ //

/**
 * Lower case, accents removed (zèlle -> zelle), invisible characters removed.
 */
const simplify = text =>
  `${text == null ? '' : text}`
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[​-‏⁠﻿]/g, '')
    .toLowerCase();

// "zellle" and "zelle" both become "zele", so stretched letters don't hide a word. A "1" can
// stand for an "l" or an "i" (paypa1, 1nstagram), so "i" and "l" count as the same letter.
const squeeze = word => word.replace(/i/g, 'l').replace(/(.)\1+/g, '$1');

/**
 * "z e l l e", "v.e.n.m.o" and "c-a-s-h" become "zelle", "venmo" and "cash": four or more
 * single characters with a space, dot, dash, star, comma or slash between them.
 */
const joinSpacedLetters = text =>
  text.replace(
    /(^|[^a-z0-9@$])((?:[a-z0-9@$!][ .\-_*|/,]{1,3}){3,}[a-z0-9@$!])(?![a-z0-9@$])/g,
    (match, before, letters) => `${before}${letters.replace(/[ .\-_*|/,]/g, '')}`
  );

const unswap = token =>
  /[a-z]/.test(token) ? token.replace(/[013457@$!]/g, c => LEET[c] || c) : token;

/**
 * The words of a message with the swapped letters put back (ze11e -> zelle, c@sh -> cash).
 * A token made of digits only stays as it is.
 */
const plainWords = text => (joinSpacedLetters(text).match(/[a-z0-9@$!]+/g) || []).map(unswap);

/**
 * Every run of spaced-out letters in a message, joined ("pay by z e l l e a s a p" gives
 * "zelleasap"). Nobody spaces letters out by accident, so a word found anywhere inside counts.
 */
const spacedRuns = text => {
  const runs = [];
  const pattern = /(?:^|[^a-z0-9@$])((?:[a-z0-9@$!][ .\-_*|/,]{1,3}){3,}[a-z0-9@$!])(?![a-z0-9@$])/g;
  let match = pattern.exec(text);
  while (match) {
    runs.push(unswap(match[1].replace(/[ .\-_*|/,]/g, '')));
    match = pattern.exec(text);
  }
  return runs;
};

const hostAllowed = (host, allowedHosts) =>
  allowedHosts.some(allowed => host === allowed || host.endsWith(`.${allowed}`));

// ================ The checks ================ //

const findLinks = (text, allowedHosts) => {
  const hosts = [];
  const withScheme = /(?:https?:\/\/|www\.)([a-z0-9-]+(?:\.[a-z0-9-]+)+)/g;
  let match = withScheme.exec(text);
  while (match) {
    hosts.push(match[1].replace(/^www\./, ''));
    match = withScheme.exec(text);
  }
  const endings = BARE_LINK_ENDINGS.map(e => e.replace('.', '\\.')).join('|');
  const bare = new RegExp(`(?:^|[^a-z0-9@.-])((?:[a-z0-9-]+\\.)+(?:${endings}))(?![a-z0-9-])`, 'g');
  match = bare.exec(text);
  while (match) {
    hosts.push(match[1].replace(/^www\./, ''));
    match = bare.exec(text);
  }
  SHORT_LINK_HOSTS.forEach(host => {
    const pattern = new RegExp(`(?:^|[^a-z0-9.-])${host.replace(/\./g, '\\.')}(?![a-z0-9-])`);
    if (pattern.test(text)) {
      hosts.push(host);
    }
  });
  // "mysite dot com", "mysite (dot) com"
  const spelled = /[a-z0-9-]{2,}\s*(?:\(dot\)|\[dot\]|\sdot\s)\s*(?:com|net|org|io|gg|co)(?![a-z0-9])/;
  return hosts.some(host => !hostAllowed(host, allowedHosts)) || spelled.test(text);
};

const EMAIL_PATTERNS = [
  // name@site.com
  /[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+/,
  // name (at) site.com, name [at] site dot com
  /[a-z0-9._%+-]+\s*(?:\(at\)|\[at\]|\{at\})\s*[a-z0-9-]+\s*(?:\.|\(dot\)|\[dot\]|\sdot\s)\s*(?:com|net|org|edu|co|io)(?![a-z0-9])/,
  // name at site dot com, name at site.com (the dot with no space around it)
  /[a-z0-9._%+-]+\sat\s+[a-z0-9-]+(?:\s*(?:\(dot\)|\[dot\]|\sdot\s)\s*|\.)(?:com|net|org|edu|co|io)(?![a-z0-9])/,
];

const findEmail = text => EMAIL_PATTERNS.some(pattern => pattern.test(text));

// "@name" that is not part of an email address
// ("2 @ $40" and "@40 each" are prices, so the name has to start with a letter.)
const findAtHandle = text => /(?:^|[^a-z0-9._%+-])@[a-z][a-z0-9._]{2,29}/.test(text);

// "ig" only where it clearly means Instagram: "my ig", "on ig", "ig: name", "ig is name"
const findIg = text =>
  /(?:\b(?:my|on|via|the)\s+ig\b|\big\s*(?:[:@=]|is\b|handle\b|name\b|account\b))/.test(text);

const PHONE_GROUPS = ['10', '11', '3,3,4', '1,3,3,4', '3,7', '6,4', '1,10'];

/**
 * A phone number: ten digits (or eleven starting with 1) grouped the way phone numbers are,
 * a "+" and 8 to 15 digits, digits typed one by one, or a number spelled out in words. A long
 * run of digits (a tracking number) and digits inside a code (1Z999AA1...) are not phones, and
 * neither is an unbroken run of ten digits right after the word "tracking" (some carriers'
 * tracking numbers are ten digits long).
 */
const findPhone = text => {
  const tokens = text.match(/[a-z0-9]+|[^a-z0-9\s]/g) || [];
  let run = null;
  let found = false;
  // True right after the word "tracking", and through the small words that may follow it
  let afterTracking = false;
  const trackingFillers = [
    ...['number', 'num', 'no', 'id', 'code', 'is', '#', ':', '-', '=', '.'],
    // "the tracking number for your order: ..." (the words the Shipping help box sends)
    ...['for', 'your', 'the', 'this', 'order', 'package', 'parcel'],
  ];
  const start = () => ({
    digits: '',
    groups: [],
    words: 0,
    plus: false,
    repeat: 1,
    tracking: afterTracking,
  });
  const finish = () => {
    if (!run) {
      return;
    }
    const { digits, groups, words, plus, tracking } = run;
    const count = digits.length;
    const tenOrEleven = count === 10 || (count === 11 && digits[0] === '1');
    const allSingles = groups.length >= 7 && groups.every(g => g === 1);
    if (tracking && groups.length === 1 && words === 0 && !plus) {
      // "Tracking number: 1234567890"
    } else if (words >= 5 && count >= 7) {
      found = true;
    } else if (plus && count >= 8 && count <= 15) {
      found = true;
    } else if (
      tenOrEleven &&
      (words > 0 || allSingles || PHONE_GROUPS.includes(groups.join(',')))
    ) {
      found = true;
    }
    run = null;
  };
  tokens.forEach(token => {
    if (token === 'tracking') {
      afterTracking = true;
    } else if (afterTracking && !run && !/^\d+$/.test(token) && !trackingFillers.includes(token)) {
      afterTracking = false;
    }
    if (/^\d+$/.test(token)) {
      run = run || start();
      run.digits += token;
      run.groups.push(token.length);
      run.repeat = 1;
    } else if (NUMBER_WORDS[token] !== undefined) {
      run = run || start();
      run.digits += NUMBER_WORDS[token].repeat(run.repeat);
      run.groups.push(1);
      run.words += 1;
      run.repeat = 1;
    } else if (token === 'double' || token === 'triple') {
      run = run || start();
      run.repeat = token === 'double' ? 2 : 3;
    } else if (token === '+') {
      finish();
      run = start();
      run.plus = true;
    } else if (run && /^[-.()/,]$/.test(token)) {
      // A separator inside a number
    } else {
      finish();
    }
  });
  finish();
  return found;
};

const OUTSIDE_PATTERNS = [
  // "pay outside", "pay you directly", "paying in cash", "payment outside"
  /\bpay(?:ing)?\s+(?:(?:you|me|him|her|them)\s+)?(?:outside|directly|direct|privately|offline|(?:in\s+|by\s+|with\s+)?cash)\b/,
  /\bpayments?\s+(?:outside|directly|offline)\b/,
  // "outside of CapeSwap", "off the site", "off-platform"
  /\b(?:outside|off)\s+(?:of\s+)?(?:the\s+)?(?:capeswap|cape\s*swap|site|app|platform|website)\b/,
  /\boff\s*-?\s*(?:site|platform)\b/,
  // "skip the fees", "avoid CapeSwap fees"
  /\b(?:avoid|skip|dodge|save\s+on)\s+(?:the\s+)?(?:capeswap\s+)?fees?\b/,
  // "text me", "call me", "dm me", "email me"
  /\b(?:text|call|dm|email|whatsapp)\s+me\b/,
  // "my number is", "my cell:", "my email is" ("my number one grail" is fine)
  /\bmy\s+(?:(?:cell|phone)\s+)?(?:number|#)\s*(?:is\b|[:=])/,
  /\bmy\s+(?:cell|phone|email|e-mail|handle|socials?)\s*(?:is\b|are\b|[:=])/,
];

const FRIENDS_AND_FAMILY = [
  /\bf\s*(?:&|\+|and|n)\s*f\b/,
  /\bfriends\s*(?:&|\+|and|n)\s*family\b/,
  /\bfamily\s*(?:&|\+|and|n)\s*friends\b/,
];

/**
 * Is one of the words in the message, as one token or as two or three tokens next to each
 * other ("cash app", "pay pal", "zel le")?
 */
const hasWord = (tokens, words, runs = []) => {
  const wanted = new Set(words.map(squeeze));
  for (let i = 0; i < tokens.length; i += 1) {
    let joined = '';
    for (let j = i; j < Math.min(i + 3, tokens.length); j += 1) {
      joined += tokens[j];
      if (wanted.has(squeeze(joined))) {
        return true;
      }
    }
  }
  // Inside spaced-out letters a word of five letters or more counts wherever it is
  const long = words.filter(word => word.length >= 5).map(squeeze);
  return runs.some(run => long.some(word => squeeze(run).includes(word)));
};

/**
 * @param {string} text the message
 * @param {Object?} options
 * @param {Array<string>?} options.allowedLinkHosts sites a link may point to (capeswap.com, the
 *   carriers); see src/config/configFeatures22.js
 * @returns {{ blocked: boolean, kinds: Array<string> }}
 */
const findOffsite = (text, { allowedLinkHosts = [] } = {}) => {
  const simple = simplify(text);
  if (!simple.trim()) {
    return { blocked: false, kinds: [] };
  }
  const tokens = plainWords(simple);
  const runs = spacedRuns(simple);
  const plainText = tokens.join(' ');
  const kinds = [];

  if (findPhone(simple)) {
    kinds.push('phone');
  }
  if (findEmail(simple) || hasWord(tokens, EMAIL_WORDS, runs)) {
    kinds.push('email');
  }
  if (findAtHandle(simple) || findIg(simple) || hasWord(tokens, SOCIAL_WORDS, runs)) {
    kinds.push('handle');
  }
  if (findLinks(simple, allowedLinkHosts.map(h => `${h}`.toLowerCase()))) {
    kinds.push('link');
  }
  if (
    hasWord(tokens, PAYMENT_WORDS, runs) ||
    FRIENDS_AND_FAMILY.some(p => p.test(simple) || p.test(plainText))
  ) {
    kinds.push('payment');
  }
  if (OUTSIDE_PATTERNS.some(p => p.test(simple) || p.test(plainText))) {
    kinds.push('outside');
  }
  return { blocked: kinds.length > 0, kinds };
};

const OFFSITE_KINDS = ['phone', 'email', 'handle', 'link', 'payment', 'outside'];

module.exports = { findOffsite, OFFSITE_KINDS };
