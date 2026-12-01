const PDFDocument = require('pdfkit');
const QRCode = require('qrcode');

function buildRequestCard(dj, requestUrl) {
  const qr = QRCode.create(requestUrl, {errorCorrectionLevel: 'M'}).modules;
  const doc = new PDFDocument({
    size: 'LETTER',
    margin: 48,
    info: {Title: 'REQUESTLINE song request card'}
  });
  const chunks = [];
  const pdf = new Promise((resolve, reject) => {
    doc.on('data', chunk => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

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

  // Keep a four-module white margin and draw the QR squares as vectors for print.
  const moduleSize = Math.floor(306 / (qr.size + 8));
  const codeSize = qr.size * moduleSize;
  const x = (doc.page.width - codeSize) / 2;
  const y = 310 + (306 - codeSize) / 2;
  doc.fillColor('#000000');
  for (let row = 0; row < qr.size; row++) {
    for (let column = 0; column < qr.size; column++) {
      if (qr.get(row, column)) doc.rect(x + column * moduleSize, y + row * moduleSize, moduleSize, moduleSize);
    }
  }
  doc.fill();
  doc.fontSize(10).fillColor(purple);
  doc.text(requestUrl, 63, 646, {width: doc.page.width - 126, align: 'center', link: requestUrl});
  doc.end();
  return pdf;
}

module.exports = {buildRequestCard};
