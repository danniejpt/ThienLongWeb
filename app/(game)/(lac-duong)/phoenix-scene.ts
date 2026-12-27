import * as THREE from "three";
import type { GuildId } from "@/lib/luoyang-online/guilds";
import { GUILD_COLORS, phoenixCrystalModel, PHOENIX_NEUTRAL_COLOR, type PhoenixView } from "@/lib/luoyang-online/phoenix";
import type { SongshanModelInfo } from "./client-assets";
import type { MapPoint } from "./navigation";

const CRYSTAL_HEIGHT = 5.4;
const BEAM_HEIGHT = 34;
const FLAG_HEIGHT = 3.6;
/** Where the pole sits while someone carries it: behind the shoulder. */
const CARRY = { lift: 0.75, back: 0.35 };

const colorOf = (owner?: GuildId) => owner ? GUILD_COLORS[owner] : PHOENIX_NEUTRAL_COLOR;

/** The four crystals look alike and take the colour of their owner. */
export function createCrystalModels() {
  const shape = new THREE.OctahedronGeometry(1, 0);
  const shard = new THREE.OctahedronGeometry(0.32, 0);
  const base = new THREE.CylinderGeometry(1.15, 1.5, 0.45, 8);
  const stone = new THREE.MeshLambertMaterial({ color: 0x6f6a76 });
  const info: SongshanModelInfo = { url: "", height: CRYSTAL_HEIGHT, sourceBaseY: 0, clips: {} };
  return new Map([undefined, ...Object.keys(GUILD_COLORS) as GuildId[]].map(owner => {
    const color = colorOf(owner);
    const glass = new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.55, transparent: true, opacity: 0.9 });
    const scene = new THREE.Group();
    const foot = new THREE.Mesh(base, stone);
    foot.position.y = 0.22;
    const body = new THREE.Mesh(shape, glass);
    body.scale.set(1.05, 2.2, 1.05);
    body.position.y = 2.95;
    scene.add(foot, body);
    for (let index = 0; index < 4; index++) {
      const piece = new THREE.Mesh(shard, glass);
      const angle = index * Math.PI / 2 + 0.4;
      piece.scale.y = 2;
      piece.position.set(Math.cos(angle) * 1.45, 1.6 + (index % 2) * 0.9, Math.sin(angle) * 1.45);
      scene.add(piece);
    }
    return [phoenixCrystalModel(owner), { scene, info }] as const;
  }));
}

function createFlag() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 160;
  const context = canvas.getContext("2d")!;
  const cloth = context.createLinearGradient(0, 0, 256, 0);
  cloth.addColorStop(0, "#8d1410");
  cloth.addColorStop(1, "#e2491c");
  context.fillStyle = cloth;
  context.fillRect(0, 0, 256, 160);
  context.strokeStyle = "#ffd257";
  context.lineWidth = 8;
  context.strokeRect(8, 8, 240, 144);
  context.fillStyle = "#ffe08a";
  context.font = "700 104px serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText("鳳", 128, 86);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const root = new THREE.Group();
  root.name = "Phượng Hoàng Kỳ";
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, FLAG_HEIGHT, 8), new THREE.MeshLambertMaterial({ color: 0xc99a3c }));
  pole.position.y = FLAG_HEIGHT / 2;
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.2, 12, 1), new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide }));
  sheet.position.set(0.98, FLAG_HEIGHT - 0.65, 0);
  const glow = new THREE.Mesh(new THREE.RingGeometry(1.3, 1.7, 40), new THREE.MeshBasicMaterial({ color: 0xffc34d, transparent: true, opacity: 0.8,
    depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 }));
  glow.rotation.x = -Math.PI / 2;
  glow.position.y = 0.06;
  root.add(pole, sheet, glow);
  // The pole is thin, so a wider unseen body takes the clicks.
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, FLAG_HEIGHT, 8), new THREE.MeshBasicMaterial());
  body.position.y = FLAG_HEIGHT / 2;
  body.visible = false;
  root.add(body);
  return { root, sheet, glow, body };
}

function createBeam() {
  const geometry = new THREE.CylinderGeometry(0.55, 0.9, BEAM_HEIGHT, 16, 1, true).translate(0, BEAM_HEIGHT / 2, 0);
  const shade = new Float32Array(geometry.getAttribute("position").count * 3);
  for (let index = 0; index < shade.length / 3; index++) shade.fill(1 - geometry.getAttribute("position").getY(index) / BEAM_HEIGHT, index * 3, index * 3 + 3);
  geometry.setAttribute("color", new THREE.BufferAttribute(shade, 3));
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    vertexColors: true, side: THREE.DoubleSide, opacity: 0.4 }));
}

type Options = {
  scene: THREE.Scene;
  toWorld(point: MapPoint): MapPoint;
  heightAt(x: number, z: number): number;
  crystals: readonly MapPoint[];
  /** The bearer as drawn on this screen, when in sight. */
  bearer(peer: string): (MapPoint & { heading?: number }) | undefined;
};

/** Beams that show from afar who holds each crystal, and the banner. */
export function createPhoenixScene({ scene, toWorld, heightAt, crystals, bearer }: Options) {
  const layer = new THREE.Group();
  layer.name = "Phượng Hoàng Cổ Thành";
  scene.add(layer);
  const beams = crystals.map(point => {
    const { x, z } = toWorld(point);
    const beam = createBeam();
    beam.position.set(x, heightAt(x, z), z);
    layer.add(beam);
    return beam;
  });
  const flag = createFlag();
  flag.root.visible = false;
  layer.add(flag.root);
  const edge = flag.sheet.geometry.getAttribute("position") as THREE.BufferAttribute;
  let ground: MapPoint | undefined;

  return {
    update(view: PhoenixView | undefined, now: number) {
      beams.forEach((beam, index) => {
        const crystal = view?.crystals[index];
        beam.visible = !!crystal && crystal.health > 0;
        if (!crystal) return;
        beam.material.color.setHex(colorOf(crystal.owner));
        beam.material.opacity = (crystal.owner ? 0.5 : 0.22) + 0.06 * Math.sin(now * 0.002 + index);
      });
      ground = undefined;
      const state = view?.flag;
      flag.root.visible = !!state && state.state !== "away" && view.phase !== "over";
      if (!state || !flag.root.visible) return;
      const carried = state.state === "carried";
      const place: MapPoint & { heading?: number } = (state.state === "carried" && bearer(state.peer)) || toWorld(state);
      const heading = place.heading ?? 0;
      const x = place.x - (carried ? Math.sin(heading) * CARRY.back : 0), z = place.z - (carried ? Math.cos(heading) * CARRY.back : 0);
      flag.root.position.set(x, heightAt(place.x, place.z) + (carried ? CARRY.lift : 0), z);
      flag.root.rotation.y = heading;
      flag.glow.visible = !carried;
      flag.glow.scale.setScalar(1 + 0.12 * Math.sin(now * 0.004));
      for (let index = 0; index < edge.count; index++) {
        const along = edge.getX(index) + 0.95;
        edge.setZ(index, Math.sin(now * 0.006 - along * 3) * 0.13 * along);
      }
      edge.needsUpdate = true;
      if (!carried) ground = place;
    },
    /** The banner on the ground, when the ray meets it before `limit`. */
    pick(raycaster: THREE.Raycaster, limit: number) {
      if (!ground) return;
      const [hit] = raycaster.intersectObject(flag.body, false);
      return hit && hit.distance <= limit ? { distance: hit.distance, point: ground } : undefined;
    },
    flagPoint: () => ground,
    dispose() { layer.removeFromParent(); },
  };
}
