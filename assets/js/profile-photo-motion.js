const GSAP_SRC = 'assets/vendor/gsap/gsap.min.js';
const pendingScripts = new WeakMap();

const DROPLETS = [
  { x: -16, y: -38, angle: -24, size: 8 },
  { x: 2, y: -44, angle: 12, size: 6 },
  { x: 20, y: -26, angle: 36, size: 9 },
  { x: 22, y: -6, angle: 78, size: 7 },
  { x: 9, y: 12, angle: 145, size: 6 },
  { x: -22, y: 4, angle: -118, size: 8 },
  { x: -34, y: -18, angle: -64, size: 9 }
];

export const BUBBLE_BURSTS = Object.freeze({
  iris: {
    points: DROPLETS.map(({ x, y }) => [x, y]),
    stagger: .012, spread: .20, fade: .18, drift: [1.22, 13], stretch: 1.22
  },
  diagonal: {
    points: [[-12, -8], [-20, -18], [-28, -14], [-36, -31], [-45, -27], [-52, -42], [-62, -53]],
    stagger: .024, spread: .21, fade: .15, drift: [1.18, -10], stretch: 1.48
  },
  mirror: {
    points: [[-15, -6], [14, -6], [-25, -19], [18, -19], [-34, 3], [22, 3], [-29, -31]],
    stagger: .009, spread: .17, fade: .21, drift: [1.17, 5], stretch: .90
  },
  dissolve: {
    points: [[-9, -13], [1, -18], [11, -14], [14, -4], [5, 7], [-7, 6], [-14, -4]],
    stagger: .004, spread: .22, fade: .29, drift: [1.65, -9], stretch: .74
  },
  rise: {
    points: [[-21, -35], [-15, -53], [-7, -68], [2, -78], [10, -67], [17, -51], [22, -32]],
    stagger: .012, spread: .24, fade: .18, drift: [1.2, 20], stretch: 1.65
  },
  turn: {
    points: [[17, -8], [15, -27], [0, -40], [-17, -44], [-34, -36], [-45, -20], [-49, 0]],
    stagger: .025, spread: .23, fade: .16, drift: [1.16, 9], stretch: 1.10
  },
  fall: {
    points: [[-14, -24], [0, -30], [14, -20], [-17, -12], [9, -9], [-8, 1], [17, 4]],
    stagger: .022, spread: .15, fade: .27, drift: [1, 32], stretch: 1.56
  }
});

function diagonalClip(progress) {
  const clamped = Math.max(0, Math.min(1, progress));
  if (clamped <= 0.55) {
    const t = clamped / 0.55;
    const x = (t * 100).toFixed(2);
    const y = (t * 14).toFixed(2);
    const leftX = (t * 19).toFixed(2);
    const leftY = (t * 100).toFixed(2);
    return `polygon(0% 0%, ${x}% 0%, ${x}% ${y}%, ${leftX}% ${leftY}%, 0% ${leftY}%)`;
  }
  const t = (clamped - 0.55) / 0.45;
  const rightY = (14 + t * 86).toFixed(2);
  const bottomX = (19 + t * 81).toFixed(2);
  return `polygon(0% 0%, 100% 0%, 100% ${rightY}%, ${bottomX}% 100%, 0% 100%)`;
}

function irisGeometry(stage, button) {
  const stageRect = stage?.getBoundingClientRect?.();
  const buttonRect = button?.getBoundingClientRect?.();
  if (!stageRect?.width || !stageRect?.height || !buttonRect?.width || !buttonRect?.height) {
    return { x: '86%', y: '90%', radius: '145%' };
  }
  const cx = buttonRect.left - stageRect.left + buttonRect.width / 2;
  const cy = buttonRect.top - stageRect.top + buttonRect.height / 2;
  const dx = Math.max(cx, stageRect.width - cx);
  const dy = Math.max(cy, stageRect.height - cy);
  const radius = Math.hypot(dx, dy) + 2;
  return {
    x: `${cx.toFixed(1)}px`,
    y: `${cy.toFixed(1)}px`,
    radius: `${radius.toFixed(1)}px`
  };
}

export const PHOTO_TRANSITIONS = Object.freeze({
  iris(gsap, layer, { stage, button, onDone }) {
    const { x, y, radius } = irisGeometry(stage, button);
    return gsap.fromTo(layer,
      { clipPath: `circle(0px at ${x} ${y})` },
      { clipPath: `circle(${radius} at ${x} ${y})`, duration: 0.56, ease: 'power3.out',
        clearProps: 'clipPath', onComplete: onDone, onInterrupt: onDone }
    );
  },
  diagonal(gsap, layer, { onDone }) {
    const state = { progress: 0 };
    if (layer.style) layer.style.clipPath = diagonalClip(0);
    return gsap.to(state, {
      progress: 1, duration: 0.54, ease: 'power2.inOut',
      onUpdate() { if (layer.style) layer.style.clipPath = diagonalClip(state.progress); },
      onComplete() { if (layer.style) layer.style.clipPath = ''; onDone(); },
      onInterrupt() { if (layer.style) layer.style.clipPath = ''; onDone(); }
    });
  },
  mirror(gsap, layer, { onDone }) {
    return gsap.fromTo(layer,
      { clipPath: 'inset(0% 50% 0% 50%)' },
      { clipPath: 'inset(0% 0% 0% 0%)', duration: 0.52, ease: 'power3.out',
        clearProps: 'clipPath', onComplete: onDone, onInterrupt: onDone }
    );
  },
  dissolve(gsap, layer, { onDone }) {
    return gsap.fromTo(layer,
      { opacity: 0, scale: 1.08 },
      { opacity: 1, scale: 1, duration: 0.52, ease: 'power2.out',
        clearProps: 'opacity,transform', onComplete: onDone, onInterrupt: onDone }
    );
  },
  rise(gsap, layer, { onDone }) {
    return gsap.fromTo(layer,
      { yPercent: 100 },
      { yPercent: 0, duration: 0.52, ease: 'power3.out',
        clearProps: 'transform', onComplete: onDone, onInterrupt: onDone }
    );
  },
  turn(gsap, layer, { onDone }) {
    return gsap.fromTo(layer,
      { transformPerspective: 550, rotationY: -88, transformOrigin: 'left center' },
      { transformPerspective: 550, rotationY: 0, duration: 0.56, ease: 'power3.out',
        clearProps: 'transform,transformOrigin', onComplete: onDone, onInterrupt: onDone }
    );
  },
  fall(gsap, layer, { onDone }) {
    return gsap.fromTo(layer,
      { clipPath: 'inset(0% 0% 100% 0%)' },
      { clipPath: 'inset(0% 0% 0% 0%)', duration: 0.52, ease: 'power3.out',
        clearProps: 'clipPath', onComplete: onDone, onInterrupt: onDone }
    );
  }
});

export function loadGsap(document, window) {
  if (window.gsap) return Promise.resolve(window.gsap);
  const existing = pendingScripts.get(document);
  if (existing) return existing;
  const promise = new Promise(resolve => {
    const current = document.querySelector?.(`script[src="${GSAP_SRC}"]`);
    const script = current || document.createElement?.('script');
    if (!script) { resolve(null); return; }
    const finish = () => {
      if (!window.gsap) pendingScripts.delete(document);
      resolve(window.gsap || null);
    };
    const fail = () => {
      pendingScripts.delete(document);
      if (!current) script.remove?.();
      resolve(null);
    };
    script.addEventListener('load', finish, { once: true });
    script.addEventListener('error', fail, { once: true });
    if (!current) {
      script.src = GSAP_SRC;
      script.async = true;
      document.head?.append?.(script);
    }
  });
  pendingScripts.set(document, promise);
  return promise;
}

export function createProfilePhotoMotion({
  document, window, stage, button, ball, droplets,
  gsap: initialGsap, loadGsap: loader = () => loadGsap(document, window)
}) {
  const dropNodes = [...(droplets?.children || [])];
  let engine = initialGsap || window.gsap || null;
  let burstTimeline = null, reformTween = null, photoTween = null, hoverTween = null;
  let cancelBurst = null, cancelReform = null, cancelPhoto = null;
  let hovered = false, destroyed = false, generation = 0;

  dropNodes.forEach((node, index) => {
    const spec = DROPLETS[index % DROPLETS.length];
    node.style?.setProperty?.('--drop-size', `${spec.size}px`);
  });

  async function ensureGsap() {
    if (destroyed) return null;
    if (engine) return engine;
    if (window.gsap) { engine = window.gsap; return engine; }
    const loaded = await loader();
    if (!destroyed && loaded) engine = loaded;
    return engine;
  }

  function clearFeedback() {
    hoverTween?.kill?.();
    hoverTween = null;
  }

  function resetVisuals() {
    generation += 1;
    hovered = false;
    clearFeedback();
    burstTimeline?.kill?.(); burstTimeline = null;
    reformTween?.kill?.(); reformTween = null;
    photoTween?.kill?.(); photoTween = null;
    cancelBurst?.(); cancelBurst = null;
    cancelReform?.(); cancelReform = null;
    cancelPhoto?.(); cancelPhoto = null;
    if (engine) {
      engine.set(ball, { clearProps: 'transform,opacity' });
      if (dropNodes.length) engine.set(dropNodes, { clearProps: 'transform,opacity' });
    }
  }

  function settleHover(scale = 1) {
    if (!engine) return;
    clearFeedback();
    hoverTween = engine.to(ball, {
      scaleX: scale, scaleY: scale, duration: scale > 1 ? 0.22 : 0.18,
      ease: scale > 1 ? 'back.out(2.3)' : 'power2.out', overwrite: 'auto'
    });
  }

  function press() {
    if (!engine) return;
    clearFeedback();
    hoverTween = engine.to(ball, {
      scaleX: 1.15, scaleY: 0.85, duration: 0.09, ease: 'power2.out', overwrite: 'auto'
    });
  }

  async function burst(name) {
    const request = generation;
    const gsap = await ensureGsap();
    if (!gsap || destroyed || request !== generation) return false;
    const pattern = BUBBLE_BURSTS[name] || BUBBLE_BURSTS.iris;
    const [driftX, driftY] = pattern.drift;
    clearFeedback();
    burstTimeline?.kill?.();
    reformTween?.kill?.(); reformTween = null;
    cancelBurst?.(); cancelReform?.(); cancelReform = null;
    return new Promise(resolve => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        cancelBurst = null;
        burstTimeline = null;
        if (dropNodes.length) gsap.set(dropNodes, { clearProps: 'transform,opacity' });
        resolve(true);
      };
      cancelBurst = done;
      const timeline = gsap.timeline({ onComplete: done, onInterrupt: done });
      burstTimeline = timeline;
      timeline
        .to(ball, { scaleX: 1.22, scaleY: 0.72, opacity: 1, duration: 0.08, ease: 'power2.out' }, 0)
        .to(ball, { scaleX: 0.2, scaleY: 0.2, opacity: 0, duration: 0.09, ease: 'power2.in' }, 0.08);
      dropNodes.forEach((node, index) => {
        const spec = DROPLETS[index % DROPLETS.length];
        const [x, y] = pattern.points[index % pattern.points.length];
        const start = .06 + index * pattern.stagger;
        timeline
          .fromTo(node,
            { x: 0, y: 0, rotation: spec.angle, scaleX: 0.35, scaleY: 0.35, opacity: 0 },
            { x, y, rotation: spec.angle, scaleX: 0.84, scaleY: pattern.stretch, opacity: 1,
              duration: pattern.spread, ease: 'power3.out' }, start)
          .to(node,
            { x: x * driftX, y: y + driftY, rotation: spec.angle + 22,
              scaleX: 0.18, scaleY: 0.18, opacity: 0, duration: pattern.fade, ease: 'power2.in' }, start + pattern.spread);
      });
    });
  }

  async function reform() {
    const request = generation;
    const gsap = await ensureGsap();
    if (!gsap || destroyed || request !== generation) {
      return;
    }
    reformTween?.kill?.();
    cancelReform?.();
    return new Promise(resolve => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        cancelReform = null;
        reformTween = null;
        resolve();
      };
      cancelReform = done;
      reformTween = gsap.fromTo(ball,
        { scaleX: 0.22, scaleY: 0.22, opacity: 0 },
        { scaleX: 1, scaleY: 1, opacity: 1, duration: 0.32, ease: 'back.out(2.2)',
          clearProps: 'transform,opacity', onComplete: done, onInterrupt: done }
      );
    });
  }

  async function transition(layer, name) {
    const request = generation;
    const gsap = await ensureGsap();
    const animate = gsap && PHOTO_TRANSITIONS[name];
    if (!animate || destroyed || request !== generation) return;
    photoTween?.kill?.();
    cancelPhoto?.();
    return new Promise(resolve => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        cancelPhoto = null;
        photoTween = null;
        resolve();
      };
      cancelPhoto = done;
      photoTween = animate(gsap, layer, { stage, button, onDone: done });
    });
  }

  return {
    prime: ensureGsap,
    hover(active) {
      if (destroyed) return;
      hovered = active;
      if (active) {
        ensureGsap().then(gsap => {
          if (gsap && hovered && !destroyed && !burstTimeline && !reformTween) settleHover(1.12);
        });
      } else if (!burstTimeline && !reformTween) {
        settleHover(1);
      }
    },
    press() {
      if (!destroyed && !burstTimeline && !reformTween) press();
    },
    burst,
    reform,
    transition,
    reset: resetVisuals,
    destroy() {
      destroyed = true;
      resetVisuals();
    }
  };
}
