import { motionIsReduced } from './display-state.js?v=20261123-performance';
export const CURSOR_COLORS = ['#5f7288', '#796783', '#56776c', '#916c59', '#79764f'];
const LEGACY_COLORS = ['#356dff', '#b045b8', '#237c64', '#bc4d30', '#7161c4'];
const IDLE_MS = 5000;
const FADE_MS = 3000;
const PLAYOUT_DELAY_MS = 400;
const FOLLOW_TIME_MS = 65;
const MAX_CURSOR_SAMPLES = 8;

export function cursorColor(value) {
  if (CURSOR_COLORS.includes(value)) return value;
  return CURSOR_COLORS[Math.max(0, LEGACY_COLORS.indexOf(value))];
}

export function isRecentCursor(cursor, now) {
  return cursor?.visible === true && typeof cursor.section === 'string'
    && Number.isFinite(cursor.x) && cursor.x >= 0 && cursor.x <= 1
    && Number.isFinite(cursor.y) && cursor.y >= 0 && cursor.y <= 1
    && (cursor.pageY === undefined || (Number.isFinite(cursor.pageY) && cursor.pageY >= 0 && cursor.pageY <= 100000))
    && Number.isFinite(cursor.updatedAt) && Math.abs(now - cursor.updatedAt) < IDLE_MS;
}

// Anchor vertical positions to content; use the viewport width so page gutters are included.
export function createLiveCursors({ document, window, onChange, now, enabled = () => true }) {
  const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const color = CURSOR_COLORS[Math.floor(Math.random() * CURSOR_COLORS.length)];
  let cursor = { x: 0, y: 0, pageY: 0, section: 'hero', visible: false, updatedAt: 0 };
  let lastPointer = null;
  let layer = null;
  let destroyed = false;
  let animationFrame = 0;
  const tracks = new Map();
  const idleTimers = new Map();
  const allowed = () => !destroyed && enabled() && !motionIsReduced(document.documentElement, motion);
  const receiveTime = () => window.performance?.now?.() ?? now();
  const sections = () => [...document.querySelectorAll('main > section[id], main > section.hero')];
  const regions = () => [...document.querySelectorAll('main > section, .site-header, .footer-toolkit, .site-footer')]
    .map((element, index) => ({ element, key: `@${element.id || `region-${index}`}` }));

  function hide() {
    lastPointer = null;
    if (!cursor.visible) return;
    cursor = { ...cursor, visible: false, updatedAt: now() };
    onChange();
  }

  function capture() {
    if (!lastPointer || !allowed() || document.hidden) return hide();
    const { x, y } = lastPointer;
    if (x < 0 || y < 0 || x >= window.innerWidth || y >= window.innerHeight) return hide();
    const region = regions().find(({ element }) => {
      const rect = element.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 && y >= rect.top && y <= rect.bottom;
    });
    // Uncovered layout gaps still share a cursor instead of creating dead zones.
    const rect = region?.element.getBoundingClientRect() || { top: 0, height: window.innerHeight };
    const normalizedX = x / window.innerWidth;
    const normalizedY = Math.max(0, Math.min(1, (y - rect.top) / rect.height));
    const pageY = (window.scrollY || 0) + y;
    const sectionId = region?.key || '@viewport';
    if (cursor.visible && cursor.x === normalizedX && cursor.y === normalizedY
      && cursor.pageY === pageY && cursor.section === sectionId) return;
    cursor = {
      x: normalizedX, y: normalizedY, pageY, section: sectionId, visible: true, updatedAt: now()
    };
    onChange();
  }

  function removeCursor(key) {
    window.clearTimeout(idleTimers.get(key));
    idleTimers.delete(key);
    tracks.get(key)?.node.remove();
    tracks.delete(key);
    if (!tracks.size && animationFrame) {
      window.cancelAnimationFrame?.(animationFrame);
      animationFrame = 0;
    }
  }

  function clear() {
    for (const key of tracks.keys()) removeCursor(key);
    if (animationFrame) window.cancelAnimationFrame?.(animationFrame);
    animationFrame = 0;
  }

  function createRegionBounds() {
    let regionElements;
    let sectionElements;
    const bounds = new Map();
    const canvasHeight = Math.max(document.documentElement?.scrollHeight || 0,
      document.body?.scrollHeight || 0, window.innerHeight);
    const regionBounds = (key, viewportWidth) => {
      if (bounds.has(key)) return bounds.get(key);
      let rect;
      if (key === '@viewport') rect = { top: 0, height: window.innerHeight };
      else {
        const anchor = viewportWidth
          ? (regionElements ||= regions()).find(region => region.key === key)?.element
          : (sectionElements ||= sections()).find(element => (element.id || 'hero') === key);
        rect = anchor?.getBoundingClientRect();
      }
      bounds.set(key, rect);
      return rect;
    };
    regionBounds.canvasHeight = canvasHeight;
    return regionBounds;
  }

  function cursorPosition(sample, regionBounds) {
    if (Number.isFinite(sample.pageY) && sample.pageY > regionBounds.canvasHeight) return null;
    const regionKey = sample.section;
    const viewportWidth = regionKey.startsWith('@');
    let rect = regionBounds(regionKey, viewportWidth);
    const missingRegion = regionKey !== '@viewport' && (!rect || rect.height <= 0);
    if (missingRegion && !Number.isFinite(sample.pageY)) return null;
    if (missingRegion) rect = { left: 0, top: sample.pageY - (window.scrollY || 0), width: window.innerWidth, height: 0 };
    // Older tabs still send positions relative to the section's content width.
    const x = viewportWidth ? sample.x * window.innerWidth : rect.left + sample.x * rect.width;
    const y = missingRegion ? rect.top : rect.top + sample.y * rect.height;
    if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) return null;
    return { x, y };
  }

  function positionAt(track, playhead, regionBounds) {
    const samples = track.samples;
    const toIndex = samples.findIndex(sample => sample.receivedAt >= playhead);
    if (toIndex === -1) {
      return { position: cursorPosition(samples.at(-1).cursor, regionBounds), pending: false };
    }
    if (toIndex === 0) {
      return { position: cursorPosition(samples[0].cursor, regionBounds), pending: samples.length > 1 };
    }

    const fromIndex = toIndex - 1;
    const from = samples[fromIndex];
    const to = samples[toIndex];
    const progress = Math.max(0, Math.min(1, (playhead - from.receivedAt) / (to.receivedAt - from.receivedAt)));
    const first = cursorPosition(from.cursor, regionBounds);
    const second = cursorPosition(to.cursor, regionBounds);
    const before = fromIndex > 0 ? cursorPosition(samples[fromIndex - 1].cursor, regionBounds) : null;
    const after = toIndex + 1 < samples.length ? cursorPosition(samples[toIndex + 1].cursor, regionBounds) : null;
    let position;
    if (!first || !second) position = progress < 1 ? first : second;
    else if (!before || !after) {
      position = {
        x: first.x + (second.x - first.x) * progress,
        y: first.y + (second.y - first.y) * progress
      };
    } else {
      const span = to.receivedAt - from.receivedAt;
      const smooth = axis => {
        const tangentFrom = ((second[axis] - before[axis]) / (to.receivedAt - samples[fromIndex - 1].receivedAt)) * span;
        const tangentTo = ((after[axis] - first[axis]) / (samples[toIndex + 1].receivedAt - from.receivedAt)) * span;
        const square = progress * progress;
        const cube = square * progress;
        const value = (2 * cube - 3 * square + 1) * first[axis]
          + (cube - 2 * square + progress) * tangentFrom
          + (-2 * cube + 3 * square) * second[axis]
          + (cube - square) * tangentTo;
        return Math.max(Math.min(first[axis], second[axis]), Math.min(Math.max(first[axis], second[axis]), value));
      };
      position = { x: smooth('x'), y: smooth('y') };
    }
    return { position, pending: playhead < samples.at(-1).receivedAt };
  }

  function paint(track, position, frameTime, snap = false) {
    if (!position) {
      track.node.hidden = true;
      track.renderedPosition = null;
      track.lastFrameAt = frameTime;
      return;
    }
    track.node.hidden = false;
    if (!track.renderedPosition || snap) track.renderedPosition = { ...position };
    else {
      const elapsed = Math.max(0, Math.min(100, frameTime - track.lastFrameAt));
      const follow = 1 - Math.exp(-elapsed / FOLLOW_TIME_MS);
      track.renderedPosition.x += (position.x - track.renderedPosition.x) * follow;
      track.renderedPosition.y += (position.y - track.renderedPosition.y) * follow;
      if (Math.hypot(position.x - track.renderedPosition.x, position.y - track.renderedPosition.y) < .5) {
        track.renderedPosition = { ...position };
      }
    }
    track.lastFrameAt = frameTime;
    track.node.style.transform = `translate3d(${track.renderedPosition.x}px, ${track.renderedPosition.y}px, 0)`;
    track.node.dataset.edgeX = track.renderedPosition.x > window.innerWidth - 140 ? 'right' : 'left';
    track.node.dataset.edgeY = track.renderedPosition.y > window.innerHeight - 44 ? 'bottom' : 'top';
    return Math.hypot(position.x - track.renderedPosition.x, position.y - track.renderedPosition.y) >= .5;
  }

  function animateCursors() {
    animationFrame = 0;
    if (!allowed() || document.hidden || document.documentElement.classList.contains('loader-running')) {
      clear();
      return;
    }
    const regionBounds = createRegionBounds();
    const frameTime = receiveTime();
    const playhead = frameTime - PLAYOUT_DELAY_MS;
    let pending = false;
    for (const track of tracks.values()) {
      const result = positionAt(track, playhead, regionBounds);
      const following = paint(track, result.position, frameTime);
      pending ||= result.pending || following;
    }
    if (pending) animationFrame = window.requestAnimationFrame(animateCursors);
  }

  function queueAnimation() {
    if (!animationFrame && typeof window.requestAnimationFrame === 'function') {
      animationFrame = window.requestAnimationFrame(animateCursors);
    }
  }

  function addSample(track, cursor, receivedAt) {
    const previous = track.samples.at(-1);
    const sample = {
      updatedAt: cursor.updatedAt,
      receivedAt: Math.max(receivedAt, (previous?.receivedAt ?? -Infinity) + .1),
      cursor: { ...cursor }
    };
    if (!previous || sample.updatedAt > previous.updatedAt) track.samples.push(sample);
    else if (sample.updatedAt === previous.updatedAt) {
      const samePosition = ['x', 'y', 'pageY', 'section', 'visible'].every(key => sample.cursor[key] === previous.cursor[key]);
      if (samePosition) return false;
      track.samples[track.samples.length - 1] = sample;
    }
    else return false;
    if (!window.requestAnimationFrame) track.samples = [sample];
    else if (track.samples.length > MAX_CURSOR_SAMPLES) track.samples.shift();
    return true;
  }

  function render(visitors, selfKey) {
    if (!allowed() || document.hidden || document.documentElement.classList.contains('loader-running')) {
      clear();
      return;
    }
    const visible = new Set();
    const regionBounds = createRegionBounds();
    const canvasHeight = regionBounds.canvasHeight;
    const receivedAt = receiveTime();
    for (const [key, visitor] of Object.entries(visitors)) {
      if (!visitor || key === selfKey || visitor.path !== (window.location?.pathname || '/') || !isRecentCursor(visitor.cursor, now())) continue;
      if (Number.isFinite(visitor.cursor.pageY) && visitor.cursor.pageY > canvasHeight) continue;
      if (!layer) {
        layer = document.createElement('div');
        layer.className = 'live-cursors';
        layer.setAttribute('aria-hidden', 'true');
        document.body.append(layer);
      }
      let track = tracks.get(key);
      if (!track) {
        const position = cursorPosition(visitor.cursor, regionBounds);
        if (!position) continue;
        const node = document.createElement('div');
        node.className = 'visitor-cursor';
        // Static decorative markup; visitor-provided text is assigned via textContent below.
        node.innerHTML = '<svg viewBox="0 0 24 28" width="16" height="19" aria-hidden="true"><path d="M2 2 7 24 11.5 15 21 11.5Z" /></svg><span></span>';
        layer.append(node);
        track = { node, samples: [], renderedPosition: null, lastFrameAt: receivedAt };
        tracks.set(key, track);
        addSample(track, visitor.cursor, receivedAt);
        paint(track, position, receivedAt, true);
      } else if (addSample(track, visitor.cursor, receivedAt)) {
        if (track.samples.length > 1) queueAnimation();
        else paint(track, cursorPosition(track.samples[0].cursor, regionBounds), receivedAt, true);
      }
      const node = track.node;
      const latestCursor = track.samples.at(-1)?.cursor || visitor.cursor;
      node.style.setProperty('--cursor-color', cursorColor(visitor.color));
      const age = Math.max(0, now() - latestCursor.updatedAt);
      node.dataset.idle = String(age >= FADE_MS);
      const updatedAt = String(latestCursor.updatedAt);
      // Heartbeats keep presence alive without restarting the cursor's idle timer.
      if (node.dataset.updatedAt !== updatedAt) {
        window.clearTimeout(idleTimers.get(key));
        idleTimers.delete(key);
        node.dataset.updatedAt = updatedAt;
        if (age < FADE_MS) {
          idleTimers.set(key, window.setTimeout(() => {
            node.dataset.idle = 'true';
            idleTimers.set(key, window.setTimeout(() => removeCursor(key), IDLE_MS - FADE_MS));
          }, FADE_MS - age));
        } else idleTimers.set(key, window.setTimeout(() => removeCursor(key), IDLE_MS - age));
      }
      node.querySelector('span').textContent = typeof visitor.label === 'string' ? visitor.label.slice(0, 40) : 'Visitor';
      visible.add(key);
    }
    for (const key of tracks.keys()) if (!visible.has(key)) removeCursor(key);
  }

  function onPointerMove(event) {
    if (event.pointerType === 'touch' || !allowed()
      || event.target?.closest?.('input, textarea, select, [contenteditable], .presence-panel, .skill-modal, .display-popover, #loader')) return hide();
    lastPointer = { x: event.clientX, y: event.clientY };
    capture();
  }
  function onMotionChange() { hide(); clear(); }
  function onViewChange() {
    clear();
    if (!destroyed && !document.hidden) capture();
  }
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  document.addEventListener('pointerleave', hide);
  motion?.addEventListener('change', onMotionChange);
  document.addEventListener('display-preferences:change', onMotionChange);
  document.addEventListener('home-view:change', onViewChange);

  return { color, get cursor() { return cursor; }, capture, hide, render, clear, destroy() {
    destroyed = true;
    hide();
    clear();
    layer?.remove();
    layer = null;
    window.removeEventListener('pointermove', onPointerMove);
    document.removeEventListener('pointerleave', hide);
    motion?.removeEventListener('change', onMotionChange);
    document.removeEventListener('display-preferences:change', onMotionChange);
    document.removeEventListener('home-view:change', onViewChange);
  } };
}
