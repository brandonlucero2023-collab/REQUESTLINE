(() => {
  const triggers = document.querySelectorAll('#openVenueScanner, [data-scan-action]');
  const dialog = document.getElementById('venueQrScanner');
  const video = document.getElementById('venueQrVideo');
  const status = document.getElementById('venueQrStatus');
  if (!triggers.length || !dialog || !video || !status) return;
  const pageAction = new URLSearchParams(location.search).get('action');

  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', {willReadFrequently: true});
  let camera, timer, decoder;
  let attempt = 0;

  function destination(value, action) {
    let url;
    try { url = new URL(value); } catch { return null; }
    if (!['http:', 'https:'].includes(url.protocol) ||
        (url.origin !== location.origin && url.origin !== 'https://requestline-ylof.onrender.com')) return null;
    const venue = url.searchParams.get('venue');
    if (url.pathname === '/venues' && /^[a-f0-9]{48}$/.test(venue || '')) {
      return '/venues?' + new URLSearchParams({venue, action});
    }
    const dj = url.searchParams.get('dj');
    if (!['/', '/index.html'].includes(url.pathname) || !/^[a-z0-9-]{3,35}$/.test(dj || '')) return null;
    const params = new URLSearchParams({dj});
    const set = url.searchParams.get('set');
    if (/^[a-f0-9]{48}$/.test(set || '')) params.set('set', set);
    return '/?' + params + (action === 'birthday' ? '#birthdayPanel' : '#songPanel');
  }

  function stopCamera() {
    attempt++;
    clearTimeout(timer);
    camera?.getTracks().forEach(track => track.stop());
    camera = null;
    video.srcObject = null;
    video.hidden = true;
  }

  function loadDecoder() {
    if (!decoder) {
      decoder = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = '/qr-decoder.js?v=1.4.0';
        script.onload = () => typeof window.jsQR === 'function' ? resolve(window.jsQR) : reject(new Error('Decoder unavailable'));
        script.onerror = () => { script.remove(); reject(new Error('Decoder unavailable')); };
        document.head.append(script);
      }).catch(error => { decoder = null; throw error; });
    }
    return decoder;
  }

  function scan(readQr, version, action) {
    if (version !== attempt || !dialog.open) return;
    if (video.readyState >= 2 && video.videoWidth) {
      const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const frame = context.getImageData(0, 0, canvas.width, canvas.height);
      const code = readQr(frame.data, frame.width, frame.height);
      if (code) {
        const target = destination(code.data, action);
        if (target) {
          stopCamera();
          dialog.close();
          location.assign(target);
          return;
        }
        status.textContent = 'Point at a REQUESTDROP QR code, or close the camera and find your location.';
      }
    }
    timer = setTimeout(() => scan(readQr, version, action), 180);
  }

  async function openScanner(event) {
    const action = event.currentTarget.dataset.scanAction || pageAction;
    if (!['request', 'birthday'].includes(action) || typeof dialog.showModal !== 'function') return;
    event.preventDefault();
    const version = ++attempt;
    dialog.showModal();
    status.textContent = 'Allow camera access to scan the code.';
    try {
      if (!navigator.mediaDevices?.getUserMedia || !context) throw new Error('Camera unavailable');
      const stream = await navigator.mediaDevices.getUserMedia({video: {facingMode: {ideal: 'environment'}}, audio: false});
      if (version !== attempt || !dialog.open) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      camera = stream;
      video.srcObject = camera;
      video.hidden = false;
      await video.play();
      const readQr = await loadDecoder();
      if (version !== attempt || !dialog.open) return;
      status.textContent = 'Point your camera at the REQUESTDROP QR code.';
      scan(readQr, version, action);
    } catch {
      if (version !== attempt || !dialog.open) return;
      stopCamera();
      status.textContent = 'Camera unavailable here. Scan with your phone’s Camera app or close this to find your location.';
    }
  }
  for (const trigger of triggers) trigger.addEventListener('click', openScanner);
  dialog.addEventListener('close', stopCamera);
  window.addEventListener('pagehide', stopCamera);
})();
