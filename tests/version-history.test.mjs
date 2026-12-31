import test from 'node:test';
import assert from 'node:assert/strict';
import { renderCommitHistory } from '../scripts/build-version-history.mjs';

test('commit disclosures escape content and show changed files with line counts', () => {
  const html = renderCommitHistory([{
    hash: '0123456789abcdef0123456789abcdef01234567',
    date: '2026-12-31',
    subject: 'Update <main> & navigation',
    body: 'Clarify the page.\nKeep the links accessible.',
    files: [
      { added: '8', removed: '3', name: 'index.html' },
      { added: '-', removed: '-', name: 'assets/images/preview.png' }
    ]
  }]);

  assert.match(html, /<details class="commit-details">/);
  assert.match(html, /Update &lt;main&gt; &amp; navigation/);
  assert.match(html, /Dec 31, 2026/);
  assert.match(html, /2 files changed; \+8 \/ -3 lines; 1 binary file/);
  assert.match(html, /Clarify the page\.<br>Keep the links accessible\./);
  assert.match(html, /<code>index\.html<\/code><span class="commit-file-changes">\+8 \/ -3<\/span>/);
  assert.match(html, /<code>assets\/images\/preview\.png<\/code><span class="commit-file-changes">binary change<\/span>/);
  assert.doesNotMatch(html, /<a\b|github\.com/i);
});
