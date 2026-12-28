import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import path from "node:path";
import fs from "node:fs";
import { buildMobileContent, FORMAT } from "../tools/build-mobile-content.mjs";

test("MOB3b: the phone app's content package covers every compendium, and its hashes and counts are right", () => {
  const root = path.join(import.meta.dirname, "..");
  const { manifest, files } = buildMobileContent(root);
  assert.equal(manifest.format, FORMAT);
  assert.deepEqual(manifest.packs.map(p => p.name), fs.readdirSync(path.join(root, "packs", "_source")).sort());
  for ( const p of manifest.packs ) {
    const text = files.get(p.file);
    assert.equal(crypto.createHash("sha256").update(text).digest("hex"), p.hash, p.name);
    const docs = JSON.parse(text);
    assert.equal(docs.length, p.count);
    assert.ok(docs.every(d => d._id && d.name && d.type && d.system && !("_key" in d)), p.name);
  }
});
