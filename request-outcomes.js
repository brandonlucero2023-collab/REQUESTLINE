const songPassReasons = {
  'tempo-slow': ['Slower than this set', 'Thanks for the request! I’m keeping the energy up with a faster tempo right now.'],
  'tempo-fast': ['Faster than this set', 'Thanks for the request! I’m keeping the tempo a little more relaxed right now.'],
  'genre-shift': ['Big genre shift', 'Good pick! I’m staying with this genre for now to keep the set flowing.'],
  'timing': ['Timing is tight', 'Thanks for sending it in! I couldn’t fit it into this set.']
};
const birthdayPassReasons = {
  'timing': ['Timing is tight', 'Happy birthday! I couldn’t fit a shout-out into this set, but thanks for celebrating with us.'],
  'mic': ['Mic unavailable', 'Happy birthday! The mic isn’t available for a shout-out right now. Thanks for celebrating with us!']
};

function passReasons(kind) {
  return kind === 'birthday' ? birthdayPassReasons : songPassReasons;
}

function acceptedMessage(kind) {
  return kind === 'birthday'
    ? 'Happy birthday! Your DJ accepted your shout-out and plans to read it on the mic shortly.'
    : 'Great choice! Your DJ accepted your request and plans to play it shortly.';
}

const quickReplies = {
  'great-pick': '🔥 Great choice!',
  'coming-soon': 'Coming up soon.',
  'got-you': 'I got you!',
  'send-another': 'Send another request.',
  'one-minute': '⏳ Give me a minute',
  'mic-soon': '🎤 On the mic soon!'
};
const guestReactions = ['🔥', '🙌', '💜'];
const requestReplyLifetime = 24 * 60 * 60 * 1000;

function appendReplyEvent(request, field, value) {
  const events = Array.isArray(request[field]) ? request[field] : [];
  const id = (events.at(-1)?.id || 0) + 1;
  return {...request, [field]: [...events, {id, value, created: Date.now()}].slice(-50)};
}

function guestOutcome(request) {
  const {status, kind, passReason} = request;
  const message = status === 'accepted' ? acceptedMessage(kind)
    : status === 'played' ? (kind === 'birthday' ? 'Your DJ gave the birthday shout-out!' : 'Your DJ played your song!')
    : status === 'skipped' ? passReasons(kind)[passReason]?.[1] || 'Thanks for the request! The DJ couldn’t fit it into this set.'
    : '';
  return {
    status, message, kind: kind === 'birthday' ? 'birthday' : 'song',
    title: kind === 'birthday' ? 'Birthday shout-out for ' + request.birthdayName : request.song + ' — ' + request.artist,
    djReply: quickReplies[request.quickReply] || '',
    reaction: request.reaction || '',
    djReplyEvents: (request.djReplyEvents || []).map(({id,value}) => ({id,text:quickReplies[value] || ''})),
    replyOpen: Date.now() - request.created < requestReplyLifetime
  };
}

module.exports = {appendReplyEvent, passReasons, acceptedMessage, guestOutcome, quickReplies, guestReactions, requestReplyLifetime};

