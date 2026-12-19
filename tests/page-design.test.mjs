import test from 'node:test';
import assert from 'node:assert/strict';
import { createPageDesign, outlineTransform } from '../assets/js/page-design.js';

test('the outline projects all four corners including a nonuniform reshape', () => {
  const width = 320, height = 120;
  const corners = [[0, 0], [width, 0], [width, height], [0, height]];
  const edited = [[-.2, .1], [1.1, -.1], [.85, 1], [0, .95]];
  const matrix = outlineTransform(edited, width, height);
  for (const [index, [x, y]] of corners.entries()) {
    const depth = matrix[3] * x + matrix[7] * y + matrix[15];
    const projectedX = (matrix[0] * x + matrix[4] * y + matrix[12]) / depth;
    const projectedY = (matrix[1] * x + matrix[5] * y + matrix[13]) / depth;
    assert.ok(Math.abs(projectedX - edited[index][0] * width) < .0001);
    assert.ok(Math.abs(projectedY - edited[index][1] * height) < .0001);
  }
});

test('only empty page space can cycle the cursor, including after a dialog backdrop closes', () => {
  const outline = { querySelector: () => null, querySelectorAll: () => [] };
  const ui = { querySelector: selector => selector === '.page-design-outline' ? outline : null };
  const document = { documentElement: {}, querySelector: selector => selector === '.page-design' ? ui : null };
  const design = createPageDesign({ document, window: {} });
  function click(...ancestors) {
    return { target: { closest: selector => selector.split(', ').find(part => ['body', ...ancestors].includes(part)) } };
  }

  // The dialog has already lost its open state by the time the click bubbles to the cursor controller.
  assert.equal(design.isEmptySpace(click('.presence-panel-backdrop', '.presence-panel')), false);
  assert.equal(design.isEmptySpace(click('.skill-modal-backdrop', '.skill-modal', 'main')), false);
  assert.equal(design.isEmptySpace(click('button', '.site-header')), false);
  assert.equal(design.isEmptySpace(click('button', '[role="dialog"]', '.presence-panel')), false);
  assert.equal(design.isEmptySpace(click('main')), true);
});

test('the activation hint follows the mouse for five seconds and shortcuts reset or exit', () => {
  function target(extra = {}) {
    const listeners = new Map();
    return {
      addEventListener: (name, handler) => listeners.set(name, handler),
      removeEventListener: name => listeners.delete(name),
      emit: (name, event) => listeners.get(name)?.(event), ...extra
    };
  }
  const hint = { hidden: true, style: {}, offsetWidth: 200, offsetHeight: 30 };
  const status = {};
  const outline = { classList: { toggle() {} }, toggleAttribute() {}, hasAttribute: () => true,
    querySelector: () => null, querySelectorAll: () => [] };
  const ui = { querySelector: selector => ({ '.page-design-outline': outline, '.page-design-hint': hint })[selector] };
  const document = target({ querySelector: selector => selector === '.page-design' ? ui : status, documentElement: { dataset: {},
    style: { setProperty() {}, removeProperty() {} } } });
  const timers = new Map();
  let nextTimer = 0;
  const window = target({ innerWidth: 800, innerHeight: 600, cancelAnimationFrame() {},
    setTimeout(callback, delay) { timers.set(++nextTimer, { callback, delay }); return nextTimer; },
    clearTimeout(id) { timers.delete(id); } });
  const design = createPageDesign({ document, window });
  let exits = 0;
  const enter = () => design.enter(() => exits++, { clientX: 60, clientY: 80 });
  const key = name => document.emit('keydown', { key: name, target: {}, preventDefault() {} });
  enter();
  assert.equal(hint.hidden, false);
  assert.match(status.textContent, /Press Escape to reset or E to exit/);
  assert.equal(hint.style.transform, 'translate(80px, 104px)');
  window.emit('pointermove', { pointerType: 'mouse', clientX: 790, clientY: 590 });
  assert.equal(hint.style.transform, 'translate(570px, 536px)');
  const [{ callback, delay }] = timers.values();
  assert.equal(delay, 5000);
  callback();
  assert.equal(hint.hidden, true);
  key('Escape');
  assert.equal(design.active, true);
  key('e');
  assert.equal(design.active, false);
  assert.equal(exits, 1);
  enter();
  key('E');
  assert.equal(hint.hidden, true);
  assert.equal(timers.size, 0);
});
