import test from 'node:test';
import assert from 'node:assert/strict';
import { findFooterStop, planFooterRoute, placeFooterBubble, planFooterGrab, footerGrabHand } from '../assets/js/footer-character-route.js';

test('routes use a direct path in clear space and go around protected controls', () => {
  const args = { from: { x: 50, y: 150 }, to: { x: 450, y: 150 }, width: 500, height: 300, radius: 20 };
  assert.equal(planFooterRoute({ ...args, obstacles: [] }).length, 2);
  const obstacle = { left: 200, right: 300, top: 90, bottom: 210 };
  const route = planFooterRoute({ ...args, obstacles: [obstacle] });
  assert.ok(route.length > 2);
  assert.deepEqual(route[0], args.from);
  assert.deepEqual(route.at(-1), args.to);
  for (let index = 1; index < route.length; index++) {
    const a = route[index - 1], b = route[index];
    for (let step = 0; step <= 100; step++) {
      const x = a.x + (b.x - a.x) * step / 100, y = a.y + (b.y - a.y) * step / 100;
      assert.ok(x >= 20 && x <= 480 && y >= 20 && y <= 280);
      assert.ok(x < obstacle.left - 20 || x > obstacle.right + 20 || y < obstacle.top - 20 || y > obstacle.bottom + 20);
    }
  }
});

test('unreachable or obstructed endpoints return no route instead of crossing controls', () => {
  const args = { from: { x: 50, y: 150 }, to: { x: 450, y: 150 }, width: 500, height: 300 };
  assert.deepEqual(planFooterRoute({ ...args, obstacles: [{ left: 200, right: 300, top: 0, bottom: 300 }] }), []);
  assert.deepEqual(planFooterRoute({ ...args, obstacles: [{ left: 0, right: 80, top: 0, bottom: 300 }] }), []);
});

test('the approach routes around controls and stops within hand reach of the logo', () => {
  const control = { left: 170, right: 225, top: 90, bottom: 240 };
  const target = { x: 350, y: 130 };
  const plan = planFooterGrab({ from: { x: 80, y: 190 }, target, size: 112, width: 500, height: 320,
    obstacles: [control], solid: [control], canRun: true });
  assert.ok(plan.route.length > 2, 'The run detours around the control');
  assert.deepEqual(plan.route.at(-1), plan.start);
  assert.deepEqual(footerGrabHand(plan.contact, plan.facing, plan.size), target);
});

test('an approach toward the edge cannot claim hand contact outside the standing area', () => {
  const plan = planFooterGrab({ from: { x: 260, y: 200 }, target: { x: 3, y: 25 }, size: 152,
    width: 480, height: 320, obstacles: [], solid: [], canRun: true });
  assert.ok(plan.route.length > 1);
  assert.ok(plan.start.x < 260);
  assert.equal(plan.contact, undefined);
});

test('standing stops fit within the footer and leave occupied content clear', () => {
  const obstacles = [{ left: 100, right: 330, top: 20, bottom: 200 }, { left: 400, right: 580, top: 260, bottom: 390 }];
  const stop = findFooterStop({ target: { x: 300, y: 140 }, width: 600, height: 400, obstacles });
  assert.ok(stop);
  const body = { left: stop.x - stop.size / 4 - 6, right: stop.x + stop.size / 4 + 6, top: stop.y - stop.size - 6, bottom: stop.y + 6 };
  assert.ok(body.left >= 0 && body.right <= 600 && body.top >= 0 && body.bottom <= 400);
  for (const rect of obstacles) assert.ok(body.right <= rect.left || body.left >= rect.right || body.bottom <= rect.top || body.top >= rect.bottom);
  assert.equal(findFooterStop({ target: { x: 200, y: 100 }, width: 400, height: 200, obstacles: [{ left: 0, right: 400, top: 0, bottom: 200 }] }), null);
});

test('nearby landmarks prefer separate standing stops when space permits', () => {
  const args = { target: { x: 400, y: 350 }, width: 700, height: 500, obstacles: [] };
  const first = findFooterStop(args);
  const next = findFooterStop({ ...args, occupied: [first] });
  assert.ok(Math.hypot(next.x - first.x, next.y - first.y) >= 40);
});

test('the bottom standing row can use the safe space beside footer navigation and credits', () => {
  const stop = findFooterStop({ target: { x: 200, y: 350 }, width: 600, height: 400, obstacles: [
    { left: 0, right: 600, top: 0, bottom: 270 },
    { left: 0, right: 120, top: 270, bottom: 400 },
    { left: 400, right: 600, top: 270, bottom: 400 }
  ] });
  assert.ok(stop);
  assert.equal(stop.y, 378);
  assert.ok(stop.y - stop.size - 6 >= 270);
});

test('bubbles stay within the footer and avoid controls, lettering and the standing figure', () => {
  const obstacles = [{ left: 0, right: 300, top: 0, bottom: 100 }, { left: 430, right: 600, top: 180, bottom: 260 }];
  const args = { anchor: { x: 390, y: 240, size: 136 }, width: 600, height: 400, bubbleWidth: 200, bubbleHeight: 110, obstacles };
  const bubble = placeFooterBubble(args);
  assert.ok(bubble);
  const rect = { left: bubble.left, right: bubble.left + 200, top: bubble.top, bottom: bubble.top + 110 };
  assert.ok(rect.left >= 8 && rect.right <= 592 && rect.top >= 8 && rect.bottom <= 392);
  // The atlas has transparent margins around the visible figure.
  for (const block of [...obstacles, { left: 373.68, right: 406.32, top: 104, bottom: 240 }]) {
    assert.ok(rect.right <= block.left || rect.left >= block.right || rect.bottom <= block.top || rect.top >= block.bottom);
  }
});

test('bubble tails point at the nearby head instead of using distant free space', () => {
  for (const size of [72, 136, 242]) {
    const anchor = { x: 320, y: size + 90, size };
    const bubble = placeFooterBubble({ anchor, width: 700, height: 500, bubbleWidth: 144, bubbleHeight: 68 });
    assert.ok(bubble);
    const head = { x: anchor.x, y: anchor.y - size * .87 };
    const nearestX = Math.max(bubble.left, Math.min(bubble.left + 144, head.x));
    const nearestY = Math.max(bubble.top, Math.min(bubble.top + 68, head.y));
    assert.ok(Math.hypot(nearestX - head.x, nearestY - head.y) <= Math.max(28, size * .14 + 6));
    assert.ok(bubble.tail >= 12);
    assert.ok(bubble.tail <= (bubble.side === 'above' ? 144 : 68) - 12);
  }
  assert.equal(placeFooterBubble({ anchor: { x: 300, y: 240, size: 136 }, width: 900, height: 500,
    bubbleWidth: 144, bubbleHeight: 68, obstacles: [{ left: 150, right: 450, top: 0, bottom: 300 }] }), null,
  'Available space elsewhere in the footer cannot detach the bubble from the character');
});

test('no bubble is placed when it cannot fit without covering protected content', () => {
  const args = { anchor: { x: 200, y: 160, size: 100 }, width: 400, height: 220, bubbleWidth: 220, bubbleHeight: 110 };
  assert.equal(placeFooterBubble({ ...args, obstacles: [{ left: 0, right: 400, top: 0, bottom: 220 }] }), null);
  assert.equal(placeFooterBubble({ ...args, bubbleWidth: 500 }), null);
});
