const {createHash} = require('node:crypto');
const {readdirSync, readFileSync} = require('node:fs');
const {join} = require('node:path');
const {gunzipSync} = require('node:zlib');

const categoryTypes = {
  'Music venue': [90],
  Theater: [64, 69, 71, 72],
  'Bar or nightclub': [40, 42, 48],
  'Club premises': [50, 51, 52],
  'Restaurant or brewpub': [41, 47, 75]
};
const barTypes = new Set([40, 42, 48, 50, 51, 52]);
const entertainmentTypes = new Set([90, 64, 69, 71, 72]);

// Public-facing trade names for records filed under a different DBA.
const tradeNames = new Map([
  ['6773d495bf0b5d318da5e313dfc37b9d2e022b75ca5244c8', {
    name: "Iguana's Sports Club",
    aliases: 'Iguanas Iguanas Bar Iguanas Sports Bar and Grill Iguanas Sports Bar and Night Club Chateau Briand',
    category: 'Bar or nightclub'
  }]
]);

// Public business listings without a matching record in the license snapshot.
const verifiedVenues = [
  {
    name: 'Amor y Tequila',
    address: '224 E 3rd St, Santa Ana, CA 92701',
    category: 'Bar and restaurant',
    aliases: 'Amor y Tequilla Amor Tequila Amor Tequilla Amore Tequila 224 East Third Street',
    source: 'https://www.travelsantaana.com/listing/amor-y-tequila/298/'
  }
];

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
    const tradeName = tradeNames.get(id);
    const venue = {id, name, address, category, abcTypes: types, ...tradeName};
    return {
      venue,
      originalIdentity: listingIdentity({name, address}),
      name: normalizedWords(venue.name).join(' '),
      tokens: normalizedWords([venue.name, address, venue.category, venue.aliases].filter(Boolean).join(' '))
    };
  });
  const sfKey = (name, street) => normalizedWords(name + ' ' + street).join('');
  const sfRecords = new Map(records.filter(({venue}) => /, SAN FRANCISCO, CA /i.test(venue.address))
    .map(record => [sfKey(record.venue.name, record.venue.address.split(',')[0]), record]));
  const permits = JSON.parse(readFileSync(join(path, 'sf-entertainment.json'), 'utf8'));
  for (const [name, street, types] of permits) {
    const key = sfKey(name, street);
    let record = sfRecords.get(key);
    if (!record) {
      const address = street + ', San Francisco, CA';
      const id = createHash('sha256').update('sf-entertainment:' + key).digest('hex').slice(0, 48);
      const venue = {id, name, address, category: 'Entertainment permit premises', abcTypes: []};
      record = {venue, name: normalizedWords(name).join(' '), tokens: normalizedWords(name + ' ' + address + ' entertainment')};
      records.push(record);
      sfRecords.set(key, record);
    }
    record.venue.sfPermits = [...new Set([...(record.venue.sfPermits || []), ...types])];
  }
  for (const listing of verifiedVenues) {
    const id = createHash('sha256').update('requestline-verified:' + listingIdentity(listing)).digest('hex').slice(0, 48);
    const venue = {...listing, id, abcTypes: []};
    records.push({
      venue,
      name: normalizedWords(venue.name).join(' '),
      tokens: normalizedWords([venue.name, venue.address, venue.category, venue.aliases].join(' '))
    });
  }
  records.sort((a, b) => a.venue.name.localeCompare(b.venue.name) || a.venue.id.localeCompare(b.venue.id));
  loadedIndex = {
    records,
    byId: new Map(records.map(({venue}) => [venue.id, venue])),
    byListing: new Map(records.flatMap(({venue, originalIdentity}) => [
      [originalIdentity || listingIdentity(venue), venue], [listingIdentity(venue), venue]
    ]))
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

function directoryMetadata(venue) {
  const record = index().byId.get(venue.id) || index().byListing.get(listingIdentity(venue));
  return record ? {abcTypes: record.abcTypes, sfPermits: record.sfPermits, ...tradeNames.get(record.id)} : {};
}

function browseCaliforniaVenues(term, category, offset, registered) {
  const words = normalizedWords(term).filter(word => !['the', 'in', 'near', 'ca', 'california', 'usa'].includes(word));
  const registeredByListing = new Map(registered.map(venue => [listingIdentity(venue), venue]));
  const results = index().records.filter(({venue, tokens}) => {
    if (category === 'nightlife' && !['Bar or nightclub', 'Bar and restaurant'].includes(venue.category) && !venue.abcTypes.some(type => barTypes.has(type))) return false;
    if (category === 'entertainment' && !venue.sfPermits?.length && !venue.abcTypes.includes(90)) return false;
    return words.every(word => tokens.some(token => token.startsWith(word)));
  });
  const limit = 30;
  return {
    venues: results.slice(offset, offset + limit).map(({venue}) => {
      const saved = registeredByListing.get(listingIdentity(venue));
      return saved ? {...venue, ...saved} : venue;
    }),
    total: results.length,
    nextOffset: offset + limit < results.length ? offset + limit : null
  };
}

module.exports = {findAbcVenue, searchAbcVenues, listingIdentity, directoryMetadata, browseCaliforniaVenues};
