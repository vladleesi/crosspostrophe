import { randomBytes } from 'node:crypto';
import { createApp } from '../server/server.mjs';

const KEPT = 20;

/**
 * Shows articles in the page on this computer, because Medium takes only what a person copies there. Returns a function that
 * takes an article and resolves to its link. Only this computer reaches the server, and only somebody with the link gets the
 * article: its long random name is in the part of the address that browsers never send. Articles stay in memory, the newest
 * twenty, until this process ends.
 */
export function createPages({ directory, links, localLinks }) {
    const articles = new Map();
    let address = null;
    async function start() {
        const server = await createApp({ directory, links, localLinks, articles, offline: false });
        // The assistant decides how long this process lives. An open page must not keep it.
        server.unref();
        server.on('connection', socket => socket.unref());
        return new Promise((resolve, reject) => {
            server.once('error', reject);
            // A free port of its own, so several assistants can run side by side.
            server.listen(0, '127.0.0.1', () => resolve(`http://localhost:${server.address().port}`));
        });
    }
    return async ({ text, about, files = new Map(), to }) => {
        address ||= start();
        const home = await address.catch(error => { address = null; throw error; });
        const packed = await Promise.all([...files].map(async ([name, file]) => [name, file.type, Buffer.from(await file.arrayBuffer()).toString('base64')]));
        const id = randomBytes(24).toString('base64url');
        articles.set(id, JSON.stringify({ text, about, files: packed, to }));
        if (articles.size > KEPT) articles.delete(articles.keys().next().value);
        return `${home}/#article=${id}`;
    };
}
