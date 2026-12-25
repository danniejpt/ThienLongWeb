import { gunzipSync } from "node:zlib";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const metadataKey = /^(?:sources?|sourceFiles?|sourceManifest|(?:icon|portrait|config|object|family)Sources?|sourcePath|clientBuild|provenance|.*archives?|.*sha[-_]?256)$/i;
const privatePath = /\.axp\b|\.jz::|\b[a-z]:[\\/]|^\\\\|^file:\/\//i;
const sha256 = /\b[a-f0-9]{64}\b/i;

test("game JSON omits archive paths, source metadata and provenance hashes", () => {
  const issues: string[] = [];
  for (const dir of ["app", "data", "lib", "public", "research"]) {
    for (const name of readdirSync(dir, { recursive: true, encoding: "utf8" })) {
      if (!name.endsWith(".json")) continue;
      const file = join(dir, name);
      const world = file === join("public", "assets", "lac-duong-local", "online-world.json");
      function inspect(value: unknown, location: string) {
        if (typeof value === "string") {
          // The game and server compare this version to detect stale maps.
          const mapVersion = world && location === "$.version" && /^[a-f0-9]{64}$/i.test(value);
          if (privatePath.test(value) || (!mapVersion && sha256.test(value))) issues.push(file + " " + location);
        } else if (value && typeof value === "object") {
          for (const [key, child] of Object.entries(value)) {
            if (privatePath.test(key) || sha256.test(key)) issues.push(file + " " + location + " (private key name)");
            else if (metadataKey.test(key)) issues.push(file + " " + location + "." + key);
            else inspect(child, location + "." + key);
          }
        }
      }
      inspect(JSON.parse(readFileSync(file, "utf8")), "$");
    }
  }
  assert.equal(issues.length, 0, issues.slice(0, 20).join("\n"));
});

test("3D assets contain no archive references or exporter paths", () => {
  const root = join("public", "assets");
  for (const name of readdirSync(root, { recursive: true, encoding: "utf8" })) {
    if (!/\.glb(?:\.gz)?$/.test(name)) continue;
    const raw = readFileSync(join(root, name));
    const glb = name.endsWith(".gz") ? gunzipSync(raw) : raw;
    assert.equal(glb.readUInt32LE(8), glb.length, name);
    const metadata = glb.toString("utf8", 20, 20 + glb.readUInt32LE(12));
    JSON.parse(metadata, (key, value) => {
      if (typeof value === "string") assert.ok(!privatePath.test(value), name + " " + key);
      // glTF textures reference their images with numeric source indices.
      if (key === "source") assert.equal(typeof value, "number", name);
      return value;
    });
  }
});
