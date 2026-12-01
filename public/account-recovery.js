(() => {
  const dialog = $('passwordRecoveryDialog');
  const resetStart = $('resetStart');
  const resetFinish = $('resetFinish');
  const status = $('passwordRecoveryStatus');
  const settings = $('recoverySettings');
  const setupStatus = $('recoverySetupStatus');
  const setup = $('recoverySetupForm');
  const verify = $('recoveryVerifyForm');
  const labels = {email: 'Email', sms: 'Text message'};
  const unavailable = 'Account recovery messaging is temporarily unavailable.';
  let resetUsername;

  function setChannels(select, channels) {
    const methods = Object.keys(labels).filter(channel => channels[channel]);
    select.replaceChildren(...methods.map(channel => new Option(labels[channel], channel)));
    return methods.length > 0;
  }

  function setContactInput() {
    const input = $('setupContact');
    const isEmail = $('setupChannel').value === 'email';
    input.type = isEmail ? 'email' : 'tel';
    input.autocomplete = isEmail ? 'email' : 'tel';
    $('setupContactLabel').textContent = isEmail ? 'Private recovery email' : 'Your US mobile number';
    input.value = '';
  }

  async function submit(event, message, action) {
    event.preventDefault();
    const button = event.submitter;
    button.disabled = true;
    message.textContent = 'Please wait…';
    try {
      await action();
    } catch (error) {
      message.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  }

  $('forgotPassword').onclick = async () => {
    resetStart.reset();
    resetFinish.reset();
    resetStart.hidden = true;
    resetFinish.hidden = true;
    status.textContent = 'Loading recovery options…';
    dialog.showModal();
    try {
      const {channels} = await api('/api/recovery/options');
      resetStart.hidden = !setChannels($('resetChannel'), channels);
      $('resetUsername').value = $('slug').value;
      status.textContent = resetStart.hidden ? unavailable : 'Use the recovery email or number you verified in your DJ settings.';
    } catch (error) {
      status.textContent = error.message;
    }
  };

  resetStart.onsubmit = event => submit(event, status, async () => {
    resetUsername = $('resetUsername').value.trim();
    const result = await api('/api/recovery/start', 'POST', {username: resetUsername, channel: $('resetChannel').value});
    status.textContent = result.message;
    resetFinish.hidden = false;
    $('resetCode').focus();
  });

  resetFinish.onsubmit = event => submit(event, status, async () => {
    const result = await api('/api/recovery/finish', 'POST', {
      username: resetUsername, code: $('resetCode').value, password: $('resetPassword').value
    });
    resetStart.hidden = true;
    resetFinish.hidden = true;
    resetFinish.reset();
    $('slug').value = resetUsername;
    $('password').value = '';
    authMode('login');
    status.textContent = result.message;
  });

  async function loadSettings() {
    const {channels, contacts} = await api('/api/recovery/setup');
    const saved = Object.keys(labels).filter(channel => contacts[channel]).map(channel => labels[channel] + ' · ' + contacts[channel]);
    $('recoveryContacts').textContent = saved.length
      ? saved.join('  /  ')
      : 'Add a private recovery contact while you’re signed in.';
    setup.hidden = !setChannels($('setupChannel'), channels);
    if (setup.hidden) setupStatus.textContent = unavailable;
    else setContactInput();
  }

  settings.addEventListener('toggle', async () => {
    if (!settings.open) return;
    setupStatus.textContent = '';
    try { await loadSettings(); }
    catch (error) { setupStatus.textContent = error.message; }
  });
  $('setupChannel').onchange = setContactInput;

  setup.onsubmit = event => submit(event, setupStatus, async () => {
    const result = await api('/api/recovery/setup', 'POST', {
      channel: $('setupChannel').value, contact: $('setupContact').value, password: $('setupPassword').value
    });
    $('setupPassword').value = '';
    setupStatus.textContent = result.message;
    verify.hidden = false;
    $('setupCode').focus();
  });

  verify.onsubmit = event => submit(event, setupStatus, async () => {
    const result = await api('/api/recovery/verify-contact', 'POST', {code: $('setupCode').value});
    verify.hidden = true;
    verify.reset();
    await loadSettings();
    setupStatus.textContent = result.message;
  });
})();
