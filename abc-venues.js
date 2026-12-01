const {createHash} = require('node:crypto');
const {readdirSync, readFileSync} = require('node:fs');
const {join} = require('node:path');
const {gunzipSync} = require('node:zlib');

const categoryTypes = {
  'Music venue': [90],
  Theater: [64, 69, 71, 72],
  'Bar or nightclub': [42, 48],
  'Club premises': [50, 51, 52],
  'Restaurant or brewpub': [41, 47, 75]
};
const entertainmentTypes = new Set([90, 64, 69, 71, 72]);

function normalizedWords(value) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
}

const listingIdentity = venue => normalizedWords(venue.name + ' ' + venue.address).join('');

let loadedIndex;
function index() {
  if (loadedIndex) return loadedIndex;
  const path = join(__dirname, 'data');
  const files = readdirSync(path).filter(name => /^abc-\d+\.part$/.test(name)).sort();
  const raw = JSON.parse(gunzipSync(Buffer.concat(files.map(file => readFileSync(join(path, file))))));
  const records = raw.venues.map(([name, address, types]) => {
    const id = createHash('sha256').update('california-abc:' + name + '|' + address).digest('hex').slice(0, 48);
    const category = Object.entries(categoryTypes).find(([, codes]) => types.some(type => codes.includes(type)))?.[0] || 'Licensed on-sale premises';
    const venue = {id, name, address, category, abcTypes: types};
    return {venue, name: normalizedWords(name).join(' '), tokens: normalizedWords(name + ' ' + address + ' ' + category)};
  });
  loadedIndex = {
    records,
    byId: new Map(records.map(({venue}) => [venue.id, venue])),
    byListing: new Map(records.map(({venue}) => [listingIdentity(venue), venue]))
  };
  return loadedIndex;
}

function findAbcVenue(id) {
  return index().byId.get(id);
}

function searchAbcVenues(term, musicOnly = false, limit = musicOnly ? 200 : 30) {
  const words = normalizedWords(term).filter(word => !['the', 'in', 'near', 'ca', 'california', 'usa'].includes(word));
  if (!words.length && !musicOnly) return [];
  const query = words.join(' ');
  const candidates = [];
  for (const record of index().records) {
    const types = record.venue.abcTypes;
    if (musicOnly && !types.some(type => entertainmentTypes.has(type))) continue;
    if (!words.every(word => record.tokens.some(token => token.startsWith(word)))) continue;
    const relevance = query && record.name === query ? 0 : query && record.name.startsWith(query) ? 1 : query && record.name.includes(query) ? 2 : 3;
    const priority = musicOnly && types.includes(90) ? 0 : 1;
    candidates.push({venue: record.venue, relevance, priority});
  }
  return candidates.sort((a, b) => a.relevance - b.relevance || a.priority - b.priority || a.venue.name.localeCompare(b.venue.name))
    .slice(0, limit).map(item => item.venue);
}

function abcLicenseTypes(venue) {
  return index().byListing.get(listingIdentity(venue))?.abcTypes;
}

module.exports = {findAbcVenue, searchAbcVenues, listingIdentity, abcLicenseTypes};
