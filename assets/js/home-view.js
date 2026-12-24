import { motionIsReduced } from './display-state.js?v=20261123-performance';
import { createProfilePhotoMotion } from './profile-photo-motion.js?v=20261218-photo-bursts';

// Incoming links from articles and the paper have destinations in the plain view.
const profileTargets = new Map([
  ['#about', 'profile'], ['#work', 'profile-projects'], ['#writing', 'profile-writing'],
  ['#contact', 'profile-contact'], ['#featured-project', 'profile-projects'], ['#carrom-project', 'profile-projects']
]);

function relativeLuminance(rgb) {
  const [red, green, blue] = rgb.map(value => {
    const channel = value / 255;
    return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
  });
  return .2126 * red + .7152 * green + .0722 * blue;
}

function photoBackdrop(image, stage, button, context) {
  const frame = stage?.getBoundingClientRect?.();
  const trigger = button.getBoundingClientRect?.();
  if (!context || !image.naturalWidth || !frame?.width || !frame.height || !trigger?.width) return [];
  const scale = Math.max(frame.width / image.naturalWidth, frame.height / image.naturalHeight);
  const x = trigger.left - frame.left + trigger.width / 2;
  const y = trigger.top - frame.top + trigger.height / 2;
  const left = (x - 19 + (image.naturalWidth * scale - frame.width) / 2) / scale;
  const top = (y - 19 + (image.naturalHeight * scale - frame.height) / 2) / scale;
  try {
    context.drawImage(image, left, top, 38 / scale, 38 / scale, 0, 0, 9, 9);
    const pixels = context.getImageData(0, 0, 9, 9).data;
    return [4, 10, 16, 36, 44, 64, 70, 76].map(index => {
      const offset = index * 4;
      return relativeLuminance([pixels[offset], pixels[offset + 1], pixels[offset + 2]]);
    });
  } catch {
    return [];
  }
}

function contrastSwatch(color, backdrop) {
  if (!backdrop.length) return color;
  const rgb = color.slice(1).match(/../g).map(value => parseInt(value, 16));
  function score(candidate) {
    const light = relativeLuminance(candidate);
    // Compare against the lower quarter of the samples so bright spots do not hide a weak edge.
    return backdrop.map(sample => (Math.max(sample, light) + .05) / (Math.min(sample, light) + .05))
      .sort((a, b) => a - b)[2];
  }
  const original = score(rgb);
  if (original >= 3) return color;
  let best = rgb, bestScore = original;
  for (const amount of [.36, .54, .76, .88]) {
    for (const neutral of [0, 255]) {
      const shade = rgb.map(value => Math.round(value + (neutral - value) * amount));
      const shadeScore = score(shade);
      if (shadeScore > bestScore) {
        best = shade;
        bestScore = shadeScore;
      }
    }
    if (bestScore >= 3) break;
  }
  if (best === rgb) return color;
  return '#' + best.map(value => value.toString(16).padStart(2, '0')).join('');
}

function bindProfilePhotos({ document, window, motion, gsap, loadGsap }) {
  const stage = document.querySelector('.profile-photo-stage');
  const portrait = document.querySelector('.profile-photo');
  const stack = document.querySelector('.profile-photo-stack');
  const button = document.querySelector('.profile-photo-trigger');
  const ball = document.querySelector('.profile-photo-ball');
  const droplets = document.querySelector('.profile-photo-droplets');
  const status = document.querySelector('.profile-photo-status');
  const photos = document.getElementById('profile-photos')?.content.querySelectorAll('img');
  if (!portrait || !stack || !button || !ball || !droplets || !status || !photos?.length) return;

  const frames = [portrait, ...photos];
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  const finePointer = window.matchMedia?.('(hover: hover) and (pointer: fine)');
  const animator = createProfilePhotoMotion({
    document, window, stage, button, ball, droplets, gsap, loadGsap
  });
  let nextIndex = 1, shown = portrait, pending, paletteImage = portrait, sampleContext;
  let photoReturnTimer;
  const reduced = () => motionIsReduced(document.documentElement, motion);

  function tintBall(photo) {
    paletteImage = photo;
    if (sampleContext === undefined && photo.naturalWidth) {
      const sample = document.createElement?.('canvas');
      if (sample) {
        sample.width = sample.height = 9;
        sampleContext = sample.getContext('2d', { willReadFrequently: true });
      }
    }
    const backdrop = photoBackdrop(photo, stage, button, sampleContext);
    const [light, dark] = photo.dataset.ballColors.split(' ');
    ball.style.setProperty('--photo-ball-light', contrastSwatch(light, backdrop));
    ball.style.setProperty('--photo-ball-dark', contrastSwatch(dark, backdrop));
  }

  function cancelPhotoReturn() {
    window.clearTimeout(photoReturnTimer);
    photoReturnTimer = undefined;
  }

  function reset() {
    cancelPhotoReturn();
    animator.reset();
    if (!pending && shown === portrait && nextIndex === 1) return;
    pending = null;
    nextIndex = 1;
    shown = portrait;
    delete button.dataset.photoBurst;
    stack.replaceChildren();
    portrait.removeAttribute('aria-hidden');
    button.removeAttribute('aria-disabled');
    status.removeAttribute('data-error');
    status.textContent = '';
    tintBall(portrait);
  }

  async function showPhoto(photo, image) {
    image.alt = photo.alt;
    image.src = photo.getAttribute('src');
    try {
      await image.decode();
    } catch {
      if (pending === image) {
        status.setAttribute('data-error', '');
        status.textContent = 'Photo unavailable.';
      }
      return false;
    }
    if (pending !== image) return false;

    image.className = 'profile-photo-layer';
    image.dataset.photoTransition = photo.dataset.photoTransition;
    image.dataset.ballColors = photo.dataset.ballColors;
    image.setAttribute('aria-hidden', 'true');
    stack.append(image);
    tintBall(image);
    if (!reduced()) await animator.transition(image, photo.dataset.photoTransition);
    if (pending !== image) return false;

    if (shown !== portrait) shown.remove();
    if (photo === portrait) {
      image.remove();
      portrait.removeAttribute('aria-hidden');
      shown = portrait;
      paletteImage = portrait;
    } else {
      portrait.setAttribute('aria-hidden', 'true');
      image.removeAttribute('aria-hidden');
      delete image.dataset.photoTransition;
      shown = image;
    }
    status.textContent = photo.alt;
    return true;
  }

  async function advance() {
    if (pending) return;
    const photo = frames[nextIndex];
    nextIndex = (nextIndex + 1) % frames.length;
    const image = new window.Image();
    pending = image;
    window.clearTimeout(photoReturnTimer);
    photoReturnTimer = window.setTimeout(reset, 3000);
    button.setAttribute('aria-disabled', 'true');
    status.removeAttribute('data-error');
    status.textContent = '';
    let burstDone = Promise.resolve(false);
    if (!reduced()) {
      droplets.style.setProperty('--photo-drop-light', ball.style.getPropertyValue('--photo-ball-light'));
      droplets.style.setProperty('--photo-drop-dark', ball.style.getPropertyValue('--photo-ball-dark'));
      button.dataset.photoBurst = '';
      burstDone = animator.burst(photo.dataset.photoTransition);
    }
    const photoDone = showPhoto(photo, image);
    const [didBurst, didShowPhoto] = await Promise.all([burstDone, photoDone]);
    if (pending !== image) return;
    if (didBurst && !reduced()) await animator.reform();
    if (pending !== image) return;
    delete button.dataset.photoBurst;
    pending = null;
    button.removeAttribute('aria-disabled');
    if (photo === portrait && didShowPhoto) cancelPhotoReturn();
  }

  function dismissOutside(event) {
    if (!button.contains(event.target)) reset();
  }
  function dismissOnEscape(event) {
    if (event.key === 'Escape') reset();
  }
  function onEnter(event) {
    if (reduced()) return;
    if (event.pointerType && event.pointerType !== 'mouse') return;
    if (finePointer && !finePointer.matches) return;
    if (!pending) animator.hover(true);
  }
  function onLeave() {
    if (!pending) animator.hover(false);
  }
  function onFocus() {
    if (reduced() || pending) return;
    animator.hover(true);
  }
  function onBlur() {
    if (!pending) animator.hover(false);
  }
  function onPress() {
    if (reduced() || pending) return;
    animator.press();
  }
  function onPreferenceChange() {
    if (reduced()) animator.reset();
  }

  button.addEventListener('pointerenter', onEnter, options);
  button.addEventListener('pointerleave', onLeave, options);
  button.addEventListener('pointerdown', onPress, options);
  button.addEventListener('focus', onFocus, options);
  button.addEventListener('blur', onBlur, options);
  button.addEventListener('click', advance, options);
  button.addEventListener('keydown', event => {
    if (event.key === 'Tab') reset();
  }, options);
  document.addEventListener('pointerdown', dismissOutside, options);
  document.addEventListener('keydown', dismissOnEscape, options);
  document.addEventListener('home-view:change', reset, options);
  document.addEventListener('display-preferences:change', onPreferenceChange, options);
  document.addEventListener('visibilitychange', reset, options);
  window.addEventListener('pagehide', reset, options);
  motion?.addEventListener?.('change', onPreferenceChange, options);
  const refreshPalette = () => tintBall(paletteImage);
  portrait.addEventListener?.('load', refreshPalette, options);
  button.hidden = false;
  refreshPalette();
  const resize = stage && window.ResizeObserver ? new window.ResizeObserver(refreshPalette) : null;
  resize?.observe(stage);
  return () => {
    listeners.abort();
    resize?.disconnect();
    animator.destroy();
    reset();
    button.hidden = true;
  };
}

export function createHomeView({ document, window, gsap, loadGsap }) {
  const root = document.documentElement;
  const tools = document.querySelector('.profile-tools');
  const header = document.querySelector('.header-tools');
  const display = document.querySelector('.display-trigger');
  const counter = document.querySelector('.live-counter');
  const studio = document.querySelector('.live-presence-wrap');
  const fallback = document.getElementById('portfolio-toggle');
  const links = document.querySelectorAll('[data-view-switch]');
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const connection = window.navigator.connection;
  const releasePhotos = bindProfilePhotos({ document, window, motion, gsap, loadGsap });
  let transition, destroyed = false;

  function render(view) {
    if (root.dataset.homeView === view) return;
    root.dataset.homeView = view;
    if (view === 'profile') {
      if (display) tools.prepend(display);
      if (counter) tools.prepend(counter);
    } else {
      if (display) header.append(display);
      if (counter) studio.prepend(counter);
    }
    document.dispatchEvent(new window.CustomEvent('home-view:change'));
  }
  function canAnimate() {
    const { hardwareConcurrency, deviceMemory } = window.navigator;
    return document.startViewTransition && !document.hidden && !motionIsReduced(root, motion)
      && !connection?.saveData && !(hardwareConcurrency > 0 && hardwareConcurrency <= 4)
      && !(deviceMemory > 0 && deviceMemory <= 4);
  }
  function stop() {
    transition?.skipTransition();
    transition = null;
    delete root.dataset.switching;
  }
  function restore() {
    const { history, location } = window;
    // New fragment entries inherit the current view. Only the switch can create
    // the first portfolio entry, so a copied URL never opts another visitor in.
    const view = history.state?.homeView ?? root.dataset.homeView ?? (fallback?.checked ? 'portfolio' : 'profile');
    const target = view === 'profile' && profileTargets.get(location.hash);
    if (!history.state?.homeView || target) {
      try { history.replaceState({ ...history.state, homeView: view }, '', target ? '#' + target : location.href); }
      catch { /* History may be unavailable. Keep the selected view usable. */ }
    }
    if (view !== root.dataset.homeView) {
      stop();
      render(view);
    }
    if (target) document.getElementById(target)?.scrollIntoView({ behavior: 'instant' });
  }
  function checkMotion() {
    // The browser still commits the pending navigation when only motion is skipped.
    if (transition && !canAnimate()) transition.skipTransition();
  }
  function activate(event) {
    if (event.defaultPrevented || event.button > 0) return;
    const view = event.currentTarget.dataset.viewSwitch;
    const hash = view === 'portfolio' ? '#top' : '#profile';
    if (view === root.dataset.homeView) return;
    stop();
    const change = () => {
      try { window.history.pushState({ homeView: view }, '', hash); }
      catch { window.location.hash = hash; }
      render(view);
      window.scrollTo({ top: 0, behavior: 'instant' });
      const heading = document.getElementById(view === 'profile' ? 'profile-title' : 'hero-title');
      heading.setAttribute('tabindex', '-1');
      heading.focus({ preventScroll: true });
    };
    if (!canAnimate()) return change();
    root.dataset.switching = view;
    try {
      const running = document.startViewTransition(() => {
        if (!destroyed && transition === running) change();
      });
      transition = running;
      // A skipped snapshot still runs the DOM update. Never leave a named layer behind.
      running.finished.finally(() => {
        if (transition === running) {
          transition = null;
          delete root.dataset.switching;
        }
      });
    } catch {
      stop();
      change();
    }
  }

  function dismissTooltip(event) {
    if (event.key !== 'Escape') return;
    tools.dataset.dismissed = 'true';
  }
  function resetTooltip() { delete tools.dataset.dismissed; }

  restore();
  tools.addEventListener('focusin', resetTooltip);
  tools.addEventListener('pointerover', resetTooltip);
  document.addEventListener('keydown', dismissTooltip);
  links.forEach(link => link.addEventListener('click', activate));
  window.addEventListener('popstate', restore);
  window.addEventListener('hashchange', restore);
  document.addEventListener('display-preferences:change', checkMotion);
  document.addEventListener('visibilitychange', checkMotion);
  connection?.addEventListener('change', checkMotion);
  return { destroy() {
    destroyed = true;
    stop();
    releasePhotos?.();
    tools.removeEventListener('focusin', resetTooltip);
    tools.removeEventListener('pointerover', resetTooltip);
    document.removeEventListener('keydown', dismissTooltip);
    resetTooltip();
    links.forEach(link => link.removeEventListener('click', activate));
    window.removeEventListener('popstate', restore);
    window.removeEventListener('hashchange', restore);
    document.removeEventListener('display-preferences:change', checkMotion);
    document.removeEventListener('visibilitychange', checkMotion);
    connection?.removeEventListener('change', checkMotion);
    if (display) header.append(display);
    if (counter) studio.prepend(counter);
    delete root.dataset.homeView;
  } };
}

if (typeof document !== 'undefined' && typeof window !== 'undefined') createHomeView({ document, window });
