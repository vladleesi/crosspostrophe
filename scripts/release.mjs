// Publishes the version in package.json to npm and as a GitHub release, once. CI runs it on main after every check has
// passed, with the files those checks built. npm trusts that workflow, so there is no token.
// Usage: node scripts/release.mjs <folder with the release files>
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

function parse(version) {
    const match = SEMVER.exec(version);
    if (!match) throw new Error(`"${version}" is not a MAJOR.MINOR.PATCH version.`);
    return match.slice(1).map(Number);
}
const compare = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

/** False when `version` is tagged already. A version below the newest tag is an error. */
export function isNew(version, tags) {
    const wanted = parse(version);
    const released = tags.filter(tag => tag[0] === 'v' && SEMVER.test(tag.slice(1))).map(tag => parse(tag.slice(1))).sort(compare);
    if (released.some(other => compare(other, wanted) === 0)) return false;
    if (released.length && compare(wanted, released.at(-1)) < 0) throw new Error(`${version} is lower than the released ${released.at(-1).join('.')}.`);
    return true;
}

/** The changelog's text for a version. GitHub shows every line end in it, so wrapped lines are joined. */
export function notesFor(changelog, version) {
    const section = changelog.split(/^## /m).slice(1).find(part => part.split(/\s/, 1)[0] === version);
    const notes = section?.slice(section.indexOf('\n') + 1).trim();
    if (!notes) throw new Error(`CHANGELOG.md has no notes for ${version}.`);
    return notes.replace(/(\S)\n {2}(?=[^\s-])/g, '$1 ');
}

function versionsOnNpm(run, name) {
    try { return [].concat(JSON.parse(run('npm', 'view', name, 'versions', '--json'))); } catch (error) {
        if (!String(error.stdout).includes('E404')) throw error;
        throw new Error(`${name} is not on npm yet. npm trusts a workflow only for a package that exists, so its owner publishes the first version by hand. Then run this job again.`);
    }
}

async function main(folder) {
    if (!folder) throw new Error('Name the folder with the release files.');
    const run = (command, ...args) => execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
    const read = name => readFile(new URL(`../${name}`, import.meta.url), 'utf8');
    const { name, version } = JSON.parse(await read('package.json'));
    const notes = notesFor(await read('CHANGELOG.md'), version);
    const tags = run('git', 'ls-remote', '--tags', '--refs', 'origin').split('\n').filter(Boolean).map(line => line.split('refs/tags/')[1]);
    if (!isNew(version, tags)) return console.log(`v${version} is already released.`);

    const archive = join(folder, `${name}-${version}.tgz`);
    // npm goes first and may already have the version, so a release that failed half-way can run again.
    const published = versionsOnNpm(run, name);
    if (!published.includes(version)) console.log(run('npm', 'publish', `./${archive}`, '--access', 'public'));
    console.log(run('gh', 'release', 'create', `v${version}`, archive, join(folder, `${name}-page.zip`), '--target', run('git', 'rev-parse', 'HEAD'), '--title', version, '--notes', notes));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
    main(process.argv[2]).catch(error => { console.error(`release: ${error.message}`); process.exitCode = 1; });
}
