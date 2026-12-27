import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../assets/css/site.css', import.meta.url), 'utf8');
const attrs = text => Object.fromEntries([...text.matchAll(/([\w-]+)="([^"]*)"/g)].map(match => [match[1], match[2]]));

test('skill articles preserve headings and use named native buttons to open their dialog', () => {
  const cards = [...html.matchAll(/(<article class="skill-card\b[^>]*>)([\s\S]*?)<\/article>/g)];
  assert.equal(cards.length, 6);
  for (const [, opening, contents] of cards) {
    assert.equal(attrs(opening).role, undefined);
    assert.equal(attrs(opening).tabindex, undefined);
    const button = attrs(contents.match(/<button\b[^>]*>/)[0]);
    assert.equal(button.type, 'button');
    assert.equal(button['aria-haspopup'], 'dialog');
    assert.match(contents, new RegExp(`<h3 id="${button['aria-labelledby']}">[^<]+</h3>`));
    assert.match(html, new RegExp(`<section[^>]*id="${button['aria-controls']}"[^>]*role="dialog"`));
  }
});

test('company logos use native image alternatives and decorative fallback initials are hidden', () => {
  const logos = [...html.matchAll(/<div class="company-logo"[^>]*>([\s\S]*?)<\/div>/g)];
  assert.equal(logos.length, 4);
  for (const [source, contents] of logos) {
    const wrapper = source.slice(0, source.indexOf('>'));
    assert.equal(wrapper.includes('aria-label'), false);
    const image = attrs(contents.match(/<img\b[^>]*>/)[0]);
    assert.ok(image.alt.length > 5);
    assert.match(contents, /<span aria-hidden="true">/);
  }
});

test('named generic containers have roles that permit accessible names', () => {
  for (const [opening] of html.matchAll(/<div\b[^>]*\baria-label(?:ledby)?="[^"]+"[^>]*>/g)) {
    assert.ok(['group', 'status', 'img', 'progressbar', 'region'].includes(attrs(opening).role), opening);
  }
});

test('the play button name matches its visible label and controls the actual video', () => {
  const [, opening, content] = html.match(/(<button\b[^>]*id="introPlay"[^>]*>)([\s\S]*?)<\/button>/);
  const attributes = attrs(opening);
  const visible = content.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
  assert.equal(visible, 'Play with sound');
  assert.equal(attributes['aria-label'], undefined, 'Use the visible text as the single naming source');
  assert.equal(attributes.type, 'button');
  assert.match(html, new RegExp(`<video\\b[^>]*id="${attributes['aria-controls']}"`));
});

test('project images have useful descriptions while grouped toolkit decorations stay empty', () => {
  const projectImages = [...html.matchAll(/<img\b[^>]*src="assets\/images\/selected-work\/[^>]*>/g)];
  assert.equal(projectImages.length, 5);
  for (const [opening] of projectImages) assert.ok(attrs(opening).alt.length >= 30);
  assert.match(html, /alt="Aama Cure maternity-care illustration/);
  for (const [opening] of html.matchAll(/<img\b[^>]*src="assets\/images\/tool-icons\/[^>]*>/g)) assert.equal(attrs(opening).alt, '');
});

test('every homepage image explicitly declares a meaningful or decorative alternative', () => {
  for (const [opening] of html.matchAll(/<img\b[^>]*>/g)) {
    const image = attrs(opening);
    const source = image.src || image['data-src'];
    assert.equal(typeof image.alt, 'string', `Missing alt: ${image.src}`);
    if (image.alt === '') {
      if (source.startsWith('assets/images/footer/')) {
        assert.match(source, /^assets\/images\/footer\/sujeet-(?:footer-gestures|overhead-walk|figma-action)\.webp\?v=[a-f0-9]+$/);
        assert.equal(image['aria-hidden'], 'true');
        assert.match(image.class, /\bfooter-character-(?:(?:overhead|action)-)?sheet\b/);
      } else assert.match(source, /^assets\/images\/tool-icons\//);
    } else assert.ok(image.alt.trim().length > 5, `Unhelpful alt: ${image.src}`);
  }
  assert.match(html, /class="footer-box-stage decorative-only"[^>]*aria-hidden="true"/);
});

function variables(selector, source = css) {
  const block = source.match(selector)[1];
  return Object.fromEntries([...block.matchAll(/(--[\w-]+):\s*(#[\da-f]{6})/gi)].map(match => [match[1], match[2]]));
}
function luminance(hex) {
  const [r, g, b] = hex.slice(1).match(/../g).map(value => parseInt(value, 16) / 255)
    .map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
  return r * .2126 + g * .7152 + b * .0722;
}
const ratio = (a, b) => (Math.max(luminance(a), luminance(b)) + .05) / (Math.min(luminance(a), luminance(b)) + .05);
function mix(foreground, background, foregroundWeight) {
  const channels = [0, 2, 4].map(index => {
    const front = parseInt(foreground.slice(index + 1, index + 3), 16);
    const back = parseInt(background.slice(index + 1, index + 3), 16);
    return Math.round(front * foregroundWeight + back * (1 - foregroundWeight)).toString(16).padStart(2, '0');
  });
  return '#' + channels.join('');
}

test('profile metadata meets enhanced contrast while body copy and headings retain their hierarchy', () => {
  const source = readFileSync(new URL('../assets/css/profile.css', import.meta.url), 'utf8');
  const light = variables(/:root\s*\{([^}]+)\}/);
  const profile = variables(/html:not\([^)]*data-contrast="high"[^)]*\) \.profile\s*\{([^}]+)\}/, source);
  const original = variables(/\[data-theme="original"\]\s*\{([^}]+)\}/);
  const dark = variables(/\[data-theme="dark"\]\s*\{([^}]+)\}/);
  assert.equal(profile['--profile-body'], '#727272');
  assert.match(source, /--muted: var\(--profile-body\);/);
  assert.ok(ratio(profile['--profile-body'], light['--paper']) >= 4.5);
  const metadata = source.match(/\.profile-meta, \.profile-end, \.profile dt time\s*\{([^}]+)\}/)[1];
  assert.match(metadata, /color: color-mix\(in srgb, var\(--ink\) 82%, var\(--paper\)\);/);
  for (const [ink, paper] of [
    ['#222222', light['--paper']],
    [original['--ink'], original['--paper']],
    [dark['--ink'], dark['--paper']]
  ]) {
    assert.ok(ratio(mix(ink, paper, .82), paper) >= 7, `${ink} on ${paper}`);
  }
  for (const shade of [profile['--ink'], profile['--profile-heading']]) {
    assert.ok(ratio(shade, light['--paper']) >= 7, shade);
  }
  assert.match(source, /html\[data-contrast="high"\] \.profile\s*\{\s*--profile-body: var\(--ink\);/);
  assert.match(source, /html\[data-contrast="high"\] \.profile :is\(\.profile-meta, \.profile-end, dt time\)\s*\{\s*color: var\(--ink\);/);
});

test('small accent text, primary-button hover and play-button colours meet AA contrast in both themes', () => {
  const light = variables(/:root\s*\{([^}]+)\}/);
  const dark = { ...light, ...variables(/\[data-theme="dark"\]\s*\{([^}]+)\}/) };
  for (const theme of [light, dark]) {
    assert.ok(ratio(theme['--accent-text'], theme['--paper']) >= 4.5);
    assert.ok(ratio('#ffffff', theme['--intro-button-bg']) >= 4.5);
  }
});

test('profile link colours have readable contrast across themes and respect high contrast mode', () => {
  const source = readFileSync(new URL('../assets/css/profile.css', import.meta.url), 'utf8');
  const profile = variables(/^\.profile\s*\{([^}]+)\}/m, source);
  const darkProfile = variables(/html\[data-theme="dark"\] \.profile\s*\{([^}]+)\}/, source);
  const action = source.match(/\.profile \.profile-action\s*\{([^}]+)\}/)[1];
  assert.match(action, /background: var\(--ink\);/);
  assert.match(action, /color: var\(--paper\);/);
  for (const theme of [
    variables(/:root\s*\{([^}]+)\}/),
    variables(/\[data-theme="original"\]\s*\{([^}]+)\}/),
    variables(/\[data-theme="dark"\]\s*\{([^}]+)\}/)
  ]) {
    assert.ok(ratio(theme['--paper'], theme['--ink']) >= 4.5, 'CTA text on its button background');
  }
  for (const [theme, link] of [
    [variables(/:root\s*\{([^}]+)\}/), profile['--profile-link']],
    [variables(/\[data-theme="original"\]\s*\{([^}]+)\}/), profile['--profile-link']],
    [variables(/\[data-theme="dark"\]\s*\{([^}]+)\}/), darkProfile['--profile-link']]
  ]) {
    assert.ok(ratio(link, theme['--paper']) >= 4.5, link);
  }
  assert.match(source, /html\[data-contrast="high"\] \.profile a\s*\{\s*color: var\(--accent-text\);/);
});

test('every maintained page starts on a white monochrome canvas', () => {
  const pages = ['../index.html', '../privacy/index.html', '../login/index.html', '../404.html',
    '../blog/index.html', '../blog/archive/index.html', '../blog/carrom-karrom/index.html',
    '../blog/2048-ux-case-study/index.html', '../blog/nakka/index.html', '../blog/2048-dark-mode/index.html',
    '../blog/nepali-festive-counter/index.html', '../blog/the-progress-bar-np/index.html',
    '../blog/bus-reservation-system/index.html'];
  for (const page of pages) {
    const source = readFileSync(new URL(page, import.meta.url), 'utf8');
    assert.match(source, /<meta name="theme-color" content="#ffffff">/, page);
  }
  const error = readFileSync(new URL('../assets/css/error.css', import.meta.url), 'utf8');
  assert.match(error.match(/:root\s*\{([^}]+)\}/)[1], /--paper: #ffffff[\s\S]*--ink: #111111/);
  assert.doesNotMatch(error, /prefers-color-scheme:\s*dark/);
  const admin = readFileSync(new URL('../assets/js/admin-bootstrap.js', import.meta.url), 'utf8');
  assert.match(admin, /let preference = 'mono'/);
});

test('portrait palette changes avoid viewport snapshots and blended overlays', () => {
  const preferences = readFileSync(new URL('../assets/js/display-preferences.js', import.meta.url), 'utf8');
  assert.doesNotMatch(preferences, /startViewTransition/);
  assert.doesNotMatch(css, /::view-transition|mix-blend-mode:\s*color|data-palette-preview/);
  assert.match(css, /body\s*\{[^}]*transition:\s*color \.18s ease-out, background-color \.18s ease-out/);
});

test('monochrome skill cards use light grayscale surfaces with dark readable text', () => {
  const base = css.match(/\[data-theme="mono"\] \.skills \.skill-card\s*\{([^}]+)\}/)[1];
  const dark = css.match(/\[data-theme="mono"\] \.skills \.skill-card\.skill-dark\s*\{([^}]+)\}/)[1];
  assert.match(base, /--skill-fill:\s*#eeeeee/);
  assert.match(base, /--skill-text:\s*#111111/);
  assert.ok(ratio('#111111', '#eeeeee') >= 4.5);
  assert.match(dark, /--skill-fill:\s*#d9d9d9/);
  assert.match(dark, /--skill-text:\s*#111111/);
  assert.ok(ratio('#111111', '#d9d9d9') >= 4.5);
});

test('experience exposes roles as a chronological list with a named native project link', () => {
  const section = html.match(/<section[^>]*id="experience"[\s\S]*?<\/section>/)[0];
  assert.match(section, /<ol[^>]*aria-label="Professional experience, most recent first"/);
  assert.equal([...section.matchAll(/<li\b/g)].length, 4);
  assert.equal([...section.matchAll(/<h3\b/g)].length, 4);
  const link = attrs(section.match(/<a[^>]*class="experience-project-link"[^>]*>/)[0]);
  assert.equal(link.href, 'https://aamacure.com');
  assert.equal(link.target, '_blank');
  assert.match(link.rel, /noreferrer/);
  assert.match(link['aria-label'], /Explore Aama Cure.*opens in a new tab/);
  assert.doesNotMatch(section, /Hover a milestone|<b>|tabindex="0"/);
});

test('public footers use natural lowercase labels without decorative arrows', () => {
  const footerRule = css.match(/\.site-footer\s*\{([^}]+)\}/)[1];
  assert.doesNotMatch(footerRule, /text-transform:\s*uppercase/);
  const pages = ['../index.html', '../privacy/index.html', '../blog/index.html',
    '../blog/archive/index.html', '../blog/carrom-karrom/index.html',
    '../blog/2048-ux-case-study/index.html', '../blog/nakka/index.html',
    '../blog/2048-dark-mode/index.html', '../blog/nepali-festive-counter/index.html',
    '../blog/the-progress-bar-np/index.html', '../blog/bus-reservation-system/index.html'];
  for (const page of pages) {
    const source = readFileSync(new URL(page, import.meta.url), 'utf8');
    const footer = source.match(/<footer\b[\s\S]*?<\/footer>/)?.[0];
    assert.ok(footer, `Missing footer: ${page}`);
    assert.doesNotMatch(footer, /icon-arrow|[↗↑↓→←]/, page);
  }
  assert.match(html, />designed & built with intention</);
  assert.match(html, />privacy & policy</);
  assert.match(html, />Projects &amp; opportunities</);
  assert.match(html, />back to top</);
});
