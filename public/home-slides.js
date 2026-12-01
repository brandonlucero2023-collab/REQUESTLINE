(() => {
  const stage = document.getElementById('landingStage');
  if (stage.hidden) return;

  const slides = Array.from(stage.querySelectorAll('.home-slide'));
  const dots = Array.from(stage.querySelectorAll('.home-slide-dots button'));
  const track = document.getElementById('homeSlides');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let index = 0;
  let hovering = false;
  let startTouch;
  let timer;

  function schedule() {
    clearTimeout(timer);
    const auto = !motion.matches && !hovering && !startTouch &&
      !track.contains(document.activeElement) && !document.hidden;
    track.setAttribute('aria-live', auto ? 'off' : 'polite');
    if (auto) {
      timer = setTimeout(() => showSlide(index + 1), 3750);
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

  dots.forEach((dot, next) => dot.addEventListener('click', () => showSlide(next)));
  track.addEventListener('focusin', schedule);
  track.addEventListener('focusout', () => queueMicrotask(schedule));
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
    schedule();
  }, {passive: true});
  track.addEventListener('touchend', event => {
    if (!startTouch) return;
    const end = event.changedTouches[0];
    const dx = end.clientX - startTouch.clientX;
    const dy = end.clientY - startTouch.clientY;
    startTouch = null;
    if (Math.abs(dx) >= 48 && Math.abs(dx) >= Math.abs(dy) * 1.5) {
      showSlide(index + (dx < 0 ? 1 : -1));
    } else {
      schedule();
    }
  }, {passive: true});
  track.addEventListener('touchcancel', () => {
    startTouch = null;
    schedule();
  });
  motion.addEventListener('change', schedule);
  document.addEventListener('visibilitychange', schedule);
  document.getElementById('homeSlideControls').hidden = false;
  schedule();
})();
