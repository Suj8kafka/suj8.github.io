import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { setImmediate } from 'node:timers/promises';
import { createHomeView } from '../assets/js/home-view.js';
import { BUBBLE_BURSTS, PHOTO_TRANSITIONS, createProfilePhotoMotion } from '../assets/js/profile-photo-motion.js';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../assets/css/profile.css', import.meta.url), 'utf8');

test('the static profile links to the actual paper, résumé, project notes and portfolio', () => {
  const profile = html.match(/<article class="profile"[\s\S]*?<\/article>/)[0];
  assert.match(profile, /<h1 id="profile-title">I design mobile apps and games, from the first sketches through usability testing\.<\/h1>/);
  assert.match(profile, /<p class="profile-name">Sujeet Khadka<\/p>/);
  assert.match(profile, /<button class="profile-switch" type="button" data-view-switch="portfolio" aria-label="Interactive portfolio">\s*<svg/);
  assert.match(html, /<button class="profile-return" type="button" data-view-switch="profile">/);
  assert.match(html, /<input class="view-fallback" type="checkbox" id="portfolio-toggle"/);
  assert.equal([...html.matchAll(/<label [^>]*for="portfolio-toggle"/g)].length, 2);
  for (const [, contents] of profile.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/g)) {
    assert.ok(contents.replace(/<[^>]*>/g, '').trim(), 'Each link has visible text');
    assert.doesNotMatch(contents, /<use href="#icon-arrow/);
    for (const [icon] of contents.matchAll(/<svg\b[^>]*>/g)) assert.match(icon, /aria-hidden="true"/);
  }
  assert.match(css, /\.profile a\s*\{[^}]*color: var\(--profile-link\);[^}]*font-weight: 400;[^}]*text-decoration: none;/);
  assert.match(profile, /Independent preprint/);
  const actions = profile.match(/<div class="profile-actions" role="group" aria-label="Contact and résumé">([\s\S]*?)<\/div>/);
  assert.ok(actions);
  assert.deepEqual([...actions[1].matchAll(/<a class="(profile-action [^"]+)"/g)].map(([, classes]) => classes), [
    'profile-action profile-email', 'profile-action profile-resume'
  ]);
  assert.ok(profile.indexOf(actions[0]) < profile.indexOf('<div class="profile-links">'));
  assert.match(css, /\.profile \.profile-action\s*\{[^}]*min-height: 44px;[^}]*background: var\(--ink\);[^}]*color: var\(--paper\);/);
  assert.match(css, /\.profile-email\s*\{[^}]*white-space: nowrap;/);
  assert.match(profile, /href="mailto:email@sujeetkhadka\.com\.np"[^>]*>.*<span>email@sujeetkhadka\.com\.np<\/span><\/a>/);
  const scholar = profile.match(/href="(https:\/\/scholar\.google\.com\/scholar\?[^"]+)"[^>]*>.*<use href="#icon-google-scholar"><\/use><\/svg>Google Scholar search<\/a>/);
  assert.ok(scholar, 'The Scholar search has a named link and brand icon');
  assert.equal(new URL(scholar[1]).searchParams.get('q'), '"Designing Lightweight Mobile Games for Legacy Android Devices"');
  assert.match(html, /<symbol id="icon-google-scholar"/);
  const paper = readFileSync(new URL('../research/index.html', import.meta.url), 'utf8');
  const pdf = paper.match(/class="paper-pdf" href="([^"]+)"/)[1];
  assert.ok(profile.includes(`href="/research/${pdf}"`));
  assert.ok(profile.includes('href="docs/Sujeet_Khadka_Resume.pdf"'));
  for (const [, path] of profile.matchAll(/href="((?:\/|docs\/)[^"]+)"/g)) {
    const file = path.endsWith('/') ? path + 'index.html' : path;
    assert.ok(existsSync(new URL('../' + file.replace(/^\//, ''), import.meta.url)), file);
  }
});

test('profile keeps the portrait and contact links together beside the reading column', () => {
  const columns = html.match(/<div class="profile-columns">([\s\S]*?)<div class="profile-end">/)[1];
  const [identity, content] = columns.split('<div class="profile-content">');
  assert.match(identity, /class="profile-identity"/);
  assert.match(identity, /class="profile-links"/);
  assert.match(identity, /id="profile-contact"/);
  assert.match(css, /\.profile-photo\s*\{[^}]*aspect-ratio: 3 \/ 4;[^}]*object-fit: cover;/);
  assert.match(content, /class="profile-intro"/);
  assert.match(css, /\.profile-columns\s*\{[^}]*display: grid;[^}]*grid-template-columns: minmax\(0, 1fr\);/);
  assert.match(css, /html:not\(\[data-layout="reader"\]\) \.profile-columns\s*\{[^}]*grid-template-columns: [^;]+ minmax\(0, 1fr\)/);
  assert.match(css, /@media \(min-width: 760px\) and \(min-height: 40rem\)\s*\{\s*html:not\([^)]*\[data-layout="reader"\][^)]*\) \.profile-identity\s*\{[^}]*position: sticky;/);
});

test('profile scroll progress and reveals are disabled for reduced motion and Reader mode', () => {
  assert.match(css, /@supports \(animation-timeline: view\(\)\)/);
  assert.match(css, /animation: profile-section-reveal 1s linear both;/);
  assert.match(css, /@supports \(animation-timeline: scroll\(\)\)/);
  assert.match(css, /animation: profile-reading-progress 1s linear both;/);
  assert.match(css, /html\[data-layout="reader"\] \.profile::before/);
  assert.match(css, /html\[data-motion="reduced"\] \.profile::before/);
});

test('each profile photo has a vibrant flat borderless ball palette and a GSAP transition', () => {
  const identity = html.match(/<div class="profile-identity">([\s\S]*?)<div class="profile-content">/)[1];
  const portrait = identity.match(/<img class="profile-photo" src="([^"]+)"[^>]*alt="([^"]+)"/);
  assert.ok(portrait);
  assert.match(portrait[1], /^assets\/images\/sujeet-at-exhibition\.jpeg\?v=[a-f0-9]{12}$/);
  assert.ok(existsSync(new URL('../' + portrait[1], import.meta.url)));
  assert.match(portrait[2], /Sujeet Khadka.+at an exhibition/);
  assert.match(identity, /<button class="profile-photo-trigger" type="button" aria-label="Next photo" title="Next photo" hidden>/);
  assert.match(identity, /<span class="profile-photo-ball" aria-hidden="true">/);
  assert.match(identity, /<span class="profile-photo-droplets" aria-hidden="true">/);
  assert.match(identity, /<div class="profile-photo-stack"><\/div>/);
  assert.match(identity, /<span class="profile-photo-status" role="status">/);
  const template = identity.match(/<template id="profile-photos">([\s\S]*?)<\/template>/)[1];
  const photos = [...template.matchAll(/<img src="([^"]+)" alt="([^"]+)"/g)];
  assert.equal(photos.length, 6);
  assert.equal(new Set(photos.map(([, src]) => src)).size, photos.length);
  for (const [, src, alt] of photos) {
    assert.match(src, /^assets\/images\/profile\/[\w-]+\.jpg\?v=[a-f0-9]{12}$/);
    assert.ok(existsSync(new URL('../' + src, import.meta.url)), src);
    assert.ok(alt.length > 10);
  }
  const styles = [...identity.matchAll(/data-photo-transition="([^"]+)" data-ball-colors="(#[a-f0-9]{6} #[a-f0-9]{6})"/g)];
  assert.equal(styles.length, photos.length + 1);
  assert.equal(styles[0][1], 'iris');
  assert.equal(new Set(styles.map(([, transition]) => transition)).size, styles.length);
  assert.equal(new Set(styles.map(([, , colors]) => colors)).size, styles.length);
  const burstPaths = styles.map(([, transition]) => {
    assert.equal(typeof PHOTO_TRANSITIONS[transition], 'function', transition);
    assert.equal(BUBBLE_BURSTS[transition].points.length, 7);
    return JSON.stringify(BUBBLE_BURSTS[transition].points);
  });
  assert.equal(new Set(burstPaths).size, styles.length);
  assert.doesNotMatch(css, /@keyframes photo-/);
  const ballRule = css.match(/\.profile-photo-ball\s*\{([^}]+)\}/)[1];
  assert.match(ballRule, /border-radius:\s*50%/);
  assert.doesNotMatch(ballRule, /\b(?:border|outline|box-shadow)\s*:/);
  const dropRule = css.match(/\.profile-photo-droplets\s*>\s*span\s*\{([^}]+)\}/)[1];
  assert.match(dropRule, /border-radius:\s*50%/);
  assert.doesNotMatch(dropRule, /\b(?:border|outline|box-shadow)\s*:/);
  assert.doesNotMatch(identity, /<a\b[^>]*\bdata-photo(?:-alt)?=/);
  assert.match(css, /\.profile-identity a:is\(:hover, :focus-visible\)\s*\{[^}]*text-decoration-line: underline;/);
});

test('the wider profile justifies prose only on wide screens with standard reading settings', () => {
  assert.match(css, /\.profile\s*\{[^}]*max-width: 68rem;/);
  assert.match(css, /\.profile h2\s*\{[^}]*margin: 0 0 1\.25rem;/);
  assert.match(css, /\.profile dl\s*\{[^}]*grid-template-columns: min\(9rem, 32%\) minmax\(0, 1fr\);[^}]*gap: \.9375rem 1\.25rem;/);
  const rule = css.match(/@media \(min-width: 64rem\)\s*\{\s*html:not\(([^)]+)\) \.profile-content p:not\(\.profile-meta\)\s*\{([^}]+)\}/);
  assert.ok(rule, 'Only body paragraphs in the reading column use justified alignment');
  for (const setting of ['data-layout="reader"', 'data-text-scale="115"', 'data-text-scale="130"', 'data-dyslexia-spacing="on"']) {
    assert.ok(rule[1].includes(setting), setting);
  }
  assert.match(rule[2], /text-align: justify;/);
});

test('the plain profile introduces the work and links to each section without a job history', () => {
  const profile = html.match(/<article class="profile"[\s\S]*?<\/article>/)[0];
  assert.doesNotMatch(profile, /profile-experience|>Experience<|Upwork|Neptune TechZone/i);
  const headings = [...profile.matchAll(/<h2 id="([^"]+)"[^>]*>([^<]+)<\/h2>/g)];
  assert.deepEqual(headings.map(match => match[2]), ['Overview', 'Research', 'Selected projects', 'Writing']);
  const nav = profile.match(/<nav class="profile-index" aria-label="Profile sections">([\s\S]*?)<\/nav>/);
  assert.ok(nav.index > headings[0].index && nav.index < headings[1].index);
  const targets = [...nav[1].matchAll(/href="#([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(targets, ['profile-research', 'profile-projects', 'profile-writing']);
  assert.deepEqual(targets, headings.slice(1).map(match => match[1]));
  for (const heading of headings.slice(1)) assert.match(heading[0], /tabindex="-1"/);
  const research = profile.match(/<section aria-labelledby="profile-research">([\s\S]*?)<\/section>/)[1];
  assert.match(research, /<\/h2>\s*<p>[^<]+<\/p>\s*<h3><a href="\/research\/">/);
  assert.match(html, /<section class="experience section" id="experience"/);
});

function preview(hash = '', state = null, fallbackChecked = false) {
  const root = { dataset: {} }, visits = [], motions = [];
  let focus, displayHost, counterHost, destination;
  const display = {}, counter = {};
  const images = [];
  const attributes = {
    setAttribute(name, value) { this[name] = value; },
    removeAttribute(name) { delete this[name]; }
  };
  const photo = (name, photoTransition, ballColors) => ({
    src: name + '.jpg', alt: name, dataset: { photoTransition, ballColors }, getAttribute(key) { return this[key]; }
  });
  const portrait = { ...photo('Exhibition', 'iris', '#aaaaaa #eeeeee'), ...attributes };
  const stack = { images: [], append(image) { this.images.push(image); }, replaceChildren() { this.images = []; } };
  const trigger = Object.assign(new EventTarget(), attributes, {
    hidden: true,
    dataset: {},
    contains(node) { return node === this; }
  });
  const bursts = [], reforms = [], transitions = [], hovers = [], colors = new Map(), dropColors = new Map();
  const stage = {};
  const ball = {
    style: { setProperty: colors.set.bind(colors), getPropertyValue: colors.get.bind(colors) }
  };
  const dropletChildren = Array.from({ length: 7 }, () => ({ style: { setProperty() {} } }));
  const droplets = { children: dropletChildren, style: { setProperty: dropColors.set.bind(dropColors) } };
  const fakeGsap = {
    set() {},
    to(target, vars) {
      if (target === ball && 'scaleX' in vars && !vars.onComplete) {
        hovers.push(vars.scaleX);
        return { kill() {} };
      }
      const handle = Promise.withResolvers();
      handle.promise.then(() => vars.onComplete?.(), () => vars.onInterrupt?.());
      transitions.push({ target, vars, resolve: () => vars.onComplete?.(), reject: () => vars.onInterrupt?.() });
      return { kill() { vars.onInterrupt?.(); } };
    },
    fromTo(target, from, vars) {
      if (target === ball) {
        const entry = { from, vars, resolve: () => vars.onComplete?.(), reject: () => vars.onInterrupt?.() };
        reforms.push(entry);
        return { kill() { vars.onInterrupt?.(); } };
      }
      const entry = { target, from, vars, resolve: () => vars.onComplete?.(), reject: () => vars.onInterrupt?.() };
      transitions.push(entry);
      return { kill() { vars.onInterrupt?.(); } };
    },
    timeline(opts = {}) {
      const entry = { steps: [], resolve: () => opts.onComplete?.(), reject: () => opts.onInterrupt?.() };
      bursts.push(entry);
      const api = {
        to(target, vars, pos) { entry.steps.push({ kind: 'to', target, vars, pos }); return api; },
        fromTo(target, from, vars, pos) { entry.steps.push({ kind: 'fromTo', target, from, vars, pos }); return api; },
        kill() { opts.onInterrupt?.(); }
      };
      return api;
    }
  };
  const photoStatus = { ...attributes, textContent: '' };
  function host(name) {
    function move(control) {
      if (control === display) displayHost = name;
      if (control === counter) counterHost = name;
    }
    return Object.assign(new EventTarget(), { dataset: {}, append: move, prepend: move });
  }
  const heading = name => ({ setAttribute() {}, focus() { focus = name; } });
  const elements = { 'profile-title': heading('profile'), 'hero-title': heading('hero'),
    'profile-photos': { content: { querySelectorAll: () => [
      photo('Gallery', 'diagonal', '#aa0000 #aa1111'), photo('Mirror', 'mirror', '#ffffff #222222')
    ] } },
    'portfolio-toggle': { checked: fallbackChecked } };
  for (const id of ['profile', 'profile-projects', 'profile-writing', 'profile-contact']) {
    elements[id] = { scrollIntoView() { destination = id; } };
  }
  const selectors = { '.profile-tools': host('profile'), '.header-tools': host('portfolio'), '.display-trigger': display,
    '.live-counter': counter, '.live-presence-wrap': host('portfolio'), '.profile-photo-stage': stage, '.profile-photo': portrait,
    '.profile-photo-stack': stack, '.profile-photo-trigger': trigger, '.profile-photo-ball': ball,
    '.profile-photo-droplets': droplets, '.profile-photo-status': photoStatus };
  const links = ['portfolio', 'profile'].map(viewSwitch => Object.assign(new EventTarget(), { dataset: { viewSwitch } }));
  const window = Object.assign(new EventTarget(), {
    location: { hash, href: hash }, navigator: { connection: new EventTarget() }, CustomEvent,
    setTimeout, clearTimeout,
    Image: class {
      constructor() { Object.assign(this, attributes, { dataset: {} }); }
      remove() { stack.images = stack.images.filter(image => image !== this); }
      decode() {
        const load = Promise.withResolvers();
        images.push({ src: this.src, ...load });
        return load.promise;
      }
    },
    history: {
      state,
      replaceState(value, title, hash) { this.state = value; window.location.hash = hash; },
      pushState(value, title, hash) { visits.push(hash); this.replaceState(value, title, hash); }
    },
    scrollTo({ top }) { assert.equal(top, 0); },
    matchMedia: query => ({ matches: query.includes('fine') })
  });
  const document = Object.assign(new EventTarget(), {
    documentElement: root, getElementById: id => elements[id], querySelector: key => selectors[key],
    querySelectorAll: () => links,
    startViewTransition(callback) {
      const done = Promise.withResolvers();
      const transition = { finished: done.promise, finish: done.resolve, skipTransition() { this.skipped = true; done.resolve(); } };
      motions.push(transition);
      queueMicrotask(callback);
      return transition;
    }
  });
  const controller = createHomeView({ document, window, gsap: fakeGsap });
  return { document, window, controller, visits, motions, portrait, stack, trigger, photoStatus, images, bursts, reforms, transitions, hovers, colors, dropColors, dataset: root.dataset,
    get focus() { return focus; }, get displayHost() { return displayHost; },
    get counterHost() { return counterHost; }, get destination() { return destination; },
    click(index, props) {
      const event = Object.assign(new Event('click', { cancelable: true }), props);
      links[index].dispatchEvent(event);
      return event.defaultPrevented;
    }
  };
}

test('the ball bursts in its outgoing colors and re-forms in the displayed photo’s colors via GSAP', async () => {
  const p = preview();
  const { trigger, stack } = p;
  assert.equal(trigger.hidden, false);
  assert.equal(p.colors.get('--photo-ball-light'), '#aaaaaa');
  trigger.dispatchEvent(new Event('pointerenter'));
  await setImmediate();
  assert.deepEqual(p.hovers, [1.12]);
  trigger.dispatchEvent(new Event('focus'));
  assert.equal(p.images.length, 0);
  trigger.dispatchEvent(new Event('click'));
  trigger.dispatchEvent(new Event('click'));
  await setImmediate();
  assert.equal(p.images.length, 1);
  assert.equal(p.bursts.length, 1);
  assert.deepEqual(p.bursts[0].steps.filter(step => step.kind === 'fromTo').map(({ vars }) => [vars.x, vars.y]), BUBBLE_BURSTS.diagonal.points);
  assert.equal(trigger.dataset.photoBurst, '');
  assert.equal(p.dropColors.get('--photo-drop-light'), '#aaaaaa');
  assert.equal(p.dropColors.get('--photo-drop-dark'), '#eeeeee');
  assert.equal(trigger['aria-disabled'], 'true');
  assert.deepEqual(stack.images, []);
  p.images[0].resolve();
  await setImmediate();
  assert.equal(stack.images[0].src, 'Gallery.jpg');
  assert.equal(stack.images[0].alt, 'Gallery');
  assert.equal(p.colors.get('--photo-ball-light'), '#aa0000');
  assert.equal(p.colors.get('--photo-ball-dark'), '#aa1111');
  assert.equal(p.dropColors.get('--photo-drop-light'), '#aaaaaa');
  assert.equal(p.transitions.length, 1);
  assert.equal(trigger['aria-disabled'], 'true');
  p.transitions[0].resolve();
  p.bursts[0].resolve();
  await setImmediate();
  assert.equal(p.reforms.length, 1);
  assert.equal(trigger['aria-disabled'], 'true');
  p.reforms[0].resolve();
  await setImmediate();
  assert.equal(trigger.dataset.photoBurst, undefined);
  assert.equal(trigger['aria-disabled'], undefined);
  assert.equal(p.portrait['aria-hidden'], 'true');
  trigger.dispatchEvent(new Event('pointerleave'));
  assert.equal(stack.images[0].src, 'Gallery.jpg');

  trigger.dispatchEvent(new Event('click'));
  await setImmediate();
  assert.equal(p.bursts.length, 2);
  assert.deepEqual(p.bursts[1].steps.filter(step => step.kind === 'fromTo').map(({ vars }) => [vars.x, vars.y]), BUBBLE_BURSTS.mirror.points);
  assert.equal(p.dropColors.get('--photo-drop-light'), '#aa0000');
  assert.equal(stack.images[0].src, 'Gallery.jpg');
  p.images[1].resolve();
  await setImmediate();
  p.transitions[1].resolve();
  p.bursts[1].resolve();
  await setImmediate();
  p.reforms[1].resolve();
  await setImmediate();
  assert.deepEqual(stack.images.map(image => image.src), ['Mirror.jpg']);
  assert.equal(p.colors.get('--photo-ball-light'), '#ffffff');
  trigger.dispatchEvent(new Event('click'));
  await setImmediate();
  assert.equal(p.images[2].src, 'Exhibition.jpg');
  assert.deepEqual(p.bursts[2].steps.filter(step => step.kind === 'fromTo').map(({ vars }) => [vars.x, vars.y]), BUBBLE_BURSTS.iris.points);
  p.images[2].resolve();
  await setImmediate();
  p.transitions[2].resolve();
  p.bursts[2].resolve();
  await setImmediate();
  p.reforms[2].resolve();
  await setImmediate();
  assert.deepEqual(stack.images, []);
  assert.equal(p.portrait['aria-hidden'], undefined);
  assert.equal(p.colors.get('--photo-ball-dark'), '#eeeeee');
  assert.equal(trigger['aria-disabled'], undefined);
  p.controller.destroy();
});

test('outside activation, Escape, Tab or a view change restores the original photo and palette', async () => {
  const p = preview();
  const { trigger, stack } = p;
  p.dataset.motion = 'reduced';
  for (const [index, dismiss] of [
    () => p.document.dispatchEvent(new Event('pointerdown')),
    () => p.document.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Escape' })),
    () => trigger.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Tab' })),
    () => p.document.dispatchEvent(new Event('home-view:change'))
  ].entries()) {
    trigger.dispatchEvent(new Event('click'));
    p.images[index].resolve();
    await setImmediate();
    assert.equal(stack.images[0].src, 'Gallery.jpg');
    dismiss();
    assert.deepEqual(stack.images, []);
    assert.equal(p.colors.get('--photo-ball-light'), '#aaaaaa');
  }
  assert.equal(p.bursts.length, 0);
  p.controller.destroy();
});

test('the exhibition portrait returns three seconds after the most recent photo advance', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const p = preview();
  const { trigger, stack } = p;
  p.dataset.motion = 'reduced';

  trigger.dispatchEvent(new Event('click'));
  p.images[0].resolve();
  await setImmediate();
  assert.equal(stack.images[0].src, 'Gallery.jpg');
  t.mock.timers.tick(1800);

  trigger.dispatchEvent(new Event('click'));
  p.images[1].resolve();
  await setImmediate();
  t.mock.timers.tick(2999);
  assert.equal(stack.images[0].src, 'Mirror.jpg');
  t.mock.timers.tick(1);
  assert.deepEqual(stack.images, []);
  assert.equal(p.portrait['aria-hidden'], undefined);
  assert.equal(p.colors.get('--photo-ball-light'), '#aaaaaa');

  trigger.dispatchEvent(new Event('click'));
  assert.equal(p.images[2].src, 'Gallery.jpg');
  p.controller.destroy();
});

test('the photo timer releases the control and discards a late image', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const p = preview();
  p.trigger.dispatchEvent(new Event('click'));
  assert.equal(p.trigger['aria-disabled'], 'true');

  t.mock.timers.tick(3000);
  assert.equal(p.trigger['aria-disabled'], undefined);
  assert.equal(p.trigger.dataset.photoBurst, undefined);
  p.images[0].resolve();
  await setImmediate();
  assert.deepEqual(p.stack.images, []);
  assert.equal(p.portrait['aria-hidden'], undefined);
  p.controller.destroy();
});

test('stale and failed photo requests leave the exhibition portrait available', async () => {
  const p = preview();
  const { trigger, stack } = p;
  trigger.dispatchEvent(new Event('click'));
  await setImmediate();
  trigger.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Tab' }));
  trigger.dispatchEvent(new Event('click'));
  await setImmediate();
  p.bursts[0].reject(new Error('canceled'));
  p.images[0].resolve();
  await setImmediate();
  assert.deepEqual(stack.images, []);
  assert.equal(trigger.dataset.photoBurst, '');
  assert.equal(p.images[1].src, 'Gallery.jpg');
  p.images[1].reject(new Error('unavailable'));
  p.bursts[1].resolve();
  await setImmediate();
  p.reforms[0].resolve();
  await setImmediate();
  assert.equal(p.photoStatus['data-error'], '');
  assert.match(p.photoStatus.textContent, /Photo unavailable/);
  assert.equal(p.colors.get('--photo-ball-light'), '#aaaaaa');
  trigger.dispatchEvent(new Event('click'));
  await setImmediate();
  assert.equal(p.photoStatus['data-error'], undefined);
  assert.equal(p.images[2].src, 'Mirror.jpg');
  p.controller.destroy();
  p.images[2].resolve();
  p.bursts[2].reject(new Error('canceled'));
  await setImmediate();
  trigger.dispatchEvent(new Event('click'));
  assert.equal(p.images.length, 3);
  assert.equal(trigger.hidden, true);
  assert.deepEqual(stack.images, []);
  assert.equal(p.portrait.src, 'Exhibition.jpg');
  assert.equal(p.photoStatus.textContent, '');
});

test('missing GSAP falls back cleanly without breaking photo switching', async () => {
  const ball = { style: { setProperty() {} } };
  const droplets = { children: Array.from({ length: 7 }, () => ({ style: { setProperty() {} } })) };
  const motion = createProfilePhotoMotion({
    document: {}, window: {}, stage: {}, button: {}, ball, droplets,
    loadGsap: async () => null
  });
  assert.equal(await motion.burst(), false);
  await motion.reform();
  await motion.transition({ style: {} }, 'iris');
  motion.destroy();
});

test('reset prevents a burst from starting after a late GSAP load', async () => {
  const load = Promise.withResolvers();
  const motion = createProfilePhotoMotion({ document: {}, window: {}, ball: {}, loadGsap: () => load.promise });
  const burst = motion.burst('rise');
  motion.reset();
  load.resolve({ set() {}, timeline() { assert.fail('The dismissed burst should not start'); } });
  assert.equal(await burst, false);
  motion.destroy();
});

test('normal entry, both switches, keyboard focus and history share the Display and presence controls', async () => {
  const p = preview();
  assert.equal(p.dataset.homeView, 'profile');
  assert.equal(p.displayHost, 'profile');
  assert.equal(p.counterHost, 'profile');
  p.click(0, { button: 1 });
  assert.equal(p.motions.length, 0);
  p.click(0);
  await Promise.resolve();
  assert.equal(p.dataset.homeView, 'portfolio');
  assert.equal(p.focus, 'hero');
  assert.equal(p.displayHost, 'portfolio');
  assert.equal(p.counterHost, 'portfolio');
  assert.equal(p.window.history.state.homeView, 'portfolio');
  p.motions[0].finish();
  await Promise.resolve();
  assert.equal(p.dataset.switching, undefined);
  p.click(1);
  await Promise.resolve();
  assert.equal(p.dataset.homeView, 'profile');
  assert.equal(p.focus, 'profile');
  assert.equal(p.counterHost, 'profile');
  p.window.location.hash = '#top';
  p.window.history.state = { homeView: 'portfolio' };
  p.window.dispatchEvent(new Event('popstate'));
  assert.equal(p.motions[1].skipped, true);
  assert.equal(p.dataset.homeView, 'portfolio');
  p.window.location.hash = '';
  p.window.history.state = { homeView: 'profile' };
  p.window.dispatchEvent(new Event('hashchange'));
  assert.equal(p.dataset.homeView, 'profile');
  assert.deepEqual(p.visits, ['#top', '#profile']);
  p.controller.destroy();
  p.click(0);
  assert.equal(p.motions.length, 2);
  assert.equal(p.dataset.homeView, undefined);
});

test('section links from other pages are routed to the plain profile, including copied portfolio URLs', () => {
  for (const [hash, destination] of [['#work', 'profile-projects'], ['#contact', 'profile-contact'],
    ['#about', 'profile'], ['#writing', 'profile-writing'], ['#top'], ['#hero-title'], ['#skills'], ['#portfolio-toggle']]) {
    const p = preview(hash);
    assert.equal(p.dataset.homeView, 'profile', hash);
    assert.equal(p.destination, destination);
    assert.deepEqual(p.visits, []);
    p.controller.destroy();
  }
});

test('a click on the fallback before the bundle arrives is honored only on entry', () => {
  const p = preview('', null, true);
  assert.equal(p.dataset.homeView, 'portfolio');
  p.dataset.motion = 'reduced';
  p.click(1);
  p.window.history.state = null;
  p.window.location.hash = '#contact';
  p.window.dispatchEvent(new Event('hashchange'));
  assert.equal(p.dataset.homeView, 'profile');
  assert.equal(p.destination, 'profile-contact');
  p.controller.destroy();
});

test('only after opting in do native fragment changes and reloads retain the portfolio', () => {
  const p = preview();
  p.dataset.motion = 'reduced';
  p.click(0);
  p.window.history.state = null;
  p.window.location.hash = p.window.location.href = '#work';
  p.window.dispatchEvent(new Event('hashchange'));
  assert.equal(p.dataset.homeView, 'portfolio');
  assert.equal(p.destination, undefined);
  const restored = preview('#work', p.window.history.state);
  assert.equal(restored.dataset.homeView, 'portfolio');
  restored.controller.destroy();
  p.controller.destroy();
});

test('motion fallbacks preserve navigation after an explicit switch', () => {
  for (const setup of [
    p => { p.dataset.layout = 'reader'; },
    p => { p.dataset.motion = 'reduced'; },
    p => { p.window.navigator.connection.saveData = true; },
    p => { p.window.navigator.deviceMemory = 4; },
    p => { delete p.document.startViewTransition; },
    p => { p.document.startViewTransition = () => { throw new Error('Snapshot unavailable'); }; }
  ]) {
    const p = preview('#work');
    assert.equal(p.dataset.homeView, 'profile');
    setup(p);
    p.click(0);
    assert.equal(p.dataset.homeView, 'portfolio');
    p.click(1);
    assert.equal(p.focus, 'profile');
    assert.equal(p.dataset.switching, undefined);
    assert.equal(p.motions.length, 0);
    p.controller.destroy();
  }
});

test('motion changes still commit the switch, while cleanup cancels pending work', async () => {
  const p = preview();
  p.click(0);
  p.dataset.motion = 'reduced';
  p.document.dispatchEvent(new Event('display-preferences:change'));
  await Promise.resolve();
  assert.equal(p.motions[0].skipped, true);
  assert.equal(p.dataset.homeView, 'portfolio');
  p.dataset.motion = 'full';
  p.click(1);
  p.controller.destroy();
  await Promise.resolve();
  assert.deepEqual(p.visits, ['#top']);
  assert.equal(p.dataset.switching, undefined);
});
