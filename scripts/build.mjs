// Packs src/app into dist/: one page with its style and script inside, an icon, a manifest and the offline worker.
// build-site.mjs adds the guides and makes crosspostrophe.com of it in dist-site/.
// Packs src/mcp with its libraries into dist-mcp/, so the package has nothing to install.
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build, transform } from 'esbuild';
import { buildSite } from './build-site.mjs';

const app = new URL('../src/app/', import.meta.url);
const dist = new URL('../dist/', import.meta.url);
const target = ['chrome111', 'firefox115', 'safari16.4'];
const read = name => readFile(new URL(name, app), 'utf8');
const hash = text => `'sha256-${createHash('sha256').update(text).digest('base64')}'`;

const pack = name => build({ entryPoints: [fileURLToPath(new URL(name, app))], bundle: true, minify: true, format: 'iife', target, charset: 'utf8', legalComments: 'none', write: false });
const [script, theme, guideScript] = await Promise.all(['main.js', 'theme.js', '../site/guide.js'].map(async name => (await pack(name)).outputFiles[0].text.trim().replaceAll('</script', '<\\/script')));
const style = (await transform(await read('app.css'), { loader: 'css', minify: true, target, charset: 'utf8' })).code.trim();
const policy = [
    "default-src 'none'", `script-src ${hash(theme)} ${hash(script)}`, `style-src ${hash(style)}`, "img-src 'self' http: https: blob: data:", "connect-src 'self' http: https:",
    "manifest-src 'self'", "worker-src 'self'", "base-uri 'none'", "form-action 'none'",
].join('; ');
const html = (await read('index.html')).replace(/\n\s*/g, '\n')
    .replace('%POLICY%', () => policy).replace('/*STYLE*/', () => style).replace('/*SCRIPT*/', () => script).replace('/*THEME*/', () => theme);
const license = async (name, file) => `${name}\n\n${(await readFile(new URL(file, import.meta.url), 'utf8')).trim()}\n`;
const files = {
    'index.html': html, 'licenses.txt': [await license('crosspostrophe', '../LICENSE'), await license('marked, which reads the Markdown', '../node_modules/marked/LICENSE'),
        'The GitHub mark is from Octicons, https://github.com/primer/octicons, MIT License, Copyright (c) 2026 GitHub Inc.\nThe mark is a trademark of GitHub and links to this project there.\n'].join('\n---\n\n'),
    'icon.svg': await read('icon.svg'), 'manifest.webmanifest': JSON.stringify(JSON.parse(await read('manifest.webmanifest'))),
};
const version = createHash('sha256').update(Object.values(files).join('\n')).digest('hex').slice(0, 12);
files['sw.js'] = (await read('sw.js')).replace('%VERSION%', version);

async function write(folder, content) {
    await rm(folder, { recursive: true, force: true });
    await mkdir(folder, { recursive: true });
    await Promise.all(Object.entries(content).map(([name, text]) => writeFile(new URL(name, folder), text)));
}
await write(dist, files);
await buildSite({ theme, script: guideScript, transformStyle: async css => (await transform(css, { loader: 'css', minify: true, target, charset: 'utf8' })).code.trim() });
console.log(`Built dist/ (${version}): the page is ${(gzipSync(html, { level: 9 }).length / 1024).toFixed(1)} KB compressed.`);

const root = fileURLToPath(new URL('../', import.meta.url));
const packed = await build({
    absWorkingDir: root, entryPoints: ['src/mcp/main.js'], bundle: true, minify: true, platform: 'node', target: 'node22', format: 'esm', charset: 'utf8', legalComments: 'none', write: false, metafile: true,
    // Some of the libraries are CommonJS and load Node's own modules with require.
    banner: { js: "import { createRequire } from 'node:module';\nconst require = createRequire(import.meta.url);" },
});
/** The license of every package that went into the file. One without a license text stops the build. */
async function licensesOf(inputs) {
    const packages = new Set(Object.keys(inputs).map(file => /^.*node_modules\/(?:@[^/]+\/)?[^/]+(?=\/)/.exec(file)?.[0]).filter(Boolean));
    return Promise.all([...packages].sort().map(async path => {
        const folder = new URL(`../${path}/`, import.meta.url);
        const { name, version, license: kind } = JSON.parse(await readFile(new URL('package.json', folder), 'utf8'));
        const own = (await readdir(folder)).filter(file => /^(?:licen[cs]e|copying|notice)/i.test(file)).sort().map(file => new URL(file, folder));
        // Some packages leave their license in their repository. A copy of it is kept here.
        const kept = new URL(`licenses/${name.replace('/', '-')}.txt`, import.meta.url);
        const texts = await Promise.all((own.length ? own : [kept]).map(file => readFile(file, 'utf8'))).catch(() => { throw new Error(`${name} has no license file. Add the one from its repository as ${fileURLToPath(kept)}.`); });
        return [`${name} ${version} (${kind})`, ...texts.map(text => text.trim())].join('\n\n') + '\n';
    }));
}
await write(new URL('../dist-mcp/', import.meta.url), {
    'server.mjs': packed.outputFiles[0].text,
    // jsdom asks where this file is as it loads. It is for synchronous requests of a page's scripts, which never run here.
    'xhr-sync-worker.js': '',
    'licenses.txt': [await license('crosspostrophe', '../LICENSE'), ...await licensesOf(packed.metafile.inputs)].join('\n---\n\n'),
});
console.log(`Built dist-mcp/: the server is ${(gzipSync(packed.outputFiles[0].contents, { level: 9 }).length / 1024 / 1024).toFixed(1)} MB compressed.`);
