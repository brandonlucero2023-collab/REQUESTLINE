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

function guestOutcome(request) {
  const {status, kind, passReason} = request;
  const message = status === 'accepted' ? acceptedMessage(kind)
    : status === 'played' ? (kind === 'birthday' ? 'Your DJ gave the birthday shout-out!' : 'Your DJ played your song!')
    : status === 'skipped' ? passReasons(kind)[passReason]?.[1] || 'Thanks for the request! The DJ couldn’t fit it into this set.'
    : '';
  return {status, message};
}

module.exports = {passReasons, acceptedMessage, guestOutcome};
