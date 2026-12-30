/**
 * Zero-dependency streaming ZIP (STORE / method 0) writer for Cloudflare Workers and Node.js.
 * Uses data descriptors (general purpose bit 3) + UTF-8 flag (bit 11) so each file can be
 * streamed in O(1) memory without buffering the entire archive.
 */

export interface ZipStreamEntry {
  name: string;
  body: ReadableStream<Uint8Array> | AsyncIterable<Uint8Array> | Uint8Array;
  lastModified?: Date;
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function updateCrc32(crc: number, chunk: Uint8Array): number {
  let c = crc ^ 0xffffffff;
  for (let i = 0; i < chunk.length; i++) {
    c = CRC32_TABLE[(c ^ chunk[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function toDosTimeDate(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, Math.min(2107, date.getUTCFullYear()));
  const month = date.getUTCMonth() + 1;
  const day = date.getUTCDate();
  const hours = date.getUTCHours();
  const minutes = date.getUTCMinutes();
  const seconds = Math.floor(date.getUTCSeconds() / 2);

  const dosTime = (hours << 11) | (minutes << 5) | seconds;
  const dosDate = ((year - 1980) << 9) | (month << 5) | day;
  return { dosTime, dosDate };
}

/**
 * Ensures unique ZIP entry names when multiple selected keys share a basename.
 */
export function deduplicateZipEntryName(rawName: string, usedNames: Set<string>): string {
  const clean = rawName.replace(/^\/+/, "").replace(/\.\.(\/|\\)/g, "") || "file";
  const lower = clean.toLowerCase();
  if (!usedNames.has(lower)) {
    usedNames.add(lower);
    return clean;
  }

  const dotIdx = clean.lastIndexOf(".");
  const hasExt = dotIdx > 0 && dotIdx < clean.length - 1;
  const base = hasExt ? clean.slice(0, dotIdx) : clean;
  const ext = hasExt ? clean.slice(dotIdx) : "";

  let counter = 2;
  let candidate = `${base}-${counter}${ext}`;
  while (usedNames.has(candidate.toLowerCase())) {
    counter++;
    candidate = `${base}-${counter}${ext}`;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}

async function* iterateBodyChunks(
  body: ReadableStream<Uint8Array> | AsyncIterable<Uint8Array> | Uint8Array,
): AsyncGenerator<Uint8Array> {
  if (body instanceof Uint8Array) {
    if (body.byteLength > 0) yield body;
    return;
  }

  if (typeof (body as ReadableStream<Uint8Array>).getReader === "function") {
    const reader = (body as ReadableStream<Uint8Array>).getReader();
    try {
      let result = await reader.read();
      while (!result.done) {
        if (result.value && result.value.byteLength > 0) {
          yield result.value instanceof Uint8Array ? result.value : new Uint8Array(result.value);
        }
        result = await reader.read();
      }
    } finally {
      reader.releaseLock();
    }
    return;
  }

  if (Symbol.asyncIterator in (body as object)) {
    for await (const chunk of body as AsyncIterable<Uint8Array>) {
      if (!chunk || chunk.byteLength === 0) continue;
      yield chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk);
    }
  }
}

interface CentralDirRecord {
  nameBytes: Uint8Array;
  crc: number;
  size: number;
  offset: number;
  dosTime: number;
  dosDate: number;
}

const FLAG_DATA_DESCRIPTOR_AND_UTF8 = 0x0008 | 0x0800;

/**
 * Streams a valid PKZIP archive (STORE method) from an async iterable of entries.
 */
export function createZipStream(
  entries: AsyncIterable<ZipStreamEntry> | Iterable<ZipStreamEntry>,
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const records: CentralDirRecord[] = [];
      let offset = 0;

      const push = (bytes: Uint8Array) => {
        controller.enqueue(bytes);
        offset += bytes.byteLength;
      };

      try {
        for await (const entry of entries) {
          const nameBytes = encoder.encode(entry.name);
          const { dosTime, dosDate } = toDosTimeDate(entry.lastModified ?? new Date());
          const localHeaderOffset = offset;

          // Local File Header (30 bytes + filename)
          const lfh = new Uint8Array(30 + nameBytes.length);
          const lfhView = new DataView(lfh.buffer);
          lfhView.setUint32(0, 0x04034b50, true); // signature
          lfhView.setUint16(4, 20, true); // version needed (2.0)
          lfhView.setUint16(6, FLAG_DATA_DESCRIPTOR_AND_UTF8, true);
          lfhView.setUint16(8, 0, true); // compression method: STORE
          lfhView.setUint16(10, dosTime, true);
          lfhView.setUint16(12, dosDate, true);
          lfhView.setUint32(14, 0, true); // crc32 in data descriptor
          lfhView.setUint32(18, 0, true); // compressed size in data descriptor
          lfhView.setUint32(22, 0, true); // uncompressed size in data descriptor
          lfhView.setUint16(26, nameBytes.length, true);
          lfhView.setUint16(28, 0, true); // extra field length
          lfh.set(nameBytes, 30);
          push(lfh);

          // File payload chunks
          let crc = 0;
          let size = 0;
          for await (const chunk of iterateBodyChunks(entry.body)) {
            crc = updateCrc32(crc, chunk);
            size += chunk.byteLength;
            push(chunk);
          }

          // Data Descriptor (16 bytes)
          const dd = new Uint8Array(16);
          const ddView = new DataView(dd.buffer);
          ddView.setUint32(0, 0x08074b50, true); // signature
          ddView.setUint32(4, crc >>> 0, true);
          ddView.setUint32(8, size >>> 0, true);
          ddView.setUint32(12, size >>> 0, true);
          push(dd);

          records.push({
            nameBytes,
            crc: crc >>> 0,
            size: size >>> 0,
            offset: localHeaderOffset,
            dosTime,
            dosDate,
          });
        }

        const centralDirStart = offset;
        for (const rec of records) {
          // Central Directory File Header (46 bytes + filename)
          const cdh = new Uint8Array(46 + rec.nameBytes.length);
          const cdhView = new DataView(cdh.buffer);
          cdhView.setUint32(0, 0x02014b50, true); // signature
          cdhView.setUint16(4, 20, true); // version made by
          cdhView.setUint16(6, 20, true); // version needed
          cdhView.setUint16(8, FLAG_DATA_DESCRIPTOR_AND_UTF8, true);
          cdhView.setUint16(10, 0, true); // STORE
          cdhView.setUint16(12, rec.dosTime, true);
          cdhView.setUint16(14, rec.dosDate, true);
          cdhView.setUint32(16, rec.crc, true);
          cdhView.setUint32(20, rec.size, true);
          cdhView.setUint32(24, rec.size, true);
          cdhView.setUint16(28, rec.nameBytes.length, true);
          cdhView.setUint16(30, 0, true); // extra length
          cdhView.setUint16(32, 0, true); // comment length
          cdhView.setUint16(34, 0, true); // disk number start
          cdhView.setUint16(36, 0, true); // internal file attrs
          cdhView.setUint32(38, 0, true); // external file attrs
          cdhView.setUint32(42, rec.offset >>> 0, true);
          cdh.set(rec.nameBytes, 46);
          push(cdh);
        }

        const centralDirSize = offset - centralDirStart;

        // End of Central Directory Record (22 bytes)
        const eocd = new Uint8Array(22);
        const eocdView = new DataView(eocd.buffer);
        eocdView.setUint32(0, 0x06054b50, true);
        eocdView.setUint16(4, 0, true); // disk number
        eocdView.setUint16(6, 0, true); // disk with central dir
        eocdView.setUint16(8, records.length, true);
        eocdView.setUint16(10, records.length, true);
        eocdView.setUint32(12, centralDirSize >>> 0, true);
        eocdView.setUint32(16, centralDirStart >>> 0, true);
        eocdView.setUint16(20, 0, true); // comment length
        push(eocd);

        controller.close();
      } catch (err) {
        controller.error(err);
      }
    },
  });
}
