const path = require('node:path');
const PDFDocument = require('pdfkit');
const QRCode = require('qrcode');
const {listingIdentity} = require('./abc-venues');

const assets = path.join(__dirname, 'assets');
const pizzaLogo = {file: 'pizza.png', background: '#111111'};
const venueLogos = new Map([
  ['bodega bar & grill', {file: 'bodega.png', background: '#FFFFFF'}],
  ['broken shaker', {file: 'broken-shaker.png', background: '#FFFFFF'}],
  ['buffalo wild wings', {file: 'bww.png', background: '#FFFFFF'}],
  ['coco palm restaurant', {file: 'coco.png', background: '#FFFFFF'}],
  ['cosmo pomona', {file: 'cosmo.png', background: '#111111'}],
  ["elvie's inn", {file: 'elvies.png', background: '#111111'}],
  ['fox theater pomona', {file: 'fox.png', background: '#111111'}],
  ['rude dog bar & grill', {file: 'rude-dog.png', background: '#FFFFFF'}],
  ['stag bar + kitchen', {file: 'stag.png', background: '#111111'}],
  ['the glass house', {file: 'glass.png', background: '#111111'}],
  ['whisky a go go', {file: 'whisky.png', background: '#111111'}],
  ['3.99 pizza company', pizzaLogo],
  ['$3.99 pizza company', pizzaLogo],
  ['$3.99 pizza co. #3', pizzaLogo],
  ['$3.99 pizza co #5', pizzaLogo]
]);

// Local businesses are tied to a location so a similarly named venue cannot inherit their artwork.
const locationLogos = new Map([
  // https://amorytequila.com/
  [{name: 'Amor y Tequila', address: '224 E 3rd St, Santa Ana, CA 92701'}, {file: 'amor-y-tequila.png', background: '#111111'}],
  // https://sunsetsbar.com/sunsets-capistrano-beach/contact.php
  [{name: 'Sunsets Bar & Grill', address: '34700 Pacific Coast Hwy, Capistrano Beach, CA 92624'}, {file: 'sunsets.png', background: '#111111'}]
].map(([venue, logo]) => [listingIdentity(venue), logo]));

// Match directory DBA variants for brands that use the same artwork at multiple locations.
const chainLogos = [
  // https://commons.wikimedia.org/wiki/File:AB_Brand_Refresh_Logo_R.png
  [/^applebee'?s(?: (?:neighborhood )?(?:grill (?:& |and )?bar|bar (?:& |and )?grill|restaurant(?: & bar)?))?(?: #?\d+(?: inc)?)?$/i, 'applebees.png'],
  // https://commons.wikimedia.org/wiki/File:BJ%27s_Restaurants_logo.svg
  [/^bj'?s (?:restaurant (?:& |and )?brewhouse|brewhouse & restaurant)$/i, 'bjs.png'],
  // https://commons.wikimedia.org/wiki/File:Chili%27s_Logo.svg
  [/^chili'?s(?: (?:hamburger )?(?:grill (?:& |and )?bar|bar (?:& |and )?grill))?(?: #?\d+)?$/i, 'chilis.png'],
  // https://commons.wikimedia.org/wiki/File:Dave_%26_Buster%27s_2020.svg
  [/^dave (?:&|and) buster'?s$/i, 'dave-busters.png'],
  // https://commons.wikimedia.org/wiki/File:Yard_House_logo.png
  [/^yard house(?: (?:restaurant|irvine spectrum|pasadena|rancho cucamonga|rancho mirage|san diego))?(?: #?\d+)?$/i, 'yard-house.png']
];

function findVenueCardLogo(venue) {
  const locationLogo = locationLogos.get(listingIdentity(venue));
  if (locationLogo) return locationLogo;

  const name = venue.name.trim().replaceAll('’', "'").replace(/\s+/g, ' ');
  const existingLogo = venueLogos.get(name.toLowerCase());
  if (existingLogo) return existingLogo;

  const chain = chainLogos.find(([pattern]) => pattern.test(name));
  if (chain) return {file: chain[1], background: '#FFFFFF'};
}

function createPdf(title) {
  const doc = new PDFDocument({
    size: 'LETTER',
    margin: 48,
    info: {Title: title}
  });
  const chunks = [];
  const pdf = new Promise((resolve, reject) => {
    doc.on('data', chunk => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  return {doc, pdf};
}

function drawQr(doc, requestUrl, top, extent) {
  const qr = QRCode.create(requestUrl, {errorCorrectionLevel: 'M'}).modules;
  // Keep a four-module white margin and draw the QR squares as vectors for print.
  const moduleSize = Math.floor(extent / (qr.size + 8));
  const codeSize = qr.size * moduleSize;
  const x = (doc.page.width - codeSize) / 2;
  const y = top + (extent - codeSize) / 2;
  doc.rect((doc.page.width - extent) / 2, top, extent, extent).fill('#FFFFFF');
  doc.fillColor('#000000');
  for (let row = 0; row < qr.size; row++) {
    for (let column = 0; column < qr.size; column++) {
      if (qr.get(row, column)) doc.rect(x + column * moduleSize, y + row * moduleSize, moduleSize, moduleSize);
    }
  }
  doc.fill();
}

function buildRequestCard(dj, requestUrl) {
  const {doc, pdf} = createPdf('REQUESTLINE song request card');
  const purple = '#5D197D';
  const ink = '#180E20';
  const width = doc.page.width - 2 * doc.page.margins.left;
  const center = (text, y) => doc.text(text, 48, y, {width, align: 'center'});
  // The built-in PDF font supports Latin-1. Use the DJ's handle for other scripts.
  const name = /[^\x20-\x7e\xa0-\xff]/.test(dj.name) ? '@' + dj.slug : dj.name;

  doc.roundedRect(48, 58, width, 676, 16).lineWidth(1.25).stroke(purple);
  doc.font('Helvetica-Bold').fontSize(18).fillColor(purple);
  center('REQUESTLINE', 100);
  doc.fontSize(37).fillColor(ink);
  center('Request a song', 143);
  doc.font('Helvetica').fontSize(16);
  center(name, 201);
  doc.fontSize(14);
  center('Open your phone camera and scan the code.', 264);

  drawQr(doc, requestUrl, 310, 306);
  doc.fontSize(10).fillColor(purple);
  doc.text(requestUrl, 63, 646, {width: doc.page.width - 126, align: 'center', link: requestUrl});
  doc.end();
  return pdf;
}

function buildVenueCard(venue, requestUrl, uploadedLogo) {
  const {doc, pdf} = createPdf('REQUESTLINE venue QR poster');
  const ink = '#FAF5FF';
  const purple = '#EDA6FF';
  const muted = '#D1BEDD';
  const frame = '#673778';

  const surface = doc.linearGradient(36, 203, 576, 754)
    .stop(0, '#1D0E27').stop(0.5, '#100916').stop(1, '#1A0B23');
  const accent = doc.linearGradient(224, 201, 388, 201)
    .stop(0, '#8B2BD0').stop(0.5, '#F0B5FF').stop(1, '#D346FF');
  doc.rect(0, 0, doc.page.width, doc.page.height).fill('#08050C');
  doc.roundedRect(36, 38, 540, 716, 18).fill(surface);
  doc.roundedRect(36, 38, 540, 165, 18).fill('#000000');
  doc.roundedRect(36, 38, 540, 716, 18).lineWidth(1).stroke(frame);
  doc.image(path.join(assets, 'requestline-print.jpg'), 78, 44, {
    fit: [456, 153], align: 'center', valign: 'center'
  });
  doc.roundedRect(224, 201, 164, 3, 1.5).fill(accent);

  const logo = uploadedLogo || findVenueCardLogo(venue);
  const identityWidth = logo ? 320 : 492;
  const identity = {width: identityWidth, align: logo ? 'left' : 'center'};
  doc.font('Helvetica-Bold').fontSize(10).fillColor(purple)
    .text('VENUE REQUESTS', 60, 228, identity);
  let nameSize = 29;
  doc.fillColor(ink).fontSize(nameSize);
  // Keep long directory names within the identity block on a single page.
  while (nameSize > 15 && doc.heightOfString(venue.name, identity) > 58) {
    doc.fontSize(--nameSize);
  }
  doc.text(venue.name, 60, 248, {...identity, height: 58, ellipsis: true});
  if (venue.address) {
    doc.font('Helvetica').fontSize(12).fillColor(muted)
      .text(venue.address, 60, doc.y + 5, {...identity, height: 30, ellipsis: true});
  }

  if (logo) {
    // Use a neutral backdrop so transparent logo edges keep their original colors.
    doc.roundedRect(397, 221, 155, 101, 10).fillAndStroke(logo.background, frame);
    const image = logo.image ? Buffer.from(logo.image, 'base64') : path.join(assets, 'venue-logos', logo.file);
    doc.image(image, 407, 228, {
      fit: [135, 87], align: 'center', valign: 'center'
    });
  }

  doc.moveTo(60, 339).lineTo(552, 339).stroke(frame);
  const centered = {width: 492, align: 'center'};
  doc.font('Helvetica-Bold').fontSize(21).fillColor(ink)
    .text('Scan to connect with the DJ', 60, 359, centered);
  doc.font('Helvetica').fontSize(12).fillColor(muted)
    .text('Open your phone camera and point it at the QR code.', 60, 389, centered);

  doc.roundedRect(160, 409, 292, 292, 19).fill('#281136');
  doc.roundedRect(165, 414, 282, 282, 15).fillAndStroke('#FFFFFF', '#CE69F4');
  drawQr(doc, requestUrl, 420, 270);

  doc.font('Helvetica-Bold').fontSize(10).fillColor(purple)
    .text('VIEW THE LINEUP  /  REQUEST A SONG  /  TIP THE DJ', 60, 712, centered);
  doc.font('Helvetica').fontSize(8).fillColor(muted)
    .text(requestUrl.replace(/^https?:\/\//, ''), 60, 730, {...centered, link: requestUrl});
  doc.end();
  return pdf;
}

module.exports = {buildRequestCard, buildVenueCard};
