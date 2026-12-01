const {PNG} = require('pngjs');
const {findVenue, listVenues} = require('./venues');
const {searchAbcVenues} = require('./abc-venues');

const signature = Buffer.from('89504e470d0a1a0a', 'hex');
const backgrounds = {light: '#FFFFFF', dark: '#111111'};
const maxBase64Length = 750000;
const maxDimension = 512;

function readLogo(value) {
  if (typeof value !== 'string' || value.length > maxBase64Length) return;
  const bytes = Buffer.from(value, 'base64');
  if (bytes.toString('base64') !== value || bytes.length < 33 ||
      !bytes.subarray(0, 8).equals(signature) || bytes.readUInt32BE(8) !== 13 ||
      bytes.toString('ascii', 12, 16) !== 'IHDR') return;
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  if (!width || !height || width > maxDimension || height > maxDimension || bytes[28]) return;
  try {
    // Re-encode decoded pixels only. Keep colors and transparency, strip metadata.
    return PNG.sync.write(PNG.sync.read(bytes)).toString('base64');
  } catch {
    return undefined;
  }
}

async function handleVenueLogoAdmin(req, res, url, state, {send, body, saveState}) {
  if (req.method === 'GET' && url.pathname === '/api/admin/venue-logos') {
    const query = url.searchParams.get('q')?.trim() || '';
    if (query.length < 2 || query.length > 120) return send(res, 400, {error: 'Enter a venue name or address.'});
    const words = query.toLowerCase().split(/\s+/);
    const matches = listVenues(state).filter(venue => {
      const searchable = [venue.name, venue.address, venue.aliases].join(' ').toLowerCase();
      return words.every(word => searchable.includes(word));
    });
    const venues = [...new Map([...matches, ...searchAbcVenues(query)].map(venue => [venue.id, venue])).values()]
      .slice(0, 30).map(({id, name, address}) => ({id, name, address, hasUpload: Boolean(state.venueLogos?.[id])}));
    return send(res, 200, {venues});
  }

  const id = /^\/api\/admin\/venue-logos\/([a-f0-9]{48})$/.exec(url.pathname)?.[1];
  if (!id || !['PUT', 'DELETE'].includes(req.method)) return send(res, 404, {error: 'Not found'});
  if (!findVenue(state, id)) return send(res, 404, {error: 'Venue not found.'});
  const venueLogos = {...state.venueLogos};
  if (req.method === 'PUT') {
    let input;
    try {
      input = await body(req, maxBase64Length + 100);
    } catch {
      return send(res, 400, {error: 'Choose a smaller PNG logo and try again.'});
    }
    const image = readLogo(input?.image);
    const background = typeof input?.background === 'string' &&
      Object.hasOwn(backgrounds, input.background) && backgrounds[input.background];
    if (!image || !background) return send(res, 400, {error: 'Choose a valid PNG logo (up to 512 pixels per side) and a backdrop.'});
    venueLogos[id] = {image, background};
  } else {
    delete venueLogos[id];
  }
  await saveState({...state, venueLogos});
  return send(res, 200, {hasUpload: Boolean(venueLogos[id])});
}

module.exports = {handleVenueLogoAdmin};
