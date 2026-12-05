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
  let resetIdentifier;
  let newAccount = false;
  let pendingEmail;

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
    $('setupContactLabel').textContent = isEmail ? 'Private sign-in email' : 'Your US mobile number';
    input.value = '';
  }

  function setResetIdentifier() {
    const email = $('resetChannel').value === 'email';
    const input = $('resetUsername');
    input.type = email ? 'email' : 'text';
    input.autocomplete = email ? 'email' : 'username';
    input.maxLength = email ? 254 : 35;
    $('resetIdentifierLabel').textContent = email ? 'Sign-in email' : 'DJ handle';
    const login = $('loginId').value.trim();
    input.value = login.includes('@') === email ? login : '';
    resetFinish.hidden = true;
  }
  $('resetChannel').onchange = setResetIdentifier;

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
      setResetIdentifier();
      status.textContent = resetStart.hidden ? unavailable : 'Enter the email you use to sign in, or use your verified text recovery option.';
    } catch (error) {
      status.textContent = error.message;
    }
  };

  resetStart.onsubmit = event => submit(event, status, async () => {
    resetIdentifier = $('resetUsername').value.trim();
    const result = await api('/api/recovery/start', 'POST', {identifier: resetIdentifier, channel: $('resetChannel').value});
    status.textContent = result.message;
    resetFinish.hidden = false;
    $('resetCode').focus();
  });

  resetFinish.onsubmit = event => submit(event, status, async () => {
    const result = await api('/api/recovery/finish', 'POST', {
      identifier: resetIdentifier, code: $('resetCode').value, password: $('resetPassword').value
    });
    resetStart.hidden = true;
    resetFinish.hidden = true;
    resetFinish.reset();
    $('loginId').value = resetIdentifier;
    $('password').value = '';
    authMode('login');
    status.textContent = result.message;
  });

  async function loadSettings() {
    const {channels, contacts} = await api('/api/recovery/setup');
    const saved = Object.keys(labels).filter(channel => contacts[channel]).map(channel => labels[channel] + ' · ' + contacts[channel]);
    $('recoveryContacts').textContent = saved.length
      ? saved.join('  /  ')
      : 'Verify your email to use it for sign-in and password reset.';
    setup.hidden = !setChannels($('setupChannel'), channels);
    if (setup.hidden) setupStatus.textContent = unavailable;
    else setContactInput();
  }

  settings.addEventListener('toggle', async () => {
    if (!settings.open || newAccount) return;
    setupStatus.textContent = '';
    try { await loadSettings(); }
    catch (error) { setupStatus.textContent = error.message; }
  });
  $('setupChannel').onchange = setContactInput;

  async function sendVerification(channel, contact, password) {
    const result = await api('/api/recovery/setup', 'POST', {channel, contact, password});
    pendingEmail = channel === 'email' ? contact.trim() : undefined;
    $('setupPassword').value = '';
    setupStatus.textContent = result.message;
    verify.hidden = false;
    $('setupCode').focus();
  }

  window.enrollSignInEmail = async (email, password) => {
    newAccount = true;
    window.dispatchEvent(new CustomEvent('requestline:dashboard-view', {detail: 'settings'}));
    settings.open = true;
    settings.scrollIntoView({block: 'start'});
    try {
      await loadSettings();
      if (setup.hidden || ![...$('setupChannel').options].some(option => option.value === 'email')) return;
      $('setupChannel').value = 'email';
      setContactInput();
      $('setupContact').value = email;
      await sendVerification('email', email, password);
    } catch (error) {
      setupStatus.textContent = error.message;
    }
  };

  setup.onsubmit = event => submit(event, setupStatus, () =>
    sendVerification($('setupChannel').value, $('setupContact').value, $('setupPassword').value));

  verify.onsubmit = event => submit(event, setupStatus, async () => {
    const result = await api('/api/recovery/verify-contact', 'POST', {code: $('setupCode').value});
    window.dispatchEvent(new Event('requestline:recovery-contact-verified'));
    if (pendingEmail && localStorage.getItem('rl_token')) localStorage.setItem('rl_login', pendingEmail);
    pendingEmail = undefined;
    if (newAccount && returnToVenue()) return;
    newAccount = false;
    verify.hidden = true;
    verify.reset();
    await loadSettings();
    setupStatus.textContent = result.message;
  });
})();
