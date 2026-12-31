// The converter works on a browser's document. jsdom brings the same one to Node, without scripts and without a network.
import { JSDOM } from 'jsdom';

const { window } = new JSDOM('');
for (const name of ['document', 'DOMParser', 'Node', 'NodeFilter']) globalThis[name] = window[name];
