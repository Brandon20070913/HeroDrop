/**
 * CapeSwap AI features: reads the CSV file of active listings a seller downloads from eBay
 * Seller Hub (Reports). Nothing is ever fetched from eBay.
 *
 * Only these columns are read: title, description, price, currency, condition, quantity,
 * category, item number, custom label (the seller's own SKU) and item details (eBay's "C:Brand"
 * style columns). Every other column
 * (buyer names, addresses, order or payment details, if a file has them) is never read, never
 * sent to the AI and never saved. The file itself is not stored anywhere: it is read in memory
 * and dropped.
 */

const { removeContactDetails } = require('./textGuards');

/**
 * Splits CSV text into rows of cells. Handles quotes, "" inside quotes, line breaks inside
 * quotes, Windows line ends, a byte-order mark, and commas, semicolons or tabs between cells.
 *
 * @param {string} text
 * @returns {Array<Array<string>>}
 */
const parseCsv = text => {
  const source = `${text || ''}`.replace(/^﻿/, '');
  const firstLine = source.split(/\r?\n/, 1)[0] || '';
  const counts = [',', ';', '\t'].map(d => [d, firstLine.split(d).length]);
  const delimiter = counts.sort((a, b) => b[1] - a[1])[0][0];

  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (inQuotes) {
      if (char === '"') {
        if (source[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === delimiter) {
      row.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[i + 1] === '\n') {
        i += 1;
      }
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += char;
    }
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  // Drop empty lines
  return rows.filter(r => r.some(c => c.trim() !== ''));
};

const normalize = header =>
  `${header || ''}`
    .replace(/^\*/, '')
    .replace(/\(.*?\)/g, ' ')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

// The columns that are read, by the names eBay uses in its reports and templates. The first
// match in each list wins.
const COLUMNS = {
  title: [/^title$/, /^item title$/, /^listing title$/],
  description: [/^description$/, /^item description$/],
  // A fixed price first; then what an auction is at now; then its starting price
  price: [
    /^buy it now price$/,
    /^auction buy it now price$/,
    /^current price$/,
    /^price$/,
    /^start price$/,
    /^starting price$/,
  ],
  currency: [/^currency$/],
  condition: [/^condition$/, /^item condition$/, /^condition id$/, /^conditionid$/],
  conditionNote: [/^condition description$/, /^condition note$/],
  quantity: [/^available quantity$/, /^quantity available$/, /^quantity$/],
  category: [/^ebay category 1 name$/, /^category name$/, /^category$/, /^primary category$/],
  itemNumber: [/^item number$/, /^item id$/, /^itemid$/],
  // "Custom label (SKU)": the seller's own code, which photo file names often carry
  customLabel: [/^custom label$/, /^custom label sku$/, /^sku$/],
  format: [/^format$/, /^listing format$/],
};

// Columns that are never read, even as item details
const NEVER_READ = /\b(buyer|ship to|shipping address|address|street|city|state|zip|postal|post code|phone|e ?mail|order|orders|sales record|transaction|paid|payment|tracking|feedback|user id|recipient|name of buyer)\b/;

const pickColumns = headers => {
  const names = headers.map(normalize);
  const picked = {};
  // Each kept field gets its matching columns in order of preference; a row's value is
  // taken from the first of them that isn't empty.
  Object.entries(COLUMNS).forEach(([key, patterns]) => {
    const indexes = [];
    patterns.forEach(pattern => {
      names.forEach((name, index) => {
        if (pattern.test(name) && !NEVER_READ.test(name) && !indexes.includes(index)) {
          indexes.push(index);
        }
      });
    });
    if (indexes.length > 0) {
      picked[key] = indexes;
    }
  });
  // Item details: eBay writes them as "C:Brand", "C:Character", "CD:Grade" ...
  const specifics = headers
    .map((header, index) => ({ header: `${header || ''}`.trim(), index }))
    .filter(({ header }) => /^c(d|da)?:/i.test(header))
    .map(({ header, index }) => ({
      name: header
        .replace(/^c(d|da)?:/i, '')
        .replace(/\s*-?\s*\(ID:.*?\)\s*$/i, '')
        .trim(),
      index,
    }))
    .filter(({ name }) => name && !NEVER_READ.test(normalize(name)));
  return { picked, specifics };
};

// eBay's "*Action(SiteID=US|Country=US|Currency=USD|Version=...)" header carries the currency
const currencyFromHeaders = headers => {
  const action = headers.find(h => /currency=/i.test(h || ''));
  const match = action && action.match(/currency=([A-Z]{3})/i);
  return match ? match[1].toUpperCase() : null;
};

const SYMBOLS = { $: 'USD', '£': 'GBP', '€': 'EUR', 'C $': 'CAD', 'AU $': 'AUD', 'US $': 'USD' };

/**
 * Reads a price like "24.99", "$24.99", "US $1,299.00", "GBP 10.50" or "10,50 €".
 *
 * @returns {{ amount: number, currency: string|null }|null} amount in the main unit (dollars)
 */
const parsePrice = (value, currencyHint) => {
  const text = `${value || ''}`.trim();
  if (!text) {
    return null;
  }
  const code = (text.match(/\b([A-Z]{3})\b/) || [])[1];
  const symbol = Object.keys(SYMBOLS)
    .sort((a, b) => b.length - a.length)
    .find(s => text.toUpperCase().includes(s.toUpperCase()));
  let number = text.replace(/[^\d.,]/g, '');
  if (!number) {
    return null;
  }
  // "1.299,00" or "10,50": a comma before the last two digits is the decimal mark
  if (/,\d{1,2}$/.test(number)) {
    number = number.replace(/\./g, '').replace(',', '.');
  } else {
    number = number.replace(/,/g, '');
  }
  const amount = parseFloat(number);
  if (!Number.isFinite(amount) || amount <= 0) {
    return null;
  }
  const currency =
    (currencyHint && `${currencyHint}`.trim().toUpperCase()) ||
    code ||
    (symbol ? SYMBOLS[symbol] : null);
  return { amount: Math.round(amount * 100) / 100, currency: currency || null };
};

// eBay condition ids, for files that have the number instead of the name
const CONDITION_IDS = {
  '1000': 'New',
  '1500': 'New other (see details)',
  '1750': 'New with defects',
  '2000': 'Certified refurbished',
  '2500': 'Seller refurbished',
  '2750': 'Like new',
  '3000': 'Used',
  '4000': 'Very good',
  '5000': 'Good',
  '6000': 'Acceptable',
  '7000': 'For parts or not working',
};

// Item details that hold a code (a grading certificate, a UPC, a set or model number). Their
// long digit runs are kept: they are not phone numbers.
const CODE_DETAIL = /(number|cert|upc|ean|isbn|mpn|serial|model|\bid\b)/i;
const PLAIN_CODE = /^[A-Z0-9][A-Z0-9-]{0,39}$/i;

const cleanDetailValue = (name, value) =>
  CODE_DETAIL.test(name) && PLAIN_CODE.test(value) ? value : removeContactDetails(value);

const stripHtml = text =>
  `${text || ''}`
    .replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<(br|\/p|\/div|\/li|\/h\d)\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

/**
 * Reads an eBay listings file.
 *
 * @param {string} text the file's contents
 * @param {Object} options
 * @param {number} options.maxRows rows read at most (the rest are counted, not read)
 * @returns {{ rows: Array<Object>, totalRows: number, truncated: boolean, columns: Array<string> }}
 * @throws {Error} with code 'no-title-column' when the file has no title column
 */
const readEbayCsv = (text, { maxRows }) => {
  const table = parseCsv(text);
  // The header row is the first of the first ten rows with a title column (some eBay files
  // start with an "Info" line)
  const headerIndex = table
    .slice(0, 10)
    .findIndex(row =>
      row.some(cell => /^(\*?title|item title|listing title)$/i.test(`${cell}`.trim()))
    );
  if (headerIndex < 0) {
    const error = new Error('no title column');
    error.code = 'no-title-column';
    throw error;
  }
  const headers = table[headerIndex];
  const { picked, specifics } = pickColumns(headers);
  const fileCurrency = currencyFromHeaders(headers);
  const cell = (row, key) => {
    const found = (picked[key] || [])
      .map(index => `${row[index] || ''}`.trim())
      .find(value => value !== '');
    return found || '';
  };
  const dataRows = table.slice(headerIndex + 1).filter(row => cell(row, 'title') !== '');

  const rows = dataRows.slice(0, maxRows).map((row, index) => {
    const conditionRaw = cell(row, 'condition');
    const details = specifics
      .map(({ name, index: i }) => ({ name, value: `${row[i] || ''}`.trim() }))
      .filter(d => d.value)
      .slice(0, 20)
      .map(d => ({
        name: d.name.slice(0, 60),
        value: cleanDetailValue(d.name, d.value).slice(0, 120),
      }))
      .filter(d => d.value);
    return {
      row: index,
      itemNumber: cell(row, 'itemNumber').slice(0, 30),
      customLabel: cell(row, 'customLabel').slice(0, 50),
      // Email addresses, phone numbers and links are taken out here, before anything else
      title: removeContactDetails(cell(row, 'title')).slice(0, 200),
      description: removeContactDetails(stripHtml(cell(row, 'description'))).slice(0, 1500),
      price: parsePrice(cell(row, 'price'), cell(row, 'currency') || fileCurrency),
      condition: (CONDITION_IDS[conditionRaw] || conditionRaw).slice(0, 80),
      conditionNote: removeContactDetails(cell(row, 'conditionNote')).slice(0, 300),
      quantity: parseInt(cell(row, 'quantity'), 10) || null,
      category: cell(row, 'category').slice(0, 120),
      format: cell(row, 'format').slice(0, 30),
      details,
    };
  });

  return {
    rows,
    totalRows: dataRows.length,
    truncated: dataRows.length > maxRows,
    columns: [...Object.keys(picked), ...(specifics.length ? ['item details'] : [])],
  };
};

module.exports = { parseCsv, readEbayCsv, parsePrice, stripHtml, pickColumns };
