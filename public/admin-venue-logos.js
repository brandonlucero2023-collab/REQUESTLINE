const logoSearch = $('venueLogoSearch');
const logoChoice = $('venueLogoChoice');
const logoEditor = $('venueLogoEditor');
const logoRemove = $('venueLogoRemove');
const logoFile = $('venueLogoFile');
const logoStatus = $('venueLogoStatus');
let logoVenues = [];

async function venueLogoImage(file) {
  if (!file || file.size > 12 * 1024 * 1024) throw new Error('Choose a PNG, JPG or WebP image under 12 MB.');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    for (const size of [512, 384, 256]) {
      const scale = Math.min(1, size / Math.max(image.naturalWidth, image.naturalHeight));
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      const base64 = canvas.toDataURL('image/png').split(',')[1];
      if (base64 && base64.length <= 750000) return base64;
    }
    throw new Error('Choose a smaller logo.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

function selectLogoVenue() {
  const venue = logoVenues.find(item => item.id === logoChoice.value);
  logoEditor.hidden = !venue;
  logoFile.value = '';
  if (!venue) return;
  logoRemove.hidden = !venue.hasUpload;
  $('venueLogoPrint').href = '/print/venue/' + venue.id;
}

logoSearch.onsubmit = async event => {
  event.preventDefault();
  const button = logoSearch.querySelector('button');
  button.disabled = true;
  $('venueLogoResults').hidden = true;
  logoEditor.hidden = true;
  logoStatus.textContent = 'Finding venues…';
  try {
    const query = $('venueLogoQuery').value.trim();
    const {venues} = await call('venue-logos?q=' + encodeURIComponent(query));
    logoVenues = venues;
    logoChoice.replaceChildren(...venues.map(venue => new Option(venue.name + ' — ' + venue.address, venue.id)));
    $('venueLogoResults').hidden = !venues.length;
    selectLogoVenue();
    logoStatus.textContent = venues.length ? '' : 'No venues found. Try another name or street address.';
  } catch (error) {
    logoStatus.textContent = error.message;
  } finally {
    button.disabled = false;
  }
};
logoChoice.onchange = selectLogoVenue;

async function updateVenueLogo(remove) {
  const venue = logoVenues.find(item => item.id === logoChoice.value);
  if (!venue) return;
  const buttons = [...logoSearch.querySelectorAll('button'), $('venueLogoSave'), logoRemove, logoChoice];
  buttons.forEach(button => { button.disabled = true; });
  logoStatus.textContent = remove ? 'Removing logo…' : 'Saving logo…';
  try {
    const data = remove ? undefined : {
      image: await venueLogoImage(logoFile.files[0]),
      background: $('venueLogoBackdrop').value
    };
    const result = await call('venue-logos/' + venue.id, remove ? 'DELETE' : 'PUT', data);
    venue.hasUpload = result.hasUpload;
    selectLogoVenue();
    logoStatus.textContent = remove ? 'Uploaded logo removed.' : 'Logo saved. Open the venue PDF to see it.';
  } catch (error) {
    logoStatus.textContent = error.message;
  } finally {
    buttons.forEach(button => { button.disabled = false; });
  }
}
logoEditor.onsubmit = event => {
  event.preventDefault();
  updateVenueLogo(false);
};
logoRemove.onclick = () => {
  if (confirm('Remove the uploaded logo for this venue?')) updateVenueLogo(true);
};
