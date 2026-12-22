(() => {
  'use strict';
  const triggers = document.querySelectorAll('#openVenueScanner, [data-scan-action]');
  const dialog = document.getElementById('venueQrScanner');
  const video = document.getElementById('venueQrVideo');
  const status = document.getElementById('venueQrStatus');
  const viewfinder = document.getElementById('venueQrViewfinder');
  const viewLabel = document.getElementById('venueQrViewLabel');
  function cameraState(state, label) {
    if (viewfinder) viewfinder.dataset.state = state;
    if (viewLabel) viewLabel.textContent = label;
  }
  const photo = document.getElementById('venueQrPhoto');
  const retry = document.getElementById('venueQrRetry');
  if (!triggers.length || !dialog || !video || !status) return;
  const pageAction = new URLSearchParams(location.search).get('action');
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', {willReadFrequently:true});
  let camera, timer, decoder, detector;
  let attempt = 0, action = 'profile', captured = false;
  try { if (typeof BarcodeDetector === 'function') detector = new BarcodeDetector({formats:['qr_code']}); } catch {}

  function destination(value, mode) {
    let url;
    try { url = new URL(String(value || '').trim()); } catch { return null; }
    const trusted = ['https://requestdrop.us','https://www.requestdrop.us','https://requestline-ylof.onrender.com'];
    if (!trusted.includes(url.origin) || url.username || url.password) return null;
    const table = url.searchParams.get('table');
    if (url.pathname === '/table-connect') {
      return /^[a-f0-9]{48}$/.test(table || '') ? '/table-connect?' + new URLSearchParams({table}) : null;
    }
    const venue = url.searchParams.get('venue');
    if (url.pathname === '/venues' && /^[a-f0-9]{48}$/.test(venue || '')) {
      const params = new URLSearchParams({venue});
      if (mode === 'request' || mode === 'birthday') params.set('action',mode);
      return '/venues?' + params;
    }
    const match = /^\/q\/([a-z0-9-]{3,35})\/?$/.exec(url.pathname);
    const dj = match ? match[1] : url.searchParams.get('dj');
    if ((!match && !['/','/index.html','/widget.html'].includes(url.pathname)) ||
        !/^[a-z0-9-]{3,35}$/.test(dj || '')) return null;
    const params = new URLSearchParams({dj});
    const set = url.searchParams.get('set');
    if (/^[a-f0-9]{48}$/.test(set || '')) params.set('set',set);
    if (table !== null) {
      if (!params.has('set') || !/^[a-f0-9]{48}$/.test(table)) return null;
      params.set('table',table);
    }
    if (match && mode === 'profile' && !params.has('set')) return '/q/' + encodeURIComponent(dj);
    return '/?' + params + (mode === 'birthday' ? '#birthdayPanel' : mode === 'request' ? '#songPanel' : '');
  }
  function stopCamera() {
    attempt++;
    clearTimeout(timer);
    camera?.getTracks().forEach(track => track.stop());
    camera = null;
    video.srcObject = null;
    video.hidden = true;
    cameraState('idle', 'Camera preview');
  }
  function loadDecoder() {
    if (typeof window.jsQR === 'function') return Promise.resolve(window.jsQR);
    if (!decoder) {
      decoder = new Promise((resolve,reject) => {
        const script = document.createElement('script');
        script.src = '/qr-decoder.js?v=1.4.0';
        script.onload = () => {
          if (typeof window.jsQR === 'function') resolve(window.jsQR);
          else { script.remove(); reject(new Error('QR decoder unavailable')); }
        };
        script.onerror = () => { script.remove(); reject(new Error('QR decoder unavailable')); };
        document.head.append(script);
      }).catch(error => { decoder = null; throw error; });
    }
    return decoder;
  }
  function accept(value) {
    if (captured || !dialog.open) return false;
    const target = destination(value,action);
    if (!target) {
      status.textContent = 'This is not a recognized REQUESTDROP QR code. Try a DJ, venue or table code.';
      return false;
    }
    captured = true;
    status.textContent = 'QR code captured! Opening profile…';
    stopCamera();
    cameraState('captured', 'QR code detected');
    location.assign(new URL(target,'https://requestdrop.us').href);
    return true;
  }
  async function decode(source,width,height,limit) {
    if (!width || !height) return null;
    if (detector) {
      try {
        const codes = await detector.detect(source);
        if (codes.length) return codes[0].rawValue;
      } catch {}
    }
    const read = await loadDecoder();
    if (!ctx) throw new Error('Image decoding unavailable');
    const scale = Math.min(1,limit / Math.max(width,height));
    canvas.width = Math.max(1,Math.round(width*scale));
    canvas.height = Math.max(1,Math.round(height*scale));
    ctx.drawImage(source,0,0,canvas.width,canvas.height);
    const frame = ctx.getImageData(0,0,canvas.width,canvas.height);
    return read(frame.data,frame.width,frame.height,{inversionAttempts:'attemptBoth'})?.data || null;
  }
  async function scan(version) {
    if (version !== attempt || !dialog.open || captured) return;
    try {
      if (video.readyState >= 2 && video.videoWidth) {
        const value = await decode(video,video.videoWidth,video.videoHeight,960);
        if (version !== attempt || !dialog.open) return;
        if (value && accept(value)) return;
      }
    } catch {
      if (version !== attempt || !dialog.open) return;
      stopCamera();
      cameraState('error', 'Use a QR photo');
      status.textContent = 'Live scanning is unavailable. Choose a photo of the QR code below.';
      return;
    }
    if (version === attempt && dialog.open) timer = setTimeout(() => scan(version),120);
  }
  async function startCamera() {
    stopCamera();
    captured = false;
    const version = attempt;
    cameraState('loading', 'Waiting for camera…');
    status.textContent = 'Allow camera access, then hold a QR code in view.';
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera unavailable');
      const stream = await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}},audio:false});
      if (version !== attempt || !dialog.open) {stream.getTracks().forEach(track => track.stop());return;}
      camera = stream;
      video.muted = true;
      video.playsInline = true;
      video.setAttribute('playsinline', '');
      video.setAttribute('autoplay', '');
      video.setAttribute('muted', '');
      video.srcObject = stream;
      video.hidden = false;
      await video.play();
      if (version !== attempt || !dialog.open) return;
      cameraState('scanning', 'Scanning…');
      status.textContent = 'Center the QR code in the camera. It will open automatically.';
      scan(version);
    } catch {
      if (version !== attempt || !dialog.open) return;
      stopCamera();
      cameraState('error', 'Camera unavailable');
      status.textContent = 'Camera access is unavailable. Allow camera access in your browser or choose a QR photo below.';
    }
  }
  async function openScanner(event) {
    if (typeof dialog.showModal !== 'function') return;
    event.preventDefault();
    if (dialog.open) return;
    action = event.currentTarget.dataset.scanAction || pageAction || 'profile';
    if (!['request','birthday','profile'].includes(action)) action = 'profile';
    const menu = document.getElementById('homeMenu');
    if (menu?.open) menu.close();
    dialog.showModal();
    await startCamera();
  }
  if (retry) retry.addEventListener('click',() => { if (dialog.open) startCamera(); });
  if (photo) photo.addEventListener('change',async () => {
    const file = photo.files?.[0];
    if (!file || !dialog.open) return;
    stopCamera();
    captured = false;
    const version = attempt;
    cameraState('loading', 'Reading QR photo…');
    status.textContent = 'Reading your QR photo…';
    let objectUrl;
    try {
      if (file.size > 25*1024*1024) throw new Error('Image too large');
      objectUrl = URL.createObjectURL(file);
      const image = new Image();
      image.src = objectUrl;
      await image.decode();
      const value = await decode(image,image.naturalWidth,image.naturalHeight,1800);
      if (version !== attempt || !dialog.open) return;
      cameraState('idle', 'Photo scan complete');
      if (!value) status.textContent = 'No QR code found. Try a clearer photo or restart the camera.';
      else accept(value);
    } catch {
      if (version === attempt && dialog.open) status.textContent = 'Could not read this image. Try another photo or restart the camera.';
    } finally {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      photo.value = '';
    }
  });
  for (const trigger of triggers) trigger.addEventListener('click',openScanner);
  dialog.addEventListener('close',stopCamera);
  window.addEventListener('pagehide',stopCamera);
})();

