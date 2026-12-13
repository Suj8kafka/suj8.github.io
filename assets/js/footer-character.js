import { findFooterStop, planFooterRoute, placeFooterBubble, planFooterGrab, planFooterSideGrab, planFooterSideRoute, footerGrabHand } from './footer-character-route.js';

const introduction = { message: "Hi, I'm Sujeet Khadka.\nUI/UX designer.", bubbleKind: 'introduction' };
const thoughts = {
  home: ['Start by understanding people.', 'A little breathing room helps.', 'Is the next step clear?'],
  name: ['Type sets the hierarchy.', 'Does this read at a glance?'],
  surname: ['Spacing brings a name together.', 'Hierarchy guides the eye.'],
  artwork: ['Motion connects these pieces.', 'Give that curve room to breathe.', 'Does this interaction feel clear?'],
  contact: ['Make getting in touch easy.', 'Clear labels make the next step easy.'],
  inquiry: ['One clear invitation is enough.', 'Good design starts with questions.'],
  navigation: ['Familiar labels help us navigate.', 'Navigation should feel predictable.'],
  links: ['Where will this link take me?', 'Descriptive links help everyone.'],
  credits: ['Small details need hierarchy too.', 'A footer can be a useful last stop.']
};
const thoughtFor = (target, index = 0) => {
  const lines = thoughts[target] || thoughts.home;
  return lines[index % lines.length];
};
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
// Hand marks in each 256px action-atlas cell, measured from the foot anchor.
const actionBaseline = 235 / 256;
const actionHands = [[197, 106], [178, 113], [188, 114], [186, 100], [128, 128], [227, 98], [230, 99], [180, 109]]
  .map(([x, y]) => ({ x: (x - 128) / 256, y: y / 256 - actionBaseline }));

// Layout is measured only on startup, resizing, font completion and resumption.
export function measureFooterScene({ document, window, footer }) {
  const inner = footer.querySelector('.footer-inner');
  const bounds = inner?.getBoundingClientRect();
  if (!bounds?.width || !bounds.height) return null;
  const relative = node => {
    const rect = node?.getBoundingClientRect();
    if (!rect?.width || !rect.height) return null;
    let left = rect.left, right = rect.right, top = rect.top, bottom = rect.bottom;
    if (node.matches?.('.footer-name, .footer-description, .footer-details > p, .footer-contact span, .footer-colophon > span') && document.createRange) {
      const range = document.createRange();
      range.selectNodeContents(node);
      const text = range.getBoundingClientRect();
      if (text.width) {
        left = text.left; right = text.right;
        // Display glyphs can extend beyond their compact line box.
        top = Math.min(top, text.top); bottom = Math.max(bottom, text.bottom);
      }
    }
    return { left: left - bounds.left, right: right - bounds.left, top: top - bounds.top, bottom: bottom - bounds.top };
  };
  const solid = [...footer.querySelectorAll('a, .footer-box-stage, .footer-motion-toggle')].map(relative).filter(Boolean);
  const scenery = [...footer.querySelectorAll('.footer-name, .footer-description, .footer-details > p, .footer-contact span, .footer-colophon > span')].map(relative).filter(Boolean);
  const obstacles = [...solid, ...scenery];
  const rects = Object.fromEntries([['artwork', '.footer-box-stage'], ['name', '.footer-first-name'], ['surname', '.footer-last-name'], ['contact', '.footer-contact'], ['inquiry', '.footer-inquiry'], ['navigation', '.footer-nav'], ['links', '.footer-profiles'], ['credits', '.footer-colophon']].map(([name, selector]) => [name, relative(footer.querySelector(selector))]));
  if (!rects.artwork) return null;
  const rem = parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 16;
  const size = (parseFloat(window.getComputedStyle(footer).getPropertyValue('--footer-tile-height')) || 178) + 4 * rem;
  const home = { x: Math.max(size / 4 + 8, rects.artwork.left - size / 3.4), y: size, size };
  const stops = { home, artwork: home };
  for (const name of ['name', 'contact', 'inquiry', 'navigation', 'credits', 'surname', 'links']) {
    const rect = rects[name];
    if (!rect) continue;
    stops[name] = findFooterStop({ target: { x: (rect.left + rect.right) / 2, y: (rect.top + rect.bottom) / 2 }, width: bounds.width, height: bounds.height, obstacles, occupied: Object.values(stops).filter(Boolean) });
  }
  return { width: bounds.width, height: bounds.height, obstacles, solid, rects, stops,
    left: bounds.left + (window.scrollX || 0), top: bounds.top + (window.scrollY || 0) };
}

// Standing poses and the snatch use timers. Only journeys request animation frames.
export function createFooterCharacter({ document, window, measure = measureFooterScene, design }) {
  const footer = document.querySelector('.portfolio-footer');
  const actor = footer?.querySelector?.('[data-footer-character]');
  const sprite = actor?.querySelector?.('.footer-character-sprite');
  const sheet = actor?.querySelector?.('.footer-character-sheet');
  const overhead = actor?.querySelector?.('.footer-character-overhead-sheet');
  const action = actor?.querySelector?.('.footer-character-action');
  const actionSheet = action?.querySelector('.footer-character-action-sheet');
  const button = actor?.querySelector?.('.footer-character-control');
  const message = actor?.querySelector?.('.footer-character-message');
  const logo = actor?.querySelector?.('.footer-caught-logo');
  if (!sprite || !sheet || !overhead || !button || !message) return { setRunning() {}, destroy() {} };

  const listeners = [], variants = new Map();
  const tour = ['name', 'inquiry', 'navigation', 'credits', 'links', 'contact', 'surname', 'artwork', 'home'];
  const properties = ['--character-x', '--character-y', '--character-size', '--character-camera-scale', '--character-heading', '--character-bubble-left', '--character-bubble-top', '--character-bubble-width', '--character-bubble-tail-offset'];
  const spriteProperties = ['--character-column', '--character-row', '--character-facing'];
  let scene, location, currentSize = 242, currentView = 'standing';
  let wanted = false, running = false, destroyed = false, started = false, greetingHold = false;
  let ready = sheet.complete && sheet.naturalWidth > 0, overheadReady = overhead.complete && overhead.naturalWidth > 0;
  let actionReady = actionSheet?.complete && actionSheet.naturalWidth > 0;
  let actionFacing = 1, actionDistance = 0;
  let timer = 0, frame = 0, deadline = 0, remaining = 0, elapsed = 0, previous = null, lastPaint = -Infinity;
  let queue = [], cursor = 0, destination = 'home', pending = null, tourIndex = 0;
  let hovering = false, focused = false, bubbleKey = '', bubblePlacement = null;
  let pointer, missedPoint, pursuit, logoTimer = 0, resumeAfterPursuit = false;
  let cursorAllowed = false;
  const root = document.documentElement;
  const forcedColors = logo && window.matchMedia('(forced-colors: active)');
  const pageCursor = Boolean(design?.isEmptySpace);
  const now = () => window.performance.now();
  const listen = (target, name, callback) => {
    target?.addEventListener?.(name, callback);
    listeners.push(() => target?.removeEventListener?.(name, callback));
  };
  const pose = (index, duration, extra = {}) => ({ kind: 'pose', index, duration, view: 'standing', ...extra });
  function cancelClock() {
    window.clearTimeout(timer); window.cancelAnimationFrame(frame);
    timer = 0; frame = 0; previous = null;
  }
  function refresh() {
    if (destroyed || !running) return;
    const next = measure({ document, window, footer, actor });
    if (!next) return;
    bubbleKey = '';
    const changed = scene && (scene.width !== next.width || scene.height !== next.height);
    if (scene && !changed && (scene.left !== next.left || scene.top !== next.top)) leaveFooterChase();
    scene = next;
    if (!location || changed) {
      if (pageCursor) pointer = missedPoint = null;
      else if (!design?.active) clearPointer();
      clearPursuit(); resumeAfterPursuit = false;
      location = { ...scene.stops.home };
      currentSize = scene.stops.home.size;
      if (started) { destination = 'home'; play(reactions('home')); }
    }
    return Boolean(changed);
  }
  function setPosition(point) {
    location = { ...location, x: point.x, y: point.y };
    actor.style.setProperty('--character-x', point.x + 'px');
    actor.style.setProperty('--character-y', point.y + 'px');
  }
  function setCameraScale(requested = 1) {
    const margin = Math.min(location.x, scene.width - location.x, location.y, scene.height - location.y);
    actor.style.setProperty('--character-camera-scale', currentView === 'overhead' ? Math.min(requested, margin / 32) : requested);
  }
  function showBubble(text, kind = 'thought') {
    if (message.textContent !== text) message.textContent = text;
    actor.dataset.bubbleKind = kind;
    actor.dataset.bubbleVisible = 'false';
    if (!text || !running || currentView !== 'standing' || !scene || !location) return;
    const key = `${text}/${currentSize}/${location.x}/${location.y}/${scene.width}/${scene.height}`;
    if (key !== bubbleKey) {
      // Try narrower readable bubbles in tight spaces. Size reads happen only
      // when a standing message changes, never on walking frames.
      bubblePlacement = null;
      let bestScore = Infinity, bestWidth = 160;
      for (const preferredWidth of [160, 144, 128]) {
        const width = Math.min(preferredWidth, scene.width - 24);
        actor.style.setProperty('--character-bubble-width', width + 'px');
        const bounds = message.getBoundingClientRect?.();
        const height = bounds?.height || 18 + (Math.ceil(text.length * 6 / (width - 22)) + text.split('\n').length - 1) * 17;
        const placement = placeFooterBubble({ anchor: { ...location, size: currentSize }, width: scene.width, height: scene.height,
          bubbleWidth: bounds?.width || width, bubbleHeight: height, obstacles: scene.obstacles });
        if (!placement) continue;
        const score = Math.hypot(placement.left + width / 2 - location.x,
          placement.top + height / 2 - (location.y - currentSize * .87)) + Math.abs(144 - width);
        if (score < bestScore) { bestScore = score; bestWidth = width; bubblePlacement = placement; }
      }
      bubbleKey = key;
      if (bubblePlacement) {
        actor.style.setProperty('--character-bubble-width', bestWidth + 'px');
        actor.style.setProperty('--character-bubble-left', bubblePlacement.left - location.x + currentSize / 4 + 'px');
        actor.style.setProperty('--character-bubble-top', bubblePlacement.top - location.y + currentSize + 'px');
        actor.style.setProperty('--character-bubble-tail-offset', bubblePlacement.tail + 'px');
        actor.dataset.bubbleSide = bubblePlacement.side;
      }
    }
    actor.dataset.bubbleVisible = String(!!bubblePlacement);
  }
  function placeHeldLogo(point, size, side) {
    logo.style.setProperty('--logo-grip-x', point.x - location.x + size * (side ? .5 : .25) + 'px');
    logo.style.setProperty('--logo-grip-y', point.y - location.y + size * (side ? actionBaseline : 1) + 'px');
  }
  function paintAction(index, facing, carryLogo) {
    actionFacing = facing;
    action.style.setProperty('--action-column', index % 4);
    action.style.setProperty('--action-row', Math.floor(index / 4));
    action.style.setProperty('--action-facing', facing);
    actor.dataset.actionFrame = String(index);
    if (carryLogo) placeHeldLogo(footerGrabHand(location, facing, currentSize, actionHands[index]), currentSize, true);
  }
  const actionStride = () => Math.floor(actionDistance / (currentSize * .14)) % 4;
  function render(step) {
    currentView = step.view || 'standing';
    actor.dataset.characterView = currentView;
    actor.dataset.characterState = step.state || (currentView === 'overhead' ? 'travelling' : 'inspecting');
    actor.dataset.characterTarget = destination;
    actor.dataset.characterActive = 'true';
    if (logo) logo.hidden = !step.carryLogo;
    setCameraScale(step.scale ?? 1);
    if (step.size) currentSize = step.size;
    actor.style.setProperty('--character-size', currentSize + 'px');
    setPosition(location);
    if (currentView === 'action') {
      paintAction(step.index ?? actionStride(), step.facing || actionFacing, step.carryLogo);
    } else delete actor.dataset.actionFrame;
    if (currentView === 'standing') {
      sprite.style.setProperty('--character-column', step.index % 4);
      sprite.style.setProperty('--character-row', Math.floor(step.index / 4));
      sprite.style.setProperty('--character-facing', step.facing || 1);
    }
    const reflecting = currentView === 'standing' && (actor.dataset.characterState === 'thinking'
      || actor.dataset.characterState === 'idle' || actor.dataset.characterState === 'inspecting' && [4, 15].includes(step.index));
    const reflection = reflecting ? thoughtFor(destination, Math.max(0, (variants.get(destination) || 1) - 1) + (step.index === 15 ? 1 : 0)) : '';
    showBubble(step.message || reflection, step.bubbleKind || (step.message ? 'speech' : 'thought'));
    button.hidden = !running || currentView !== 'standing' || Boolean(pursuit);
  }
  function reactions(target, at = location) {
    const variant = variants.get(target) || 0;
    variants.set(target, variant + 1);
    const rect = scene?.rects[target], facing = rect && (rect.left + rect.right) / 2 < at.x ? -1 : 1;
    const gesture = (index, duration, extra = {}) => pose(index, duration, { state: 'inspecting', facing: index === 18 ? -facing : facing, ...extra });
    const above = rect && (rect.top + rect.bottom) / 2 < at.y - (at.size || currentSize) / 2;
    if (target === 'home') return [pose(4, 13000, { state: 'thinking' }), pose(15, 9000, { state: 'thinking' }), pose(18, 2800, { state: 'thinking' }), pose(4, 8000, { state: 'thinking' })];
    if (target === 'artwork') return variant % 3 === 0
      ? [gesture(4, 5000), gesture(12, 2800), gesture(13, 3500), gesture(14, 3500), gesture(13, 1800), gesture(15, 7000)]
      : variant % 3 === 1 ? [gesture(4, 4000), gesture(6, 2400), gesture(12, 2600), gesture(14, 3600), gesture(13, 3000), gesture(15, 7000)]
        : [gesture(5, 2000, { message: 'Oh!' }), gesture(6, 2500), gesture(12, 2500), gesture(13, 3500), gesture(14, 3000), gesture(4, 7500)];
    if (target === 'name' || target === 'surname') return variant % 2 === 0
      ? [gesture(18, 2500), gesture(4, 5000), gesture(14, 3500), gesture(above ? 12 : 17, 2800), gesture(13, 3500), gesture(18, 2000), gesture(15, 6500)]
      : [gesture(4, 6000), gesture(14, 3500), gesture(13, 3000), gesture(above ? 12 : 17, 2800), gesture(18, 2400), gesture(15, 7000)];
    if (target === 'contact' || target === 'inquiry') return variant % 2 === 0
      ? [gesture(4, 5000), above ? gesture(12, 3000) : gesture(16, 3000, { facing: facing === 1 ? -1 : 1 }), gesture(14, 3000), gesture(19, 2000), gesture(7, 2000, { facing: 1 }), gesture(4, 6500)]
      : [gesture(15, 6500), gesture(14, 3200), gesture(12, 2800), gesture(6, 2600), gesture(19, 1800), gesture(4, 7000)];
    if (target === 'credits') return [gesture(4, 7000), gesture(18, 3000), gesture(14, 3000), gesture(19, 2400), gesture(15, 8000)];
    return variant % 2 === 0
      ? [gesture(4, 4500), gesture(above ? 12 : 17, 3000), gesture(18, 2500), gesture(14, 3000), gesture(13, 3200), gesture(5, 1400), gesture(15, 6500)]
      : [gesture(4, 5500), gesture(above ? 12 : 17, 2800), gesture(14, 3500), gesture(13, 3200), gesture(18, 2400), gesture(4, 7500)];
  }
  function play(steps) {
    cancelClock();
    queue = steps; cursor = 0; elapsed = 0; greetingHold = false;
    if (running) advance();
    else { render(queue[0]); remaining = queue[0].duration; }
  }
  function journeySteps(route, speed, minimumDuration, extra = {}) {
    return route.slice(1).map((to, index) => ({
      kind: 'move', view: 'overhead', from: route[index], to,
      duration: Math.max(minimumDuration, Math.hypot(to.x - route[index].x, to.y - route[index].y) / speed),
      ...extra
    }));
  }
  function visit(target) {
    if (!scene || !location) return;
    const stop = scene.stops[target];
    if (!stop) { play(reactions('home')); return; }
    destination = target;
    if (!overheadReady || Math.hypot(stop.x - location.x, stop.y - location.y) < 8) {
      play(reactions(target)); return;
    }
    const args = { from: location, to: stop, width: scene.width, height: scene.height, radius: 22 };
    const path = planFooterRoute({ ...args, obstacles: scene.obstacles });
    const route = path.length ? path : planFooterRoute({ ...args, obstacles: scene.solid });
    if (!route.length) { play(reactions(target)); return; }
    const departure = currentView === 'standing' ? [
      pose(4, 220, { state: 'departing', scale: .8 }),
      pose(4, 220, { state: 'departing', scale: .5 })
    ] : [];
    const journey = journeySteps(route, .055, 700);
    play([...departure, ...journey,
      pose(4, 220, { view: 'overhead', state: 'arriving', scale: .8 }),
      pose(4, 220, { state: 'arriving', size: stop.size, scale: .65 }),
      ...reactions(target, stop)
    ]);
  }
  const keepGreeting = () => hovering || document.activeElement === button;
  function holdGreeting() {
    greetingHold = true;
    render(pose(7, 0, { state: 'idle', ...introduction }));
  }
  function releaseGreeting() {
    if (!running || !greetingHold || keepGreeting()) return;
    greetingHold = false;
    finish();
  }
  function finish() {
    if (keepGreeting()) { holdGreeting(); return; }
    if (pending) { const target = pending; pending = null; visit(target); return; }
    const destinations = tour.filter(target => scene.stops[target]);
    const target = destinations[tourIndex++ % destinations.length];
    visit(target);
  }
  function schedule(duration) {
    remaining = duration; deadline = now() + duration;
    timer = window.setTimeout(() => { timer = 0; if (running && !destroyed) { cursor++; elapsed = 0; advance(); } }, duration);
  }
  function tick(time) {
    frame = 0;
    if (!running || destroyed) return;
    const step = queue[cursor];
    if (previous !== null) elapsed += Math.min(time - previous, 100);
    previous = time;
    if (time - lastPaint >= 1000 / 30 || elapsed >= step.duration) {
      lastPaint = time;
      const fraction = Math.min(1, elapsed / step.duration);
      const progress = fraction * fraction * (3 - 2 * fraction);
      const point = { x: step.from.x + (step.to.x - step.from.x) * progress, y: step.from.y + (step.to.y - step.from.y) * progress };
      if (currentView === 'action') actionDistance += distance(location, point);
      setPosition(point);
      if (currentView === 'overhead') {
        setCameraScale();
        actor.style.setProperty('--character-heading', Math.atan2(step.to.x - step.from.x, step.from.y - step.to.y) * 180 / Math.PI + 'deg');
        const index = Math.floor(elapsed / (step.stride || 220)) % 4;
        overhead.style.setProperty('--overhead-column', index % 2);
        overhead.style.setProperty('--overhead-row', Math.floor(index / 2));
      }
      if (currentView === 'action') {
        const dx = step.to.x - step.from.x;
        paintAction(actionStride(), Math.abs(dx) > 5 ? Math.sign(dx) : actionFacing, step.carryLogo);
      }
    }
    if (elapsed >= step.duration) { cursor++; elapsed = 0; previous = null; advance(); }
    else frame = window.requestAnimationFrame(tick);
  }
  function advance() {
    const step = queue[cursor];
    if (!step) {
      if (pursuit?.phase === 'chase') {
        if (!pointer) missLogo();
        else if (distance(pointer, pursuit.aim) > 35) {
          pursuit.replanAt = 0;
          if (!chaseLogo()) missLogo();
        } else if (pursuit.plan.contact) reachForLogo();
        else missLogo();
      } else if (pursuit?.phase === 'reach') grabLogo();
      else finish();
      return;
    }
    if (step.afterGreeting && keepGreeting()) { holdGreeting(); return; }
    if (step.kind === 'move') {
      render(step);
      previous = null; lastPaint = -Infinity;
      frame = window.requestAnimationFrame(tick);
    } else {
      render(step); schedule(step.duration);
      if (!pursuit) chaseLogo();
    }
  }
  function runWithLogo(facing) {
    if (pursuit.plan.side) {
      const size = pursuit.plan.size;
      const shape = { from: location, width: scene.width, height: scene.height, obstacles: scene.obstacles,
        size, baseline: actionBaseline };
      const tuck = pose(7, 125, { view: 'action', facing, state: 'logo-escaping', carryLogo: true });
      const rest = pose(18, 320, { state: 'thinking', size });
      for (const [dx, dy] of [[-facing * 124, 0], [facing * 124, 0], [-facing * 90, 26], [facing * 90, -26], [-facing * 68, 0], [facing * 68, 0]]) {
        const route = planFooterSideRoute({ ...shape, to: { x: location.x + dx, y: location.y + dy } });
        if (!route.length) continue;
        pursuit = null;
        actionDistance = 0;
        play([tuck, ...journeySteps(route, .24, 300, { view: 'action', state: 'logo-escaping', carryLogo: true }), rest]);
        return;
      }
      pursuit = null;
      play([tuck, rest]);
      return;
    }
    if (overheadReady) {
      // Choose a nearby standing spot and run around artwork and native controls.
      for (const [dx, dy] of [[-facing * 124, 0], [facing * 124, 0], [-facing * 100, -64], [facing * 100, 64]]) {
        const stop = findFooterStop({ target: { x: location.x + dx, y: location.y + dy - 48 },
          width: scene.width, height: scene.height, obstacles: scene.obstacles, preferredHeight: 96 });
        if (!stop || Math.hypot(stop.x - location.x, stop.y - location.y) < 60) continue;
        const args = { from: location, to: stop, width: scene.width, height: scene.height, radius: 22 };
        const route = planFooterRoute({ ...args, obstacles: scene.solid });
        if (!route.length) continue;
        pursuit = null;
        const run = journeySteps(route, .24, 460, { state: 'logo-escaping', stride: 95, carryLogo: true });
        play([...run, pose(18, 460, { state: 'thinking', size: stop.size })]);
        return;
      }
    }
    resumeTour();
  }
  function clearPointer() {
    delete footer.dataset.cursorMode;
    if (pageCursor) delete root.dataset.pageLogo;
    pointer = missedPoint = null;
  }
  function clearPursuit() {
    window.clearTimeout(logoTimer);
    logoTimer = 0;
    pursuit = null;
    if (!logo) return;
    logo.hidden = true;
    logo.style.removeProperty('--logo-grip-x');
    logo.style.removeProperty('--logo-grip-y');
  }
  function resumeTour() {
    const saved = pursuit.saved;
    cancelClock();
    clearPursuit();
    if (saved.queue[saved.cursor]?.kind === 'pose' && distance(saved.at, location) < 4) {
      queue = saved.queue; cursor = saved.cursor;
      render(queue[cursor]); schedule(saved.hold);
    } else visit(destination);
  }
  function stopChase() {
    pointer = missedPoint = null;
    if (pursuit && pursuit.phase !== 'caught' && running) resumeTour();
  }
  function cancelCursor() {
    design?.exit();
    clearPointer();
    stopChase();
  }
  function leaveFooterChase() {
    if (pageCursor) stopChase();
    else if (!design?.active) cancelCursor();
  }
  function chaseLogo() {
    if (!running || !pointer || footer.dataset.cursorMode !== 'logo' || focused || document.activeElement === button
        || actor.dataset.characterState === 'greeting' || queue[cursor]?.carryLogo) return false;
    if (pursuit && (pursuit.phase !== 'chase' || now() < pursuit.replanAt || distance(pointer, pursuit.aim) <= 35)) return false;
    if (missedPoint && distance(pointer, missedPoint) < 24) return false;
    const geometry = { from: location, target: pointer, size: pursuit?.plan.size ?? currentSize, width: scene.width,
      height: scene.height, obstacles: scene.obstacles };
    const useAction = pursuit ? pursuit.plan.side : actionReady;
    const plan = useAction
      ? planFooterSideGrab({ ...geometry, baseline: actionBaseline, hand: actionHands[6], fixedSize: Boolean(pursuit) })
      : planFooterGrab({ ...geometry, solid: scene.solid, canRun: overheadReady });
    if (!plan) { missedPoint = pointer; return false; }
    if (!pursuit) actionDistance = 0;
    pursuit ??= { saved: { queue, cursor, at: location, hold: timer ? Math.max(0, deadline - now()) : remaining } };
    Object.assign(pursuit, { phase: 'chase', aim: pointer, plan, replanAt: now() + 140 });
    if (plan.side && distance(location, plan.start) > .5) {
      play(journeySteps(plan.route, .27, 180, { view: 'action', size: plan.size, facing: plan.facing, state: 'logo-chasing' }));
    } else if (overheadReady && distance(location, plan.start) > 12) {
      play(journeySteps(plan.route, .29, 190, { state: 'logo-chasing', stride: 95 }));
    } else if (plan.contact) reachForLogo();
    else missLogo();
    return true;
  }
  function reachForLogo() {
    const { contact, facing, size } = pursuit.plan;
    pursuit.phase = 'reach';
    if (pursuit.plan.side) {
      const reaching = { view: 'action', size, facing, state: 'logo-reaching' };
      play([pose(4, 90, reaching), pose(5, 135, reaching)]);
      return;
    }
    // The reaching pose moves into contact while the logo remains on the pointer.
    play([{ kind: 'move', view: 'standing', index: 13, from: location, to: contact,
      duration: 190, size, facing, state: 'logo-reaching' }]);
  }
  function missLogo() {
    pursuit.phase = 'missed';
    missedPoint = pointer || pursuit.aim;
    const { facing, size } = pursuit.plan;
    render(pose(pursuit.plan.side ? 4 : 5, 0, { state: 'logo-missed', facing, size,
      view: pursuit.plan.side ? 'action' : 'standing' }));
    logoTimer = window.setTimeout(resumeTour, 280);
  }
  function grabLogo() {
    const { facing, size, side } = pursuit.plan;
    if (!pointer || distance(pointer, footerGrabHand(location, facing, size, side ? actionHands[6] : undefined)) > 10) { missLogo(); return; }
    // The held copy appears at the same screen point as the cursor on contact.
    const caughtAt = pointer;
    clearPointer();
    pursuit.phase = 'caught';
    render(pose(side ? 6 : 13, 0, { state: 'logo-caught', facing, carryLogo: true, view: side ? 'action' : 'standing' }));
    placeHeldLogo(caughtAt, size, side);
    logoTimer = window.setTimeout(() => { logoTimer = 0; runWithLogo(facing); }, side ? 170 : 220);
  }
  const overControl = target => target.closest?.('a, button, input, select, textarea, [contenteditable]');
  function rememberPointer(event) {
    pointer = overControl(event.target) || event.buttons ? null : {
      x: event.clientX + (window.scrollX || 0) - scene.left,
      y: event.clientY + (window.scrollY || 0) - scene.top
    };
  }
  function trackLogo(event) {
    if (!running || footer.dataset.cursorMode !== 'logo' || event.pointerType !== 'mouse') return;
    rememberPointer(event);
    chaseLogo();
  }
  function cycleCursor(event) {
    if (forcedColors.matches || event.pointerType !== 'mouse' || event.defaultPrevented) return;
    if (pageCursor) {
      if (!cursorAllowed || root.dataset.loaderDone !== 'true' || root.dataset.pageStyles !== 'ready' || !design.isEmptySpace(event)) return;
    } else if (!running || overControl(event.target)) return;
    if (!footer.dataset.cursorMode) {
      footer.dataset.cursorMode = 'pointer';
      design?.enter(clearPointer, event);
    }
    else if (footer.dataset.cursorMode === 'pointer') {
      design?.exit();
      footer.dataset.cursorMode = 'logo';
      if (pageCursor) root.dataset.pageLogo = '';
      if (!pageCursor || footer.contains(event.target)) trackLogo(event);
    } else cancelCursor();
  }
  function update() {
    if (destroyed) return;
    const active = wanted && ready;
    if (active === running) return;
    running = active;
    if (running) {
      const reset = refresh();
      if (!scene) { running = false; return; }
      if (overhead.dataset.src && !overhead.getAttribute('src')) overhead.setAttribute('src', overhead.dataset.src);
      if (actionSheet?.dataset.src && !actionSheet.getAttribute('src')) actionSheet.setAttribute('src', actionSheet.dataset.src);
      if (reset && started) return;
      if (!started) {
        started = true; currentSize = scene.stops.home.size;
        play([pose(4, 12000, { state: 'thinking', size: currentSize })]);
      } else if (resumeAfterPursuit) {
        resumeAfterPursuit = false;
        visit(destination);
      } else if (greetingHold) {
        if (keepGreeting()) holdGreeting();
        else releaseGreeting();
      }
      else if (queue[cursor]?.kind === 'move') advance();
      else { render(queue[cursor]); schedule(remaining); }
    } else {
      if (timer) remaining = Math.max(0, deadline - now());
      cancelClock();
      resumeAfterPursuit = Boolean(pursuit);
      if (pageCursor) pointer = missedPoint = null;
      else if (!design?.active) clearPointer();
      clearPursuit();
      button.hidden = true;
      hovering = focused = false;
      actor.dataset.bubbleVisible = 'false';
    }
  }
  function greet(event) {
    if (!running || destroyed || currentView !== 'standing' || event?.pointerType === 'touch' && event.type === 'pointerenter') return;
    if (event?.type === 'pointerenter' && footer.dataset.cursorMode) return;
    cancelCursor();
    if (event?.type === 'pointerenter') hovering = true;
    if (event?.type === 'focus') focused = true;
    if (greetingHold || actor.dataset.characterState === 'greeting') return;
    const wave = [8, 9, 10, 11];
    const speech = { state: 'greeting', ...introduction };
    play([pose(7, 300, speech),
      ...Array.from({ length: 12 }, (_, index) => pose(wave[index % 4], 220, speech)),
      pose(7, 2000, speech), pose(4, 5000, { state: 'thinking', afterGreeting: true })]);
  }
  function requestVisit(target, event) {
    if (!running || destroyed || event?.pointerType === 'touch') return;
    // Keep the current journey and full reaction; coalesce interest in other landmarks.
    pending = target;
  }
  listen(button, 'pointerenter', greet); listen(button, 'focus', greet); listen(button, 'click', greet);
  listen(button, 'pointerleave', () => { hovering = false; releaseGreeting(); });
  listen(button, 'blur', () => { focused = false; releaseGreeting(); });
  if (logo) {
    listen(pageCursor ? document : footer, 'click', cycleCursor);
    listen(footer, 'pointermove', trackLogo);
    listen(footer, 'pointerleave', leaveFooterChase);
    const cancelUnlessDesign = () => { if (!design?.active) cancelCursor(); };
    if (pageCursor) listen(root, 'pointerleave', cancelUnlessDesign);
    listen(footer, 'pointercancel', cancelUnlessDesign);
    listen(window, 'scroll', leaveFooterChase);
    listen(window, 'blur', cancelUnlessDesign);
    if (pageCursor) listen(document, 'keydown', event => { if (event.key === 'Escape' && footer.dataset.cursorMode === 'logo') cancelCursor(); });
    listen(forcedColors, 'change', cancelCursor);
  }
  for (const [selector, target] of [['.footer-box-stage', 'artwork'], ['.footer-first-name', 'name'], ['.footer-last-name', 'surname'], ['.footer-contact', 'contact'], ['.footer-inquiry', 'inquiry'], ['.footer-nav', 'navigation'], ['.footer-profiles', 'links'], ['.footer-colophon', 'credits']]) {
    const element = footer.querySelector(selector);
    listen(element, 'pointerenter', event => requestVisit(target, event));
    listen(element, 'focusin', event => requestVisit(target, event));
  }
  listen(sheet, 'load', () => { ready = sheet.naturalWidth > 0; update(); });
  listen(sheet, 'error', () => { ready = false; update(); });
  listen(overhead, 'load', () => { overheadReady = overhead.naturalWidth > 0; });
  listen(actionSheet, 'load', () => { actionReady = actionSheet.naturalWidth > 0; });
  listen(overhead, 'error', () => {
    overheadReady = false;
    if (running && currentView === 'overhead') {
      if (pageCursor) pointer = missedPoint = null;
      else if (!design?.active) clearPointer();
      clearPursuit();
      location = { ...scene.stops.home }; currentSize = scene.stops.home.size;
      destination = 'home'; play(reactions('home'));
    }
  });
  const observer = window.ResizeObserver ? new window.ResizeObserver(refresh) : null;
  observer?.observe(footer.querySelector('.footer-inner'));
  for (const node of footer.querySelectorAll('.footer-motion-toggle, .footer-box-stage, .footer-first-name, .footer-last-name, .footer-contact, .footer-nav, .footer-profiles, .footer-colophon, .footer-inquiry')) observer?.observe(node);
  if (!observer) listen(window, 'resize', refresh);
  listen(document.fonts, 'loadingdone', refresh);
  return {
    setCursorAllowed(value) { cursorAllowed = value; if (!value && pageCursor) cancelCursor(); },
    setRunning(value) { wanted = Boolean(value); update(); },
    destroy() {
      destroyed = true; running = false; cancelClock(); cancelCursor(); clearPursuit();
      observer?.disconnect(); listeners.forEach(remove => remove());
      properties.forEach(name => actor.style.removeProperty(name));
      spriteProperties.forEach(name => sprite.style.removeProperty(name));
      for (const name of ['--action-column', '--action-row', '--action-facing']) action?.style.removeProperty(name);
      overhead.style.removeProperty('--overhead-column'); overhead.style.removeProperty('--overhead-row');
      for (const name of ['characterActive', 'characterView', 'characterTarget', 'bubbleKind', 'bubbleVisible', 'bubbleSide', 'actionFrame']) delete actor.dataset[name];
      actor.dataset.characterState = 'thinking'; message.textContent = ''; button.hidden = true;
    }
  };
}
