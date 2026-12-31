// Tells Bing, Yandex and the engines that share their news which pages changed. CI runs it in two steps around a deployment.
// Usage: node scripts/indexnow.mjs changed <folder>, which prints the changed addresses as JSON, then
//        node scripts/indexnow.mjs announce '<that JSON>'
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { HOME, INDEXNOW_KEY } from './build-site.mjs';

// Sent to each directly: the shared address at indexnow.org passes news on later.
const ENGINES = ['https://www.bing.com/indexnow', 'https://yandex.com/indexnow'];

export const addressesIn = sitemap => [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);

/** The pages of the built site whose text differs from what is online. A page that can't be read counts as changed. */
export async function findChanged(folder, load = fetch) {
    const addresses = addressesIn(await readFile(join(folder, 'sitemap.xml'), 'utf8'));
    const checks = await Promise.all(addresses.map(async address => {
        const built = await readFile(join(folder, new URL(address).pathname, 'index.html'), 'utf8');
        const online = await load(address, { signal: AbortSignal.timeout(20_000) }).then(response => response.ok ? response.text() : null, () => null);
        return online !== built;
    }));
    return addresses.filter((_, index) => checks[index]);
}

/** Resolves to the engines that refused, each with its reason. */
export async function announce(urlList, load = fetch) {
    if (!urlList.length) return [];
    const body = JSON.stringify({ host: new URL(HOME).host, key: INDEXNOW_KEY, urlList });
    const answers = await Promise.all(ENGINES.map(engine => load(engine, { method: 'POST', headers: { 'content-type': 'application/json; charset=utf-8' }, body, signal: AbortSignal.timeout(20_000) })
        .then(response => response.ok ? null : `${engine} answered ${response.status}`, error => `${engine} did not answer: ${error.message}`)));
    return answers.filter(Boolean);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
    const [step, value] = process.argv.slice(2);
    if (step === 'changed') console.log(JSON.stringify(await findChanged(value)));
    else if (step === 'announce') {
        const urls = JSON.parse(value);
        const problems = await announce(urls);
        console.log(urls.length ? `Announced:\n${urls.join('\n')}` : 'No page changed.');
        // The site is online already, and search engines also find changes by themselves. So this warns and does not fail.
        for (const problem of problems) console.log(`::warning title=IndexNow::${problem}`);
    } else throw new Error('Use "changed <folder>" or "announce <JSON>".');
}
