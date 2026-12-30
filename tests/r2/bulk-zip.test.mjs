import { createZipStream, deduplicateZipEntryName, updateCrc32 } from "../../src/lib/r2/zip.ts";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

async function readStreamToBuffer(stream) {
  const reader = stream.getReader();
  const chunks = [];
  let result = await reader.read();
  while (!result.done) {
    chunks.push(Buffer.from(result.value));
    result = await reader.read();
  }
  return Buffer.concat(chunks);
}

describe("R2 streaming ZIP builder", () => {
  it("computes standard IEEE CRC32 for known test vector", () => {
    const bytes = new TextEncoder().encode("123456789");
    assert.equal(updateCrc32(0, bytes), 0xcbf43926);
  });

  it("deduplicates colliding entry names case-insensitively and strips traversal", () => {
    const used = new Set();
    assert.equal(deduplicateZipEntryName("photo.jpg", used), "photo.jpg");
    assert.equal(deduplicateZipEntryName("PHOTO.JPG", used), "PHOTO-2.JPG");
    assert.equal(deduplicateZipEntryName("photo.jpg", used), "photo-3.jpg");
    assert.equal(deduplicateZipEntryName("README", used), "README");
    assert.equal(deduplicateZipEntryName("README", used), "README-2");
    assert.equal(deduplicateZipEntryName("../../etc/passwd", used), "etc/passwd");
  });

  it("produces a valid ZIP archive readable by standard unzip tools", async () => {
    const textBytes = new TextEncoder().encode("Hello GDG Jakarta!\n");
    const streamedBytes = new TextEncoder().encode("Chunked payload from R2 stream.");

    const webStream = new ReadableStream({
      start(controller) {
        controller.enqueue(streamedBytes.slice(0, 10));
        controller.enqueue(streamedBytes.slice(10));
        controller.close();
      },
    });

    async function* asyncChunks() {
      yield new Uint8Array([0, 1, 2, 3, 255]);
    }

    const zipBuffer = await readStreamToBuffer(
      createZipStream([
        { name: "hello.txt", body: textBytes, lastModified: new Date("2026-12-31T00:00:00Z") },
        { name: "streamed.txt", body: webStream },
        { name: "binary.bin", body: asyncChunks() },
        { name: "empty.txt", body: new Uint8Array(0) },
        { name: "café-logo.txt", body: new TextEncoder().encode("utf8") },
      ]),
    );

    const dir = mkdtempSync(join(tmpdir(), "gdg-zip-test-"));
    try {
      const zipPath = join(dir, "bundle.zip");
      writeFileSync(zipPath, zipBuffer);

      const pyOut = execFileSync(
        "python3",
        [
          "-c",
          `
import json, sys, zipfile
with zipfile.ZipFile(sys.argv[1], "r") as zf:
    bad = zf.testzip()
    assert bad is None, f"Corrupt ZIP entry: {bad}"
    out = {name: list(zf.read(name)) for name in zf.namelist()}
    print(json.dumps(out))
`,
          zipPath,
        ],
        { encoding: "utf8" },
      );

      const parsed = JSON.parse(pyOut);
      assert.deepEqual(Object.keys(parsed), ["hello.txt", "streamed.txt", "binary.bin", "empty.txt", "café-logo.txt"]);
      assert.equal(Buffer.from(parsed["hello.txt"]).toString("utf8"), "Hello GDG Jakarta!\n");
      assert.equal(Buffer.from(parsed["streamed.txt"]).toString("utf8"), "Chunked payload from R2 stream.");
      assert.deepEqual(parsed["binary.bin"], [0, 1, 2, 3, 255]);
      assert.deepEqual(parsed["empty.txt"], []);
      assert.equal(Buffer.from(parsed["café-logo.txt"]).toString("utf8"), "utf8");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
