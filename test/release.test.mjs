import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { isNew, notesFor } from '../scripts/release.mjs';

const root = new URL('../', import.meta.url);

test('a version is released once and never goes backwards', () => {
    const tags = ['v0.1.0', 'v0.9.0', 'v0.10.0', 'nightly'];
    assert.equal(isNew('0.10.0', tags), false);
    assert.equal(isNew('0.1.0', tags), false);
    assert.equal(isNew('0.10.1', tags), true);
    assert.equal(isNew('0.1.0', []), true);
    assert.throws(() => isNew('0.9.5', tags), /lower than the released 0\.10\.0/);
    assert.throws(() => isNew('1.2.3-beta', tags), /MAJOR\.MINOR\.PATCH/);
});

test('release notes come from the matching part of the changelog, without its line wraps', async () => {
    const log = '# Changelog\n\n## 0.10.0\n\nTen.\n\n- a long\n  line\n- more\n  - inner\n\n## 0.1.0\n\n- one\n';
    assert.equal(notesFor(log, '0.10.0'), 'Ten.\n\n- a long line\n- more\n  - inner');
    assert.equal(notesFor(log, '0.1.0'), '- one');
    assert.throws(() => notesFor(log, '0.2.0'), /no notes/);
    const { version } = JSON.parse(await readFile(new URL('package.json', root), 'utf8'));
    assert.ok(notesFor(await readFile(new URL('CHANGELOG.md', root), 'utf8'), version));
});

// CI runs the script on Linux. Stand-ins for git, npm and gh show what it would do, without doing it.
test('the script publishes a new version once, with the files it is given', { skip: process.platform === 'win32' }, async context => {
    const folder = await mkdtemp(join(tmpdir(), 'crosspostrophe-release-'));
    context.after(() => rm(folder, { recursive: true, force: true }));
    const { version } = JSON.parse(await readFile(new URL('package.json', root), 'utf8'));
    const release = async ({ tag, onNpm }) => {
        await writeFile(join(folder, 'calls'), '');
        const tool = async (name, answers) => {
            await writeFile(join(folder, name), `#!/bin/sh\necho ${name} "$@" | head -1 >> '${join(folder, 'calls')}'\ncase "$1" in\n${answers}\nesac\n`);
            await chmod(join(folder, name), 0o755);
        };
        await tool('git', `ls-remote) printf 'aaa\\trefs/tags/v0.0.1\\nbbb\\trefs/tags/${tag}\\n';;\nrev-parse) echo abc123;;`);
        await tool('npm', onNpm ? `view) echo '${JSON.stringify(onNpm)}';;` : `view) echo '{"error":{"code":"E404"}}'; exit 1;;`);
        await tool('gh', '*) echo done;;');
        execFileSync(process.execPath, [fileURLToPath(new URL('scripts/release.mjs', root)), 'release'], { stdio: 'pipe', env: { ...process.env, PATH: folder + ':' + process.env.PATH } });
        return (await readFile(join(folder, 'calls'), 'utf8')).split('\n').filter(line => /^npm publish|^gh/.test(line));
    };
    const github = new RegExp(`^gh release create v${version} release/crosspostrophe-${version}.tgz release/crosspostrophe-page.zip --target abc123 `);
    const first = await release({ tag: 'v0.0.2', onNpm: ['0.0.2'] });
    assert.equal(first[0], `npm publish ./release/crosspostrophe-${version}.tgz --access public`);
    assert.match(first[1], github);
    const again = await release({ tag: 'v0.0.2', onNpm: ['0.0.2', version] });
    assert.equal(again.length, 1);
    assert.match(again[0], github);
    assert.deepEqual(await release({ tag: 'v' + version, onNpm: [version] }), []);
    // The first version needs its owner. Nothing may reach GitHub before npm has it.
    await assert.rejects(release({ tag: 'v0.0.2', onNpm: null }), /is not on npm yet/);
    assert.doesNotMatch(await readFile(join(folder, 'calls'), 'utf8'), /^gh/m);
});
