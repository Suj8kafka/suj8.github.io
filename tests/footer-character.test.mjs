import test from 'node:test';
import assert from 'node:assert/strict';
import { createFooterCharacter, measureFooterScene } from '../assets/js/footer-character.js';

test('scene geometry protects display glyphs beyond their compact line boxes', () => {
  const name = { matches: () => true, getBoundingClientRect: () => ({ left: 10, right: 500, top: 20, bottom: 120, width: 490, height: 100 }) };
  const artwork = { matches: () => false, getBoundingClientRect: () => ({ left: 800, right: 1000, top: 0, bottom: 178, width: 200, height: 178 }) };
  const inner = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 1000, height: 600 }) };
  const footer = {
    querySelector: selector => ({ '.footer-inner': inner, '.footer-first-name': name, '.footer-box-stage': artwork })[selector],
    querySelectorAll: selector => selector.startsWith('a,') ? [artwork] : [name]
  };
  const document = { documentElement: {}, createRange: () => ({ selectNodeContents() {}, getBoundingClientRect: () => ({ left: 10, right: 300, top: -5, bottom: 150, width: 290 }) }) };
  const window = { getComputedStyle: () => ({ fontSize: '16px', getPropertyValue: () => '178' }) };
  const scene = measureFooterScene({ document, window, footer });
  assert.deepEqual(scene.rects.name, { left: 10, right: 300, top: -5, bottom: 150 });
  assert.ok(scene.obstacles.includes(scene.rects.name) || scene.obstacles.some(rect => rect.top === -5 && rect.bottom === 150));
});

function fixture({ loaded = true, overheadLoaded = true, actionLoaded = false, design } = {}) {
  const target = extra => {
    const listeners = new Map();
    return { listeners, ...extra,
      addEventListener(name, callback) { listeners.set(name, callback); },
      removeEventListener(name) { listeners.delete(name); },
      emit(name, extra = {}) { listeners.get(name)?.({ type: name, ...extra }); }
    };
  };
  const styled = extra => {
    const styles = new Map(), attributes = new Map();
    return target({ ...extra, styles, attributes,
      style: { setProperty(name, value) { styles.set(name, String(value)); }, removeProperty(name) { styles.delete(name); } },
      getAttribute: name => attributes.get(name),
      setAttribute(name, value) { attributes.set(name, value); }
    });
  };
  const sheet = target({ complete: loaded, naturalWidth: loaded ? 1024 : 0 });
  const overhead = styled({ complete: overheadLoaded, naturalWidth: overheadLoaded ? 512 : 0, dataset: { src: 'overhead.webp' } });
  const actionSheet = styled({ complete: actionLoaded, naturalWidth: actionLoaded ? 1024 : 0, dataset: { src: 'action.webp' } });
  const action = styled({ querySelector: () => actionSheet });
  const sprite = styled();
  const button = target({ hidden: true }), message = { textContent: '' };
  const logo = styled({ hidden: true });
  const actor = styled({ dataset: { characterState: 'thinking' }, querySelector: selector => ({
    '.footer-character-sprite': sprite, '.footer-character-sheet': sheet,
    '.footer-character-overhead-sheet': overhead, '.footer-character-control': button, '.footer-character-message': message,
    '.footer-caught-logo': logo, '.footer-character-action': actionLoaded ? action : undefined
  })[selector] });
  const inner = {}, box = target(), name = target(), surname = target(), contact = target(), links = target(), inquiry = target(), navigation = target(), credits = target();
  const footer = target({ dataset: {}, contains: node => Boolean(node.inFooter), querySelector: selector => ({
    '[data-footer-character]': actor, '.footer-inner': inner, '.footer-box-stage': box,
    '.footer-first-name': name, '.footer-last-name': surname, '.footer-contact': contact, '.footer-profiles': links, '.footer-inquiry': inquiry, '.footer-nav': navigation, '.footer-colophon': credits
  })[selector], querySelectorAll: () => [box, name, surname, contact, links, inquiry, navigation, credits] });
  const fonts = target();
  const document = target({ querySelector: () => footer, fonts, activeElement: null,
    documentElement: target({ dataset: { loaderDone: 'true', pageStyles: 'ready' } }) });
  const events = new Map();
  let time = 0, nextId = 0, reads = 0, resize, disconnected = false;
  let scene = {
    width: 1000, height: 600, left: 0, top: 900,
    stops: { home: { x: 650, y: 240, size: 240 }, artwork: { x: 650, y: 240, size: 240 },
      name: { x: 450, y: 240, size: 136 }, surname: { x: 650, y: 480, size: 112 }, contact: { x: 820, y: 300, size: 112 }, inquiry: { x: 300, y: 270, size: 96 }, navigation: { x: 220, y: 540, size: 80 }, credits: { x: 450, y: 560, size: 72 }, links: { x: 850, y: 500, size: 136 } },
    rects: { name: { left: 80, right: 380 }, artwork: { left: 780, right: 1000 }, contact: { left: 850, right: 1000 }, inquiry: { left: 100, right: 350, top: 320, bottom: 450 }, links: { left: 800, right: 1000 } },
    obstacles: [{ left: 780, right: 1000, top: 0, bottom: 178 }], solid: [{ left: 780, right: 1000, top: 0, bottom: 178 }]
  };
  const window = target({
    scrollY: 900,
    matchMedia: () => target({ matches: false }),
    performance: { now: () => time },
    setTimeout(callback, duration) { const id = ++nextId; events.set(id, { at: time + duration, callback, kind: 'timer' }); return id; },
    clearTimeout(id) { events.delete(id); },
    requestAnimationFrame(callback) { const id = ++nextId; events.set(id, { at: time + 16, callback: () => callback(time), kind: 'frame' }); return id; },
    cancelAnimationFrame(id) { events.delete(id); },
    ResizeObserver: class {
      constructor(callback) { resize = callback; }
      observe(node) { assert.ok(node); }
      disconnect() { disconnected = true; }
    }
  });
  function advance(duration) {
    const end = time + duration;
    while (events.size) {
      const [id, event] = [...events].sort((a, b) => a[1].at - b[1].at)[0];
      if (event.at > end) break;
      time = event.at; events.delete(id); event.callback();
    }
    time = end;
  }
  const controller = createFooterCharacter({ document, window, design, measure() { reads++; return scene; } });
  function until(predicate, duration = 120000) {
    const end = time + duration;
    while (!predicate() && time < end) advance(50);
    assert.ok(predicate(), 'Timed out waiting for character state');
  }
  return { controller, actor, sprite, sheet, overhead, button, message, document, footer, logo, fonts, box, name, surname, contact, links, inquiry, navigation, credits, window, events, advance, until,
    reads: () => reads, resize: () => resize(), disconnected: () => disconnected, setScene: value => { scene = value; }, scene };
}

test('page design survives leaving and scrolling the footer, then yields to the logo chase', () => {
  let close;
  const design = {
    get active() { return Boolean(close); },
    enter(onExit) { close = onExit; },
    exit() { close?.(); close = null; }
  };
  const f = fixture({ design });
  const point = { pointerType: 'mouse', clientX: 505, clientY: 60, target: { closest: () => null } };
  f.controller.setRunning(true);
  f.footer.emit('click', point);
  f.footer.emit('pointerleave');
  f.window.emit('scroll');
  f.controller.setRunning(false);
  assert.equal(design.active, true);
  assert.equal(f.footer.dataset.cursorMode, 'pointer');
  f.controller.setRunning(true);
  f.footer.emit('click', point);
  assert.equal(design.active, false);
  assert.equal(f.footer.dataset.cursorMode, 'logo');
  f.footer.emit('pointerleave');
  assert.equal(f.footer.dataset.cursorMode, undefined);
  f.footer.emit('click', point);
  f.controller.destroy();
  assert.equal(design.active, false);
});

test('the page-wide logo can only be chased and caught in the footer', () => {
  let close;
  const design = {
    get active() { return Boolean(close); },
    isEmptySpace: () => true,
    enter(onExit) { close = onExit; },
    exit() { close?.(); close = null; }
  };
  const f = fixture({ design, actionLoaded: true });
  const root = f.document.documentElement;
  const outside = { pointerType: 'mouse', clientX: 510, clientY: 100, target: { closest: () => null } };
  const inside = { ...outside, target: { ...outside.target, inFooter: true } };
  f.controller.setCursorAllowed(true);
  f.document.emit('click', outside);
  assert.equal(design.active, true);
  f.document.emit('click', outside);
  assert.equal(root.dataset.pageLogo, '');
  f.controller.setRunning(true);
  f.document.emit('pointermove', outside);
  f.advance(600);
  assert.equal(f.actor.dataset.characterState, 'thinking');
  f.footer.emit('pointermove', inside);
  f.until(() => f.actor.dataset.characterState === 'logo-reaching', 1200);
  f.footer.emit('pointerleave');
  f.advance(600);
  assert.equal(f.logo.hidden, true);
  assert.equal(root.dataset.pageLogo, '');
  f.footer.emit('pointermove', inside);
  f.until(() => f.actor.dataset.characterState === 'logo-caught', 2500);
  assert.equal(root.dataset.pageLogo, undefined);
  assert.equal(f.logo.hidden, false);
  f.controller.destroy();
});

test('the character runs toward the two-click Figma logo and only takes it at hand contact', () => {
  const f = fixture(); f.controller.setRunning(true);
  const point = { pointerType: 'mouse', clientX: 505, clientY: 60, target: { closest: () => null } };
  f.footer.emit('pointermove', point);
  assert.equal(f.footer.dataset.cursorMode, undefined);
  f.footer.emit('click', point);
  assert.equal(f.footer.dataset.cursorMode, 'pointer');
  f.advance(450); assert.equal(f.actor.dataset.characterState, 'thinking');
  f.footer.emit('click', point);
  assert.equal(f.footer.dataset.cursorMode, 'logo');
  assert.equal(f.actor.dataset.characterState, 'logo-chasing');
  f.advance(160);
  assert.ok(parseFloat(f.actor.styles.get('--character-x')) < 620, 'Runs toward the logo before reaching');
  f.until(() => f.actor.dataset.characterState === 'logo-reaching', 500);
  assert.equal(f.logo.hidden, true, 'The logo stays on the pointer before contact');
  f.until(() => !f.logo.hidden, 500);
  assert.equal(f.actor.dataset.characterState, 'logo-caught');
  assert.equal(f.footer.dataset.cursorMode, undefined);
  const handX = parseFloat(f.actor.styles.get('--character-x')) - 60 + parseFloat(f.logo.styles.get('--logo-grip-x'));
  assert.equal(handX, point.clientX, 'The caught copy appears exactly at the pointer');
  const reads = f.reads();
  f.until(() => f.actor.dataset.characterState === 'logo-escaping', 500);
  assert.equal(f.logo.hidden, false);
  const x = f.actor.styles.get('--character-x');
  f.advance(250);
  assert.notEqual(f.actor.styles.get('--character-x'), x, 'The character leaves with the logo');
  f.until(() => f.logo.hidden, 4000);
  assert.equal(f.reads(), reads);
  f.until(() => f.actor.dataset.characterTarget === 'name', 14000);
  f.controller.destroy();
  assert.equal(f.footer.listeners.size, 0); assert.equal(f.events.size, 0);
});

test('the side-view chase plants the feet for the open hand and grip, then runs with the held logo', () => {
  const f = fixture({ actionLoaded: true }); f.controller.setRunning(true);
  const point = { pointerType: 'mouse', clientX: 510, clientY: 100, target: { closest: () => null } };
  f.footer.emit('click', point); f.footer.emit('click', point);
  assert.equal(f.actor.dataset.characterView, 'action');
  const size = f.actor.styles.get('--character-size');
  const runFrames = new Set();
  for (let time = 0; time < 650 && f.actor.dataset.characterState === 'logo-chasing'; time += 20) {
    runFrames.add(f.actor.dataset.actionFrame); f.advance(20);
  }
  assert.ok(runFrames.size > 2);
  assert.equal(f.actor.dataset.actionFrame, '4');
  const feet = () => [f.actor.styles.get('--character-x'), f.actor.styles.get('--character-y')];
  const planted = feet();
  f.until(() => f.actor.dataset.actionFrame === '5', 200);
  assert.deepEqual(feet(), planted); assert.equal(f.logo.hidden, true);
  f.until(() => f.actor.dataset.actionFrame === '6', 250);
  assert.deepEqual(feet(), planted); assert.equal(f.logo.hidden, false);
  assert.equal(f.footer.dataset.cursorMode, undefined);
  f.until(() => f.actor.dataset.actionFrame === '7', 300);
  assert.equal(f.actor.dataset.characterState, 'logo-escaping');
  assert.equal(f.actor.dataset.characterView, 'action');
  assert.equal(f.actor.styles.get('--character-size'), size);
  const grip = f.logo.styles.get('--logo-grip-x');
  f.advance(300);
  assert.equal(f.logo.hidden, false);
  assert.notDeepEqual(feet(), planted);
  assert.notEqual(f.logo.styles.get('--logo-grip-x'), grip, 'The held copy follows the moving hand');
  f.controller.destroy();
});

test('a quick move dodges the snatch and the Figma cursor skips controls, touch and pause', () => {
  const f = fixture(); f.controller.setRunning(true);
  const point = { pointerType: 'mouse', clientX: 715, clientY: 60, target: { closest: () => null } };
  f.footer.emit('click', { ...point, pointerType: 'touch' }); assert.equal(f.footer.dataset.cursorMode, undefined);
  f.footer.emit('click', { ...point, target: { closest: () => ({}) } }); assert.equal(f.footer.dataset.cursorMode, undefined);
  f.footer.emit('click', point);
  f.footer.emit('click', point);
  f.until(() => f.actor.dataset.characterState === 'logo-reaching', 550);
  f.footer.emit('pointermove', { ...point, clientX: 520 });
  f.until(() => f.actor.dataset.characterState === 'logo-missed', 500);
  assert.equal(f.logo.hidden, true);
  f.until(() => !f.actor.dataset.characterState.startsWith('logo-'), 550);
  assert.equal(f.footer.dataset.cursorMode, 'logo');
  f.footer.emit('pointermove', point);
  f.until(() => f.actor.dataset.characterState === 'logo-chasing' || f.actor.dataset.characterState === 'logo-reaching', 500);
  f.controller.setRunning(false);
  assert.equal(f.footer.dataset.cursorMode, undefined); assert.equal(f.events.size, 0);
  f.controller.setRunning(true);
  assert.ok(!f.actor.dataset.characterState.startsWith('logo-'));
  f.controller.destroy();
});

test('a third click restores the pointer and cancels a run before an old reach can catch', () => {
  const f = fixture(); f.controller.setRunning(true);
  const point = { pointerType: 'mouse', clientX: 505, clientY: 60, target: { closest: () => null } };
  f.footer.emit('click', point);
  f.footer.emit('click', point);
  f.advance(120);
  assert.equal(f.actor.dataset.characterState, 'logo-chasing');
  f.footer.emit('click', point);
  assert.equal(f.footer.dataset.cursorMode, undefined);
  assert.ok(!f.actor.dataset.characterState.startsWith('logo-'));
  f.advance(1500);
  assert.equal(f.logo.hidden, true);
  f.footer.emit('click', point);
  assert.equal(f.footer.dataset.cursorMode, 'pointer');
  f.controller.destroy();
});

test('moving the logo during the run changes the approach and the place where he catches it', () => {
  const f = fixture(); f.controller.setRunning(true);
  const point = { pointerType: 'mouse', clientX: 505, clientY: 60, target: { closest: () => null } };
  f.footer.emit('click', point);
  f.footer.emit('click', point);
  f.advance(150);
  assert.equal(f.actor.dataset.characterState, 'logo-chasing');
  const newPoint = { ...point, clientX: 450, clientY: 100 };
  f.footer.emit('pointermove', newPoint);
  f.until(() => f.actor.dataset.characterState === 'logo-caught', 1600);
  const size = parseFloat(f.actor.styles.get('--character-size'));
  const x = parseFloat(f.actor.styles.get('--character-x')) - size / 4 + parseFloat(f.logo.styles.get('--logo-grip-x'));
  const y = parseFloat(f.actor.styles.get('--character-y')) - size + parseFloat(f.logo.styles.get('--logo-grip-y'));
  assert.equal(x, newPoint.clientX);
  assert.equal(y, newPoint.clientY);
  f.controller.destroy();
});

test('the character waits for its image and starts with a static thought before touring', () => {
  const f = fixture({ loaded: false, overheadLoaded: false });
  f.controller.setRunning(true);
  assert.equal(f.events.size, 0);
  assert.equal(f.overhead.getAttribute('src'), undefined);
  f.sheet.naturalWidth = 1024; f.sheet.emit('load');
  assert.equal(f.actor.dataset.characterState, 'thinking');
  assert.equal(f.overhead.getAttribute('src'), 'overhead.webp');
  assert.equal(f.button.hidden, false);
  assert.equal([...f.events.values()][0].kind, 'timer');
  f.controller.destroy();
});

test('journeys switch to top view, move in both axes, and stand up at different footer stops', () => {
  const f = fixture(); f.controller.setRunning(true); f.advance(12500);
  assert.equal(f.actor.dataset.characterView, 'overhead');
  assert.equal(f.actor.dataset.characterTarget, 'name');
  assert.equal(f.button.hidden, true);
  const x = f.actor.styles.get('--character-x');
  f.advance(400); assert.notEqual(f.actor.styles.get('--character-x'), x);
  f.until(() => f.actor.dataset.characterView === 'standing' && f.actor.dataset.characterState === 'inspecting');
  assert.equal(f.actor.dataset.characterView, 'standing');
  assert.equal(f.actor.styles.get('--character-x'), '450px');
  f.contact.emit('pointerenter');
  f.until(() => f.actor.dataset.characterTarget === 'contact' && f.actor.dataset.characterView === 'overhead');
  f.advance(500);
  assert.equal(f.actor.dataset.characterView, 'overhead');
  assert.notEqual(f.actor.styles.get('--character-y'), '240px');
  f.until(() => f.actor.dataset.characterTarget === 'contact' && f.actor.dataset.characterView === 'standing');
  assert.equal(f.actor.dataset.characterTarget, 'contact');
  assert.equal(f.actor.dataset.characterView, 'standing');
  assert.equal(f.actor.styles.get('--character-x'), '820px');
  f.controller.destroy();
});

test('inspection acts last longer and show several hand gestures before leaving', () => {
  const f = fixture(); f.controller.setRunning(true); f.box.emit('pointerenter');
  f.until(() => f.actor.dataset.characterTarget === 'artwork' && f.actor.dataset.characterState === 'inspecting');
  const poses = new Set();
  for (let time = 0; time < 23000; time += 200) {
    poses.add(Number(f.sprite.styles.get('--character-row')) * 4 + Number(f.sprite.styles.get('--character-column')));
    assert.equal(f.actor.dataset.characterTarget, 'artwork');
    f.advance(200);
  }
  for (const pose of [4, 12, 13, 14, 15]) assert.ok(poses.has(pose), 'Inspection includes pose ' + pose);
  f.controller.destroy();
});

test('the initial contemplation is longer and walking is slower with eased departures', () => {
  const f = fixture(); f.controller.setRunning(true);
  const start = [...f.actor.styles];
  f.advance(11000);
  assert.equal(f.actor.dataset.characterState, 'thinking');
  assert.deepEqual([...f.actor.styles], start);
  f.advance(1500);
  assert.equal(f.actor.dataset.characterView, 'overhead');
  const before = parseFloat(f.actor.styles.get('--character-x'));
  f.advance(1000);
  const travelled = Math.abs(parseFloat(f.actor.styles.get('--character-x')) - before);
  assert.ok(travelled > 0 && travelled < 85, 'A second of travel is a calm step, including easing');
  f.controller.destroy();
});

test('pause freezes travel and pose timers, then resumes without teleporting or remeasuring per frame', () => {
  const f = fixture(); f.controller.setRunning(true); f.advance(12500);
  const position = [...f.actor.styles], reads = f.reads();
  f.advance(100); assert.equal(f.reads(), reads);
  f.controller.setRunning(false);
  const frozen = [...f.actor.styles];
  assert.equal(f.events.size, 0);
  f.advance(5000); assert.deepEqual([...f.actor.styles], frozen);
  f.controller.setRunning(true);
  assert.deepEqual([...f.actor.styles], frozen);
  f.advance(300);
  assert.notDeepEqual([...f.actor.styles], frozen);
  assert.notDeepEqual([...f.actor.styles], position);
  assert.equal(f.reads(), reads + 1);
  f.controller.destroy();
});

test('hover, focus and click introduce the character while keyboard focus keeps him stationary', () => {
  for (const event of ['pointerenter', 'focus', 'click']) {
    const f = fixture(); f.controller.setRunning(true);
    if (event === 'focus') f.document.activeElement = f.button;
    f.button.emit(event);
    assert.equal(f.actor.dataset.characterState, 'greeting');
    assert.match(f.message.textContent, /Sujeet Khadka[\s\S]*UI\/UX designer/);
    assert.equal(f.actor.dataset.bubbleKind, 'introduction');
    f.advance(600);
    assert.equal(f.sprite.styles.get('--character-row'), '2');
    f.advance(9800);
    assert.notEqual(f.actor.dataset.characterState, 'greeting');
    if (event === 'focus') {
      assert.equal(f.actor.dataset.characterState, 'idle');
      assert.equal(f.events.size, 0);
      f.contact.emit('focusin');
      assert.equal(f.events.size, 0);
      f.document.activeElement = null; f.button.emit('blur');
      assert.equal(f.actor.dataset.characterTarget, 'contact');
    }
    f.controller.destroy();
  }
});

test('every hover introduces Sujeet and unengaged thinking poses still show design thoughts', () => {
  const f = fixture(); f.controller.setRunning(true);
  assert.match(f.message.textContent, /understanding people/);
  for (let index = 0; index < 4; index++) {
    f.button.emit('pointerenter', { pointerType: 'mouse' });
    assert.match(f.message.textContent, /Sujeet Khadka[\s\S]*UI\/UX designer/);
    assert.equal(f.actor.dataset.bubbleKind, 'introduction');
    assert.equal(f.actor.dataset.bubbleVisible, 'true');
    f.button.emit('pointerleave'); f.advance(5200);
    assert.equal(f.actor.dataset.bubbleKind, 'thought');
  }
  f.button.emit('pointerenter', { pointerType: 'mouse' });
  f.advance(11000);
  assert.equal(f.actor.dataset.bubbleKind, 'introduction');
  assert.equal(f.events.size, 0, 'The greeting stays visible during a sustained hover without a timer');
  f.contact.emit('pointerenter');
  f.button.emit('pointerleave');
  assert.equal(f.actor.dataset.characterTarget, 'contact');
  f.controller.destroy();
});

test('focus, click and rapid re-entry during a greeting share the current wave', () => {
  const f = fixture(); f.controller.setRunning(true);
  f.button.emit('pointerenter', { pointerType: 'mouse' });
  const timer = [...f.events.keys()];
  f.document.activeElement = f.button; f.button.emit('focus'); f.button.emit('click');
  assert.deepEqual([...f.events.keys()], timer);
  f.button.emit('pointerleave'); f.button.emit('pointerenter', { pointerType: 'mouse' });
  assert.equal(f.actor.dataset.bubbleKind, 'introduction');
  f.button.emit('pointerleave'); f.button.emit('pointerenter', { pointerType: 'mouse' });
  assert.equal(f.actor.dataset.bubbleKind, 'introduction');
  assert.deepEqual([...f.events.keys()], timer, 'Rapid re-entry keeps the current wave clock');
  f.advance(10400);
  assert.equal(f.actor.dataset.characterState, 'idle');
  assert.equal(f.events.size, 0);
  f.controller.destroy();
});

test('keyboard interactions always introduce, while paused or touch hovers skip the greeting', () => {
  const f = fixture();
  f.button.emit('pointerenter', { pointerType: 'mouse' });
  f.controller.setRunning(true);
  f.button.emit('pointerenter', { pointerType: 'touch' });
  assert.equal(f.actor.dataset.bubbleKind, 'thought');
  for (let index = 0; index < 3; index++) {
    f.document.activeElement = f.button; f.button.emit('focus');
    assert.equal(f.actor.dataset.bubbleKind, 'introduction');
    f.button.emit('click');
    f.document.activeElement = null; f.button.emit('blur');
  }
  f.controller.setRunning(false);
  assert.equal(f.actor.dataset.bubbleVisible, 'false');
  assert.equal(f.events.size, 0);
  f.controller.setRunning(true);
  assert.equal(f.actor.dataset.bubbleVisible, 'true');
  assert.equal(f.actor.dataset.bubbleKind, 'introduction');
  f.controller.destroy();
  assert.equal(f.message.textContent, '');
  assert.equal(f.actor.dataset.bubbleVisible, undefined);
});

test('automatic thoughts match the footer landmark being inspected and disappear during travel', () => {
  for (const [node, target, words] of [
    ['box', 'artwork', /motion|curve|interaction/i], ['name', 'name', /type|hierarchy|read/i],
    ['contact', 'contact', /touch|label|step/i], ['inquiry', 'inquiry', /invitation|questions|conversation/i],
    ['navigation', 'navigation', /labels|navigation|way/i], ['links', 'links', /link/i],
    ['credits', 'credits', /detail|hierarchy|footer/i]
  ]) {
    const f = fixture({ overheadLoaded: false }); f.controller.setRunning(true);
    f[node].emit('pointerenter');
    f.until(() => f.actor.dataset.characterTarget === target && f.actor.dataset.bubbleVisible === 'true');
    assert.match(f.message.textContent, words);
    assert.equal(f.actor.dataset.bubbleKind, 'thought');
    f.controller.destroy();
  }
  const moving = fixture(); moving.controller.setRunning(true); moving.advance(12500);
  assert.equal(moving.actor.dataset.characterView, 'overhead');
  assert.equal(moving.message.textContent, '');
  assert.equal(moving.actor.dataset.bubbleVisible, 'false');
  moving.controller.destroy();
});

test('new interests queue the latest visit without cutting a journey or reaction short', () => {
  const f = fixture(); f.controller.setRunning(true); f.advance(12500);
  const position = [f.actor.styles.get('--character-x'), f.actor.styles.get('--character-y')];
  let prevented = false;
  f.links.emit('focusin', { preventDefault() { prevented = true; } });
  f.contact.emit('pointerenter');
  assert.equal(f.actor.dataset.characterTarget, 'name');
  assert.deepEqual([f.actor.styles.get('--character-x'), f.actor.styles.get('--character-y')], position);
  assert.equal(prevented, false);
  f.advance(10000);
  assert.equal(f.actor.dataset.characterTarget, 'name', 'The full inspection is still playing');
  f.until(() => f.actor.dataset.characterTarget === 'contact');
  assert.equal(f.actor.dataset.characterView, 'standing', 'The camera eases out before starting the queued walk');
  f.advance(500);
  assert.equal(f.actor.dataset.characterView, 'overhead');
  f.controller.destroy();
});

test('lower footer navigation, surname and credits are independent destinations', () => {
  for (const [key, target] of [['surname', 'surname'], ['navigation', 'navigation'], ['credits', 'credits']]) {
    const f = fixture(); f.controller.setRunning(true);
    f[key].emit('pointerenter');
    f.until(() => f.actor.dataset.characterTarget === target);
    f.until(() => f.actor.dataset.characterView === 'standing' && f.actor.dataset.characterState === 'inspecting');
    assert.equal(f.actor.styles.get('--character-x'), f.scene.stops[target].x + 'px');
    assert.equal(f.actor.styles.get('--character-y'), f.scene.stops[target].y + 'px');
    f.controller.destroy();
  }
});

test('the tour skips absent link groups and continues through the remaining footer landmarks', () => {
  const f = fixture({ overheadLoaded: false });
  const stops = { ...f.scene.stops };
  delete stops.links;
  f.setScene({ ...f.scene, stops }); f.controller.setRunning(true);
  f.until(() => f.actor.dataset.characterTarget === 'credits');
  f.until(() => f.actor.dataset.characterTarget !== 'credits');
  assert.equal(f.actor.dataset.characterTarget, 'contact');
  assert.equal(f.events.size, 1);
  f.controller.destroy();
});

test('failed overhead images keep standing reactions available and cleanup releases every owned resource', () => {
  const f = fixture({ overheadLoaded: false }); f.controller.setRunning(true);
  f.contact.emit('pointerenter');
  assert.equal(f.actor.dataset.characterView, 'standing');
  assert.ok([...f.events.values()].every(event => event.kind === 'timer'));
  f.button.emit('click'); assert.equal(f.actor.dataset.characterState, 'greeting');
  f.sheet.emit('error'); assert.equal(f.events.size, 0);
  f.sheet.emit('load');
  const lateResize = f.resize, lateLoad = f.overhead.listeners.get('load');
  f.controller.destroy(); lateResize(); lateLoad(); f.controller.setRunning(true); f.advance(60000);
  assert.equal(f.events.size, 0);
  assert.equal(f.actor.styles.size, 0);
  assert.equal(f.sprite.styles.size, 0);
  assert.equal(f.overhead.styles.size, 0);
  assert.equal(f.disconnected(), true);
  assert.equal(f.actor.dataset.characterState, 'thinking');
  for (const node of [f.button, f.sheet, f.overhead, f.box, f.name, f.contact, f.links, f.inquiry, f.surname, f.navigation, f.credits, f.fonts, f.window]) assert.equal(node.listeners.size, 0);
  assert.doesNotThrow(() => createFooterCharacter({ document: { querySelector: () => null }, window: {} }).destroy());
});

test('layout changes restart safely with one clock and do not leave a character outside the footer', () => {
  const f = fixture(); f.controller.setRunning(true); f.advance(12500);
  f.setScene({ ...f.scene, width: 800, stops: { ...f.scene.stops, home: { x: 520, y: 220, size: 216 } } });
  f.resize();
  assert.equal(f.actor.styles.get('--character-x'), '520px');
  assert.equal(f.actor.dataset.characterTarget, 'home');
  assert.equal(f.events.size, 1);
  f.controller.destroy();
});

test('offscreen and paused characters skip layout searches and refresh geometry on resumption', () => {
  const f = fixture();
  f.resize(); f.fonts.emit('loadingdone');
  assert.equal(f.reads(), 0);
  f.controller.setRunning(true);
  assert.equal(f.reads(), 1);
  f.controller.setRunning(false);
  f.setScene({ ...f.scene, width: 800, stops: { ...f.scene.stops, home: { x: 520, y: 220, size: 216 } } });
  f.resize(); f.fonts.emit('loadingdone');
  assert.equal(f.reads(), 1);
  f.controller.setRunning(true);
  assert.equal(f.reads(), 2);
  assert.equal(f.actor.styles.get('--character-x'), '520px');
  f.controller.destroy();
});

test('a paused focus hold resumes touring if hiding the control released focus', () => {
  const f = fixture(); f.controller.setRunning(true);
  f.document.activeElement = f.button; f.button.emit('focus'); f.advance(10400);
  assert.equal(f.actor.dataset.characterState, 'idle');
  f.controller.setRunning(false); f.document.activeElement = null; f.button.emit('blur');
  assert.equal(f.events.size, 0);
  f.controller.setRunning(true);
  assert.ok(f.events.size > 0);
  assert.equal(f.actor.dataset.characterTarget, 'name');
  f.controller.destroy();
});
