const {createHmac} = require('node:crypto');
const {acceptedMessage} = require('./request-outcomes');

const account = process.env.TWILIO_ACCOUNT_SID?.trim();
const service = process.env.TWILIO_MESSAGING_SERVICE_SID?.trim();
const secret = process.env.TWILIO_AUTH_TOKEN?.trim();
const smsAvailable = Boolean(/^AC[a-f0-9]{32}$/i.test(account || '') &&
  /^MG[a-f0-9]{32}$/i.test(service || '') && secret);
const smsLifetime = 24 * 60 * 60 * 1000;
const smsRateWindow = 60 * 60 * 1000;

function smsNumber(input) {
  if (typeof input !== 'string' || !/^[+\d(). -]{10,24}$/.test(input.trim())) return null;
  const digits = input.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
  return /^[2-9]\d{2}[2-9]\d{6}$/.test(digits) ? '+1' + digits : null;
}

function smsRateKey(number) {
  return createHmac('sha256', secret).update('requestline-request-sms:' + number).digest('hex');
}

function excludeSmsDetails({smsPhone, smsKey, ...request}) {
  return request;
}

async function sendText(number, text) {
  const endpoint = 'https://api.twilio.com/2010-04-01/Accounts/' + account + '/Messages.json';
  const authorization = Buffer.from(account + ':' + secret).toString('base64');
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: 'Basic ' + authorization,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: new URLSearchParams({To: number, MessagingServiceSid: service, Body: text}),
      signal: AbortSignal.timeout(4500),
      redirect: 'error'
    });
    if (!response.ok) {
      await response.body?.cancel();
      return 'unconfirmed';
    }
    const message = await response.json();
    return message.sid && !['failed', 'undelivered', 'canceled'].includes(message.status)
      ? 'submitted'
      : 'unconfirmed';
  } catch {
    return 'unconfirmed';
  }
}

function sendAcceptedText(number, kind) {
  return sendText(number, 'REQUESTLINE: ' + acceptedMessage(kind) + ' Reply STOP to opt out.');
}

module.exports = {sendText, smsAvailable, smsLifetime, smsRateWindow, smsNumber, smsRateKey, excludeSmsDetails, sendAcceptedText};
