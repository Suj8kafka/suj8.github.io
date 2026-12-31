import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pagePath = resolve(root, 'versions/index.html');
const startMarker = '      <!-- commit-history:start -->';
const endMarker = '      <!-- commit-history:end -->';
const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const escapeHtml = value => value.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

function readCommits() {
  const log = execFileSync('git', ['log', '--format=%H%x09%ad%x09%s', '--date=short'], {
    cwd: root,
    encoding: 'utf8'
  }).trim();
  if (!log) return [];

  return log.split(/\r?\n/).map(line => {
    const [hash, date, ...subjectParts] = line.split('\t');
    if (!/^[a-f0-9]{40}$/.test(hash) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !subjectParts.length) {
      throw new Error(`Invalid commit record: ${line}`);
    }

    const diff = execFileSync('git', ['show', '--format=%B', '--numstat', '--no-renames', hash], {
      cwd: root,
      encoding: 'utf8'
    });
    const lines = diff.split(/\r?\n/);
    const firstStat = lines.findIndex(item => /^(?:\d+|-)\t(?:\d+|-)\t/.test(item));
    const body = lines.slice(1, firstStat < 0 ? lines.length : firstStat).join('\n').trim();
    const files = (firstStat < 0 ? [] : lines.slice(firstStat))
      .filter(item => /^(?:\d+|-)\t(?:\d+|-)\t/.test(item))
      .map(item => {
        const [added, removed, ...name] = item.split('\t');
        return { added, removed, name: name.join('\t') };
      });

    return { hash, date, subject: subjectParts.join('\t'), body, files };
  });
}

export function renderCommitHistory(commits) {
  const groups = new Map();
  for (const commit of commits) {
    const monthKey = commit.date.slice(0, 7);
    if (!groups.has(monthKey)) groups.set(monthKey, []);
    groups.get(monthKey).push(commit);
  }

  return [...groups].map(([monthKey, entries]) => {
    const [year, month] = monthKey.split('-');
    const rows = entries.map(commit => {
      const [, , day] = commit.date.split('-');
      const displayDate = `${months[Number(month) - 1].slice(0, 3)} ${Number(day)}, ${year}`;
      const added = commit.files.reduce((sum, file) => sum + (/^\d+$/.test(file.added) ? Number(file.added) : 0), 0);
      const removed = commit.files.reduce((sum, file) => sum + (/^\d+$/.test(file.removed) ? Number(file.removed) : 0), 0);
      const binary = commit.files.filter(file => file.added === '-' || file.removed === '-').length;
      const fileCount = commit.files.length;
      const summary = `${fileCount} ${fileCount === 1 ? 'file' : 'files'} changed; +${added} / -${removed} lines${binary
        ? `; ${binary} binary ${binary === 1 ? 'file' : 'files'}` : ''}`;
      const body = commit.body
        ? `\n                <p class="commit-body">${escapeHtml(commit.body).replace(/\r?\n/g, '<br>')}</p>`
        : '';
      const files = commit.files.length
        ? `\n                <ul class="commit-files">\n${commit.files.map(file => {
          const changes = file.added === '-' || file.removed === '-'
            ? 'binary change' : `+${file.added} / -${file.removed}`;
          return `                  <li><code>${escapeHtml(file.name)}</code><span class="commit-file-changes">${changes}</span></li>`;
        }).join('\n')}\n                </ul>`
        : '\n                <p class="commit-body">No changed-file summary is available for this commit.</p>';

      return `          <li class="commit-row">\n            <details class="commit-details">\n              <summary><span class="commit-message">${escapeHtml(commit.subject)}</span><time class="commit-date" datetime="${commit.date}">${displayDate}</time><code class="commit-hash">${commit.hash.slice(0, 7)}</code></summary>\n              <div class="commit-expanded">\n                <p class="commit-change-summary">${summary}</p>${body}${files}\n              </div>\n            </details>\n          </li>`;
    }).join('\n');

    return `      <section class="commit-month" aria-labelledby="commits-${monthKey}">\n        <h2 id="commits-${monthKey}">${months[Number(month) - 1]} ${year}</h2>\n        <ol class="commit-list">\n${rows}\n        </ol>\n      </section>`;
  }).join('\n');
}

function updateHistoryPage() {
  const template = readFileSync(pagePath, 'utf8');
  const start = template.indexOf(startMarker);
  const end = template.indexOf(endMarker);
  if (start < 0 || end < start) throw new Error('Commit-history markers are missing or out of order.');

  const contentStart = template.indexOf('\n', start) + 1;
  const generated = renderCommitHistory(readCommits());
  const updated = `${template.slice(0, contentStart)}${generated}\n${template.slice(end)}`;
  writeFileSync(pagePath, updated, 'utf8');
  console.log(`Updated ${pagePath} with ${[...generated.matchAll(/<details class="commit-details">/g)].length} commits.`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) updateHistoryPage();
