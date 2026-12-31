import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as zlib from 'node:zlib';
import { zip } from '../src/app/zip.js';

test('writes an archive that its own index describes', async () => {
    const files = [{ name: 'post.md', bytes: new TextEncoder().encode('# Zażółć') }, { name: 'images/ü.png', bytes: Uint8Array.from({ length: 700 }, (_, index) => index % 251) }, { name: 'empty.txt', bytes: new Uint8Array() }];
    const data = Buffer.from(await zip(files, new Date(2026, 11, 31, 13, 5, 8)).arrayBuffer());
    const end = data.length - 22;
    assert.equal(data.readUInt32LE(end), 0x06054b50);
    assert.equal(data.readUInt16LE(end + 10), files.length);
    assert.equal(data.readUInt32LE(end + 12) + data.readUInt32LE(end + 16), end);
    let at = data.readUInt32LE(end + 16);
    for (const { name, bytes } of files) {
        assert.equal(data.readUInt32LE(at), 0x02014b50);
        assert.equal(data.readUInt16LE(at + 8), 0x0800, 'names are UTF-8');
        assert.equal(data.readUInt16LE(at + 12), (13 << 11) | (5 << 5) | 4);
        assert.equal(data.readUInt16LE(at + 14), (46 << 9) | (12 << 5) | 31);
        const nameLength = data.readUInt16LE(at + 28);
        assert.equal(data.toString('utf8', at + 46, at + 46 + nameLength), name);
        const start = data.readUInt32LE(at + 42);
        assert.equal(data.readUInt32LE(start), 0x04034b50);
        const content = data.subarray(start + 30 + nameLength, start + 30 + nameLength + bytes.length);
        assert.deepEqual(new Uint8Array(content), bytes);
        // Node 20.12 has no crc32 of its own to compare with.
        if (zlib.crc32) assert.equal(data.readUInt32LE(at + 16), zlib.crc32(content));
        assert.equal(data.readUInt32LE(start + 14), data.readUInt32LE(at + 16));
        at += 46 + nameLength;
    }
});
