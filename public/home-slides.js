(() => {
  const stage = document.getElementById('landingStage');
  if (stage.hidden) return;

  const slides = Array.from(stage.querySelectorAll('.home-slide'));
  const dots = Array.from(stage.querySelectorAll('.home-slide-dots button'));
  const pause = document.getElementById('homeSlidePause');
  const track = document.getElementById('homeSlides');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let index = 0;
  let playing = !motion.matches;
  let hovering = false;
  let startTouch;
  let timer;

  function schedule() {
    clearTimeout(timer);
    if (playing && !hovering && !document.hidden) {
      timer = setTimeout(() => showSlide(index + 1), 6400);
    }
  }

  function showSlide(next) {
    const previous = index;
    index = (next + slides.length) % slides.length;
    if (previous !== index) {
      slides[previous].hidden = true;
      slides[previous].classList.remove('is-entering');
      slides[index].hidden = false;
      slides[index].classList.add('is-entering');
      dots[previous].removeAttribute('aria-current');
      dots[index].setAttribute('aria-current', 'true');
    }
    schedule();
  }

  function setPlaying(value) {
    playing = value;
    pause.dataset.paused = String(!playing);
    pause.setAttribute('aria-label', playing ? 'Pause slides' : 'Play slides');
    track.setAttribute('aria-live', playing ? 'off' : 'polite');
    schedule();
  }

  dots.forEach((dot, next) => dot.addEventListener('click', () => {
    setPlaying(false);
    showSlide(next);
  }));
  pause.addEventListener('click', () => setPlaying(!playing));
  stage.addEventListener('focusin', event => {
    if (event.target !== pause) setPlaying(false);
  });
  stage.addEventListener('pointerenter', event => {
    if (event.pointerType !== 'mouse') return;
    hovering = true;
    schedule();
  });
  stage.addEventListener('pointerleave', event => {
    if (event.pointerType !== 'mouse') return;
    hovering = false;
    schedule();
  });
  track.addEventListener('touchstart', event => {
    startTouch = event.touches.length === 1 ? event.touches[0] : null;
  }, {passive: true});
  track.addEventListener('touchend', event => {
    if (!startTouch) return;
    const end = event.changedTouches[0];
    const dx = end.clientX - startTouch.clientX;
    const dy = end.clientY - startTouch.clientY;
    startTouch = null;
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    setPlaying(false);
    showSlide(index + (dx < 0 ? 1 : -1));
  }, {passive: true});
  track.addEventListener('touchcancel', () => { startTouch = null; });
  motion.addEventListener('change', () => { if (motion.matches) setPlaying(false); });
  document.addEventListener('visibilitychange', schedule);
  document.getElementById('homeSlideControls').hidden = false;
  setPlaying(playing);
})();
