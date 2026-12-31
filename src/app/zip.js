const TABLE = Uint32Array.from({ length: 256 }, (_, index) => {
    let value = index;
    for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    return value;
});
function crc32(bytes) {
    let value = ~0;
    for (const byte of bytes) value = TABLE[(value ^ byte) & 255] ^ (value >>> 8);
    return ~value >>> 0;
}

/**
 * Packs files into a .zip without compressing them. Images are compressed already, and the text beside them is small.
 * `files` holds names and bytes, and a name may have folders.
 */
export function zip(files, date = new Date()) {
    const encoder = new TextEncoder();
    const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
    const day = ((Math.max(1980, date.getFullYear()) - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
    const parts = [];
    const index = [];
    let offset = 0;
    let indexSize = 0;
    for (const { name, bytes } of files) {
        const path = encoder.encode(name);
        // Shared by the header before each file and the entry in the index: version, UTF-8 names, stored, time, sums, sizes.
        const common = new DataView(new ArrayBuffer(26));
        [[0, 20], [2, 0x0800], [4, 0], [6, time], [8, day], [22, path.length], [24, 0]].forEach(([at, value]) => common.setUint16(at, value, true));
        [[10, crc32(bytes)], [14, bytes.length], [18, bytes.length]].forEach(([at, value]) => common.setUint32(at, value, true));
        parts.push(Uint8Array.of(0x50, 0x4b, 3, 4), new Uint8Array(common.buffer), path, bytes);
        const tail = new DataView(new ArrayBuffer(14));
        tail.setUint32(10, offset, true);
        index.push(Uint8Array.of(0x50, 0x4b, 1, 2, 20, 0), new Uint8Array(common.buffer), new Uint8Array(tail.buffer), path);
        offset += 30 + path.length + bytes.length;
        indexSize += 46 + path.length;
    }
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, files.length, true);
    end.setUint16(10, files.length, true);
    end.setUint32(12, indexSize, true);
    end.setUint32(16, offset, true);
    return new Blob([...parts, ...index, new Uint8Array(end.buffer)], { type: 'application/zip' });
}
