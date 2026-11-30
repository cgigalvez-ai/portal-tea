import { inflateSync } from 'node:zlib';
/** Read the text/CMaps emitted by jsPDF fixtures; not an untrusted-PDF parser. */
export function pdfText(bytes) {
  const streams = [
    ...bytes.toString('latin1').matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g),
  ].map((m) => {
    try {
      return inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1');
    } catch {
      return m[1];
    }
  });
  const glyphs = new Map();
  for (const stream of streams.filter((s) => s.includes('begincmap'))) {
    for (const m of stream.matchAll(/<([0-9a-f]{4})>\s*<([0-9a-f]{4,})>/gi)) {
      const value = [...m[2].matchAll(/.{4}/g)]
        .map((v) => String.fromCharCode(parseInt(v[0], 16)))
        .join('');
      const key = m[1].toLowerCase();
      if (glyphs.has(key) && glyphs.get(key) !== value)
        throw new Error('Fixture fonts require separate glyph maps.');
      glyphs.set(key, value);
    }
  }
  return streams
    .filter((s) => /\bBT\s+\/F\d+/.test(s))
    .map((stream) =>
      [...stream.matchAll(/<([0-9a-f]+)>\s*Tj|\(((?:\\.|[^\\)])*)\)\s*Tj/gi)]
        .map((m) =>
          m[1]
            ? [...m[1].matchAll(/.{4}/g)].map((g) => glyphs.get(g[0].toLowerCase()) ?? '').join('')
            : m[2].replace(/\\([()\\])/g, '$1'),
        )
        .join('\n'),
    )
    .join('\n');
}
