import { lookup } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { BlockList, isIP } from 'node:net';
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib';

const MAX_REDIRECTS = 5;
const TIMEOUT = 12_000;
const MAX_TEXT = 5 * 1024 * 1024;
const MAX_IMAGE = 20 * 1024 * 1024;

// Addresses that are not on the public internet. Reading them for a visitor would open the server's own network.
const PRIVATE = new BlockList();
for (const [network, prefix] of [
    ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24],
    ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3],
]) PRIVATE.addSubnet(network, prefix, 'ipv4');
// Of IPv6 only the public range 2000::/3 is allowed, without the parts that wrap an IPv4 address or are for documents.
const PUBLIC_V6 = new BlockList();
PUBLIC_V6.addSubnet('2000::', 3, 'ipv6');
const WRAPPED_V6 = new BlockList();
for (const [network, prefix] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]]) WRAPPED_V6.addSubnet(network, prefix, 'ipv6');

export function isPublicAddress(address) {
    if (isIP(address) === 4) return !PRIVATE.check(address, 'ipv4');
    return isIP(address) === 6 && PUBLIC_V6.check(address, 'ipv6') && !WRAPPED_V6.check(address, 'ipv6');
}

export class LinkError extends Error {
    constructor(status, message) { super(message); this.status = status; }
}

// The connection uses the very addresses checked here, so a name cannot change its answer in between.
const publicLookup = (hostname, options, done) => lookup(hostname, { ...options, all: true }, (error, found) => {
    if (error) return done(error);
    if (!found.length || !found.every(({ address }) => isPublicAddress(address))) return done(new LinkError(403, 'This address is not on the public internet.'));
    return options.all ? done(null, found) : done(null, found[0].address, found[0].family);
});

const LOOPBACK = /^(?:localhost|127(?:\.\d+){3}|\[::1\])$/;

function checked(url, allowLocal) {
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) throw new LinkError(400, 'Only plain http and https links work.');
    if (allowLocal && LOOPBACK.test(url.hostname)) return { local: true };
    if (url.port) throw new LinkError(403, 'Links with a port are not read.');
    // A written-out IP address never reaches the lookup, so it is checked here.
    const literal = url.hostname.replace(/^\[|\]$/g, '');
    if (isIP(literal) && !isPublicAddress(literal)) throw new LinkError(403, 'This address is not on the public internet.');
    return { local: false };
}

function request(url, local, signal) {
    return new Promise((resolve, reject) => {
        const client = url.protocol === 'https:' ? https : http;
        client.get(url, {
            signal, agent: false, ...(local ? {} : { lookup: publicLookup }),
            headers: { 'user-agent': 'crosspostrophe', accept: 'text/html,text/markdown,text/plain,application/json;q=0.9,image/*;q=0.8', 'accept-encoding': 'br, gzip, deflate' },
        }, resolve).on('error', reject);
    });
}

async function bodyOf(response, limit) {
    const unpack = { br: createBrotliDecompress, gzip: createGunzip, deflate: createInflate }[response.headers['content-encoding']];
    const stream = unpack ? response.pipe(unpack()) : response;
    // Without this an aborted download would leave the unpacking stream waiting.
    if (unpack) response.on('error', error => stream.destroy(error));
    const chunks = [];
    let size = 0;
    for await (const chunk of stream) {
        size += chunk.length;
        if (size > limit) { response.destroy(); throw new LinkError(413, 'This file is too large.'); }
        chunks.push(chunk);
    }
    return Buffer.concat(chunks);
}

/**
 * Reads a public web page, text file or image. Resolves to its bytes, type and final address after redirects.
 * Throws a LinkError with an HTTP status. `allowLocal` also permits pages on this computer.
 */
export async function readLink(address, { allowLocal = false } = {}) {
    let url;
    try { url = new URL(address); } catch { throw new LinkError(400, 'This is not a link.'); }
    const signal = AbortSignal.timeout(TIMEOUT);
    try {
        for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
            const { local } = checked(url, allowLocal);
            const response = await request(url, local, signal);
            const { statusCode: status, headers } = response;
            if (status >= 300 && status < 400 && headers.location) {
                response.destroy();
                url = new URL(headers.location, url);
                continue;
            }
            if (status !== 200) { response.destroy(); throw new LinkError(502, `The site answered with status ${status}.`); }
            const type = (headers['content-type'] || 'text/plain').toLowerCase();
            const isImage = type.startsWith('image/');
            if (!isImage && !/^(?:text\/|application\/(?:xhtml\+xml|json))/.test(type)) { response.destroy(); throw new LinkError(415, 'This link is not a page, a text file or an image.'); }
            return { body: await bodyOf(response, isImage ? MAX_IMAGE : MAX_TEXT), type, isImage, url: url.href };
        }
    } catch (error) {
        if (error instanceof LinkError) throw error;
        if (error.cause instanceof LinkError) throw error.cause;
        throw new LinkError(502, signal.aborted ? 'The site took too long to answer.' : 'The site could not be reached.');
    }
    throw new LinkError(502, 'The link redirects too many times.');
}
