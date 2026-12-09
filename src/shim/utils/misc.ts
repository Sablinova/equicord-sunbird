/**
 * Pure-JS QuickJS-safe helpers (no browser `setTimeout`, `atob`, or `TextDecoder`).
 */
export function sleep(ms: number): Promise<void> {
    return phoenix.sleep(ms);
}

const B64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/**
 * Decodes a Base64 string into UTF-8 text, returning `null` if invalid Base64 or invalid UTF-8.
 */
export function decodeBase64Utf8(input: string): string | null {
    const clean = input.replace(/\s+/g, "");
    if (!clean || clean.length % 4 !== 0) return null;

    const bytes: number[] = [];
    for (let i = 0; i < clean.length; i += 4) {
        const c1 = B64_ALPHABET.indexOf(clean[i]);
        const c2 = B64_ALPHABET.indexOf(clean[i + 1]);
        const p3 = clean[i + 2] === "=";
        const p4 = clean[i + 3] === "=";
        const c3 = p3 ? 0 : B64_ALPHABET.indexOf(clean[i + 2]);
        const c4 = p4 ? 0 : B64_ALPHABET.indexOf(clean[i + 3]);
        if (c1 < 0 || c2 < 0 || (!p3 && c3 < 0) || (!p4 && c4 < 0)) return null;

        const triple = (c1 << 18) | (c2 << 12) | (c3 << 6) | c4;
        bytes.push((triple >> 16) & 0xff);
        if (!p3) bytes.push((triple >> 8) & 0xff);
        if (!p4) bytes.push(triple & 0xff);
    }

    // Strict UTF-8 validation and decoding
    let out = "";
    for (let i = 0; i < bytes.length; ) {
        const b0 = bytes[i];
        if (b0 <= 0x7f) {
            out += String.fromCharCode(b0);
            i += 1;
        } else if ((b0 & 0xe0) === 0xc0 && i + 1 < bytes.length) {
            const b1 = bytes[i + 1];
            if ((b1 & 0xc0) !== 0x80) return null;
            const cp = ((b0 & 0x1f) << 6) | (b1 & 0x3f);
            if (cp < 0x80) return null;
            out += String.fromCharCode(cp);
            i += 2;
        } else if ((b0 & 0xf0) === 0xe0 && i + 2 < bytes.length) {
            const b1 = bytes[i + 1];
            const b2 = bytes[i + 2];
            if ((b1 & 0xc0) !== 0x80 || (b2 & 0xc0) !== 0x80) return null;
            const cp = ((b0 & 0x0f) << 12) | ((b1 & 0x3f) << 6) | (b2 & 0x3f);
            if (cp < 0x800 || (cp >= 0xd800 && cp <= 0xdfff)) return null;
            out += String.fromCharCode(cp);
            i += 3;
        } else if ((b0 & 0xf8) === 0xf0 && i + 3 < bytes.length) {
            const b1 = bytes[i + 1];
            const b2 = bytes[i + 2];
            const b3 = bytes[i + 3];
            if ((b1 & 0xc0) !== 0x80 || (b2 & 0xc0) !== 0x80 || (b3 & 0xc0) !== 0x80) return null;
            const cp =
                ((b0 & 0x07) << 18) | ((b1 & 0x3f) << 12) | ((b2 & 0x3f) << 6) | (b3 & 0x3f);
            if (cp < 0x10000 || cp > 0x10ffff) return null;
            out += String.fromCodePoint(cp);
            i += 4;
        } else {
            return null;
        }
    }

    return out;
}
