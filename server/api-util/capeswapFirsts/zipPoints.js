/**
 * CapeSwap Heat & Rain Alert (14): the map point of a US ZIP code, from the table next to this
 * file (zipPoints.txt: US Census Bureau 2024 ZIP Code Tabulation Areas, public domain), rounded
 * to about 1 km. Only these points go to the weather service, never an address.
 *
 * A ZIP that is only for PO boxes is not in the table: the nearest ZIP with the same first three
 * digits (the same mail area) stands in for it.
 */
const fs = require('fs');
const path = require('path');

const TABLE_FILE = path.join(__dirname, 'zipPoints.txt');
const ZIP_PATTERN = /^\d{5}$/;

let table = null;

// Read once, on first use: { zips: sorted array, points: Map zip -> { lat, lon } }
const loadTable = (file = TABLE_FILE) => {
  if (table && file === TABLE_FILE) {
    return table;
  }
  const points = new Map();
  fs.readFileSync(file, 'utf8')
    .split('\n')
    .forEach(line => {
      if (!line || line.startsWith('#')) {
        return;
      }
      const [zip, lat, lon] = line.split(' ');
      if (ZIP_PATTERN.test(zip)) {
        points.set(zip, { lat: Number(lat) / 100, lon: Number(lon) / 100 });
      }
    });
  const loaded = { zips: [...points.keys()].sort(), points };
  if (file === TABLE_FILE) {
    table = loaded;
  }
  return loaded;
};

/**
 * The first five digits of a US ZIP code ("94110" or "94110-1234"), or null.
 *
 * @param {*} value
 * @returns {string|null}
 */
const cleanZip = value => {
  const match = typeof value === 'string' ? value.trim().match(/^(\d{5})(?:-\d{4})?$/) : null;
  return match ? match[1] : null;
};

/**
 * The map point of a ZIP code: { lat, lon, zip } (zip is the one whose point it is), or null.
 *
 * @param {string} value a ZIP code
 * @param {string} [file] another table, for tests
 * @returns {{ lat: number, lon: number, zip: string }|null}
 */
const pointOfZip = (value, file) => {
  const zip = cleanZip(value);
  if (!zip) {
    return null;
  }
  const { zips, points } = loadTable(file);
  if (points.has(zip)) {
    return { ...points.get(zip), zip };
  }
  const area = zip.slice(0, 3);
  const target = Number(zip);
  const nearest = zips
    .filter(z => z.startsWith(area))
    .reduce(
      (best, z) =>
        !best || Math.abs(Number(z) - target) < Math.abs(Number(best) - target) ? z : best,
      null
    );
  return nearest ? { ...points.get(nearest), zip: nearest } : null;
};

module.exports = { cleanZip, pointOfZip };
