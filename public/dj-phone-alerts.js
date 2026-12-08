(() => {
  const pushToggle = $('djPushToggle');
  const testButton = $('djPushTest');
  const pushStatus = $('djPushStatus');
  const textToggle = $('djTextToggle');
  const textSetup = $('djTextSetup');
  const textStatus = $('djTextStatus');
  const consent = $('djTextConsent');
  const ownerKey = 'requestline.push-owner';
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let registration;
  let applicationServerKey;
  let subscription;
  let textSettings;
  const phoneCard = $('djPhoneAlerts');
  const overviewSlot = $('djPhoneAlertsOverview');
  const settingsSlot = $('djPhoneAlertsSettings');
  const workspace = $('djWorkspace');
  let pushEnabled = false;
  let accountPushRegistered = false;
  let accountPushChecked = false;
  let accountStatusRevision = 0;
  let notificationOwner = null;
  let confirmationTimer;
  let preparingPush = false;

  function placePhoneCard() {
    if (!phoneCard || !overviewSlot || !settingsSlot || !workspace) return;
    const view = workspace.dataset.desktopCurrent || 'overview';
    // The overview is only an invitation to set up notifications. A DJ who
    // already registered another app/browser manages alerts in Settings.
    const inSettings = pushEnabled || accountPushRegistered || view === 'settings';
    const target = inSettings ? settingsSlot : overviewSlot;
    if (phoneCard.parentElement !== target) target.append(phoneCard);
    overviewSlot.hidden = !accountPushChecked || inSettings || view !== 'overview';
    settingsSlot.hidden = !inSettings;
  }
  if (workspace) new MutationObserver(placePhoneCard).observe(workspace, {attributes: true, attributeFilter: ['data-desktop-current']});
  placePhoneCard();

  function owner() {
    try { return localStorage.getItem(ownerKey); } catch { return null; }
  }
  function saveOwner(value) {
    try {
      if (value) localStorage.setItem(ownerKey, value);
      else localStorage.removeItem(ownerKey);
    } catch {}
  }
  function renderPush(enabled) {
    pushToggle.textContent = enabled ? 'Turn off live phone pop-ups' : 'Enable live phone pop-ups';
    testButton.hidden = !enabled;
    pushEnabled = enabled;
    const badge = $('djPushEnabledBadge');
    if (badge) badge.hidden = !enabled;
    if (!enabled && $('djPhoneAlertsMoved')) $('djPhoneAlertsMoved').hidden = true;
    placePhoneCard();
  }
  function renderText(settings) {
    textSettings = settings;
    textToggle.hidden = !settings.enabled && (!settings.available || !settings.verified);
    textSetup.hidden = !settings.available || settings.verified;
    textToggle.textContent = settings.enabled ? 'Turn off texts' : 'Get text notifications';
    textStatus.textContent = !settings.available
      ? 'Text notifications are currently unavailable.'
      : settings.enabled
        ? 'Texts are on for new requests and shout-outs, up to one alert per minute.'
        : settings.verified ? 'Get a text when a new request or shout-out comes in.' : 'Verify your mobile number in Settings to get texts.';
  }

  async function refreshText() {
    const djId = current?.id;
    if (!djId) return;
    const revision = ++accountStatusRevision;
    try {
      const result = await api('/api/me/phone-alerts');
      if (current?.id !== djId || revision !== accountStatusRevision) return;
      if (typeof result.pushRegistered === 'boolean') accountPushRegistered = result.pushRegistered;
      renderText(result.text);
    } catch {
      if (current?.id !== djId || revision !== accountStatusRevision) return;
      textStatus.textContent = 'Could not load text settings. Try reopening the dashboard.';
    } finally {
      if (current?.id === djId && revision === accountStatusRevision) {
        accountPushChecked = true;
        placePhoneCard();
        if (ios && !matchMedia('(display-mode: standalone)').matches && navigator.standalone !== true && accountPushRegistered) {
          pushStatus.textContent = 'Notifications are registered for your DJ account. Open your installed REQUESTDROP app to manage alerts on that device.';
        }
      }
    }
  }

  async function preparePush() {
    if (preparingPush || !current?.id) return;
    const djId = current.id;
    const homeScreen = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    if (ios && !homeScreen) {
      renderPush(false);
      pushToggle.hidden = true;
      if ($('djPushInstallGuide')) return;
      const link = document.createElement('button');
      link.id = 'djPushInstallGuide';
      link.type = 'button';
      link.className = 'btn';
      link.textContent = 'Enable live phone pop-ups';
      link.addEventListener('click', () => ($('djInstallButton') || $('rlInstallButton')).click());
      pushToggle.after(link);
      pushStatus.textContent = 'Add REQUESTDROP to your Home Screen to get live request, shout-out and tip alerts.';
      return;
    }
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
      renderPush(false);
      pushToggle.hidden = true;
      pushStatus.textContent = 'Phone banners are unavailable in this browser.';
      return;
    }
    preparingPush = true;
    pushToggle.disabled = true;
    try {
      const [result] = await Promise.all([
        api('/api/me/phone-push/key'),
        navigator.serviceWorker.register('/requestline-push-worker.js')
      ]);
      const key = result.publicKey.replace(/-/g, '+').replace(/_/g, '/');
      applicationServerKey = Uint8Array.from(atob(key.padEnd(Math.ceil(key.length / 4) * 4, '=')), byte => byte.charCodeAt(0));
      registration = await navigator.serviceWorker.ready;
      subscription = await registration.pushManager.getSubscription();
      if (current?.id !== djId) return;
      // A subscription belongs to one DJ on this browser/app. Never silently
      // transfer an existing opt-in to a different account on a shared phone.
      if (subscription && owner() !== djId) {
        const removed = await subscription.unsubscribe();
        if (!removed && await registration.pushManager.getSubscription()) throw Error('Could not disconnect the previous device registration.');
        subscription = null;
        saveOwner(null);
        try { for (const notice of await registration.getNotifications()) notice.close(); } catch {}
      }
      if (owner() === djId && Notification.permission === 'granted') {
        // Restore a previously opted-in device if its subscription expired.
        subscription ||= await registration.pushManager.subscribe({userVisibleOnly: true, applicationServerKey});
        if (current?.id !== djId) return;
        await api('/api/me/phone-push/subscription', 'POST', subscription.toJSON());
        if (current?.id !== djId) return;
        accountPushRegistered = true;
        accountPushChecked = true;
        accountStatusRevision++;
        renderPush(true);
        pushStatus.textContent = 'Phone banners stay on for this device, even after signing out. Turn them off here in Settings.';
      } else {
        renderPush(false);
        pushStatus.textContent = Notification.permission === 'denied'
          ? 'Notifications are blocked. Allow REQUESTDROP in your device settings to resume.'
          : 'Get a banner for new requests, shout-outs and confirmed tips.';
      }
    } catch {
      if (current?.id === djId) {
        renderPush(false);
        pushStatus.textContent = 'Could not restore phone banners. Tap Enable to retry.';
      }
    } finally {
      preparingPush = false;
      pushToggle.disabled = false;
    }
  }

  async function disconnect() {
    const existing = subscription;
    if (owner() !== current?.id) return;
    // Confirm removal on the server before reporting that alerts are off.
    if (existing) await api('/api/me/phone-push/subscription', 'DELETE', {endpoint: existing.endpoint});
    saveOwner(null);
    if (existing) {
      try { await existing.unsubscribe(); } catch {}
    }
    subscription = null;
    try { for (const notice of await registration.getNotifications()) notice.close(); } catch {}
    renderPush(false);
    await refreshText();
  }

  pushToggle.addEventListener('click', async () => {
    if (!registration || !applicationServerKey) {
      await preparePush();
      return;
    }
    pushToggle.disabled = true;
    try {
      if (pushEnabled && owner() === current.id) {
        await disconnect();
        pushStatus.textContent = 'Phone banners are off for this device.';
        return;
      }

      const djId = current?.id;
      if (!djId) return;
      // Recheck the live subscription in case the browser rotated it.
      subscription = await registration.pushManager.getSubscription();
      if (subscription && owner() !== djId) {
        const removed = await subscription.unsubscribe();
        if (!removed && await registration.pushManager.getSubscription()) throw Error('Could not disconnect the previous device registration.');
        subscription = null;
        saveOwner(null);
      }
      subscription ||= await registration.pushManager.subscribe({userVisibleOnly: true, applicationServerKey});
      if (current?.id !== djId) return;
      await api('/api/me/phone-push/subscription', 'POST', subscription.toJSON());
      if (current?.id !== djId) return;
      saveOwner(djId);
      accountPushRegistered = true;
      accountPushChecked = true;
      accountStatusRevision++;
      renderPush(true);
      pushStatus.textContent = 'Phone banners stay on for this device, even after signing out. Send a test to check delivery.';
      if (typeof window.requestlineSetupNotice === 'function') window.requestlineSetupNotice('phone');
      else if ($('djPhoneAlertsMoved')) $('djPhoneAlertsMoved').hidden = false;
      clearTimeout(confirmationTimer);
      confirmationTimer = setTimeout(() => { if ($('djPhoneAlertsMoved')) $('djPhoneAlertsMoved').hidden = true; }, 6500);
      void refreshText();
    } catch (error) {
      pushStatus.textContent = Notification.permission === 'denied'
        ? 'Notifications are blocked. Allow REQUESTDROP in your device’s notification settings and try again.'
        : 'Could not update phone banners. ' + (error.message || 'Try again.');
    } finally { pushToggle.disabled = false; }
  });

  testButton.addEventListener('click', async () => {
    if (!subscription) return;
    testButton.disabled = true;
    try {
      await api('/api/me/phone-push/test', 'POST', {endpoint: subscription.endpoint});
      pushStatus.textContent = 'Test sent. Check your phone’s Notification Center.';
    } catch (error) {
      pushStatus.textContent = error.message;
    } finally { testButton.disabled = false; }
  });

  async function updateText(enabled) {
    textToggle.disabled = true;
    try { renderText((await api('/api/me/request-texts', 'PATCH', {enabled})).text); }
    catch (error) { textStatus.textContent = error.message; }
    finally { textToggle.disabled = false; }
  }
  textToggle.addEventListener('click', () => {
    if (textSettings?.enabled) void updateText(false);
    else consent.showModal();
  });
  consent.addEventListener('close', () => {
    if (consent.returnValue === 'enable') void updateText(true);
    consent.returnValue = '';
  });
  textSetup.addEventListener('click', () => {
    window.dispatchEvent(new CustomEvent('requestline:dashboard-view', {detail: 'settings'}));
    $('recoverySettings').open = true;
    $('recoverySettings').scrollIntoView({block: 'start'});
  });
  function onDJReady() {
    const djId = current?.id;
    if (!djId) return;
    if (notificationOwner !== djId) {
      notificationOwner = djId;
      accountPushRegistered = false;
      accountPushChecked = false;
      accountStatusRevision++;
      pushEnabled = false;
      placePhoneCard();
    }
    void preparePush();
    void refreshText();
  }
  window.addEventListener('requestline:dj-ready', onDJReady);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && current?.id) void refreshText(); });
  window.addEventListener('focus', () => { if (current?.id) void refreshText(); });
  window.addEventListener('requestline:recovery-contact-verified', refreshText);
  // Signing out ends the web session, not the opted-in device registration.
})();
