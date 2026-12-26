import * as THREE from "three";
import { DUEL_ARENA_SIZE, DUEL_CORNERS, DUEL_STAGE_HALF, DUEL_STAGE_HEIGHT } from "./duel-arena";

const HALF = DUEL_ARENA_SIZE / 2;
const WALL = HALF - 3;

function paint(size: number, draw: (context: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d");
  if (context) draw(context);
  return canvas;
}

function texture(canvas: HTMLCanvasElement, repeat = 1) {
  const result = new THREE.CanvasTexture(canvas);
  result.colorSpace = THREE.SRGBColorSpace;
  result.wrapS = result.wrapT = THREE.RepeatWrapping;
  result.repeat.set(repeat, repeat);
  result.anisotropy = 4;
  return result;
}

// A fixed sequence keeps the stone pattern the same on every visit.
function speckle(context: CanvasRenderingContext2D, size: number, count: number) {
  let seed = 7;
  const next = () => (seed = (seed * 16_807) % 2_147_483_647) / 2_147_483_647;
  for (let index = 0; index < count; index++) {
    context.fillStyle = next() > 0.5 ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.07)";
    context.fillRect(next() * size, next() * size, 1 + next() * 5, 1 + next() * 3);
  }
}

function drawPaving(context: CanvasRenderingContext2D) {
  const colors = ["#8f8a7f", "#98938a", "#878378", "#929084"];
  for (let row = 0; row < 4; row++) for (let column = -1; column < 4; column++) {
    context.fillStyle = colors[(row * 3 + column + 4) % colors.length];
    context.fillRect(column * 64 + (row % 2) * 32, row * 64, 64, 64);
    context.strokeStyle = "#5f5b53";
    context.lineWidth = 2;
    context.strokeRect(column * 64 + (row % 2) * 32, row * 64, 64, 64);
  }
  speckle(context, 256, 900);
}

function drawStage(context: CanvasRenderingContext2D) {
  const size = 1024;
  context.fillStyle = "#b9ab90";
  context.fillRect(0, 0, size, size);
  context.strokeStyle = "rgba(70,56,38,0.45)";
  context.lineWidth = 3;
  for (let line = 0; line <= size; line += 64) {
    context.beginPath();
    context.moveTo(line, 0); context.lineTo(line, size);
    context.moveTo(0, line); context.lineTo(size, line);
    context.stroke();
  }
  context.lineWidth = 34;
  context.strokeStyle = "#8d2a20";
  context.strokeRect(40, 40, size - 80, size - 80);
  context.lineWidth = 5;
  context.strokeStyle = "#dcb65a";
  context.strokeRect(66, 66, size - 132, size - 132);
  const center = size / 2;
  context.fillStyle = "#93281f";
  context.beginPath(); context.arc(center, center, 250, 0, Math.PI * 2); context.fill();
  context.lineWidth = 12;
  context.beginPath(); context.arc(center, center, 236, 0, Math.PI * 2); context.stroke();
  // Âm dương
  context.fillStyle = "#efe6d0";
  context.beginPath(); context.arc(center, center, 170, 0, Math.PI * 2); context.fill();
  context.fillStyle = "#2b2521";
  context.beginPath();
  context.arc(center, center, 170, -Math.PI / 2, Math.PI / 2);
  context.arc(center, center + 85, 85, Math.PI / 2, -Math.PI / 2, true);
  context.arc(center, center - 85, 85, Math.PI / 2, -Math.PI / 2);
  context.fill();
  for (const [y, color] of [[-85, "#efe6d0"], [85, "#2b2521"]] as const) {
    context.fillStyle = color;
    context.beginPath(); context.arc(center, center + y, 25, 0, Math.PI * 2); context.fill();
  }
  for (const corner of DUEL_CORNERS) {
    const x = ((corner.x - HALF) / DUEL_STAGE_HALF + 1) * center;
    context.strokeStyle = "#8d2a20";
    context.lineWidth = 10;
    context.beginPath(); context.arc(x, center, 42, 0, Math.PI * 2); context.stroke();
  }
  speckle(context, size, 3_000);
}

function drawBanner(context: CanvasRenderingContext2D) {
  context.fillStyle = "#8c1f1a";
  context.fillRect(0, 0, 256, 256);
  context.strokeStyle = "#e0b84f";
  context.lineWidth = 12;
  context.strokeRect(14, 14, 228, 228);
  context.fillStyle = "#f3d87f";
  context.font = "bold 150px serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText("武", 128, 136);
}

/** Meshes named "ground" are walkable and clickable. The rest is scenery. */
export function createDuelArenaScene() {
  const city = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ color: "#a49c8c", roughness: 0.95 });
  const wood = new THREE.MeshStandardMaterial({ color: "#6b2a1c", roughness: 0.75 });
  const roof = new THREE.MeshStandardMaterial({ color: "#39434a", roughness: 0.85 });
  const plaster = new THREE.MeshStandardMaterial({ color: "#c9bda5", roughness: 0.95 });
  const rope = new THREE.MeshStandardMaterial({ color: "#c79a4a", roughness: 0.9 });
  const lamp = new THREE.MeshStandardMaterial({ color: "#d8402a", emissive: "#c8331c", emissiveIntensity: 0.7, roughness: 0.6 });
  const banner = new THREE.MeshStandardMaterial({ map: texture(paint(256, drawBanner)), roughness: 0.9, side: THREE.DoubleSide });

  function add(name: string, geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, turn = 0) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.position.set(x, y, z);
    mesh.rotation.y = turn;
    mesh.castShadow = !name.startsWith("ground");
    mesh.receiveShadow = true;
    city.add(mesh);
    return mesh;
  }

  function floor(name: string, size: number, y: number, map: THREE.Texture) {
    const geometry = new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2);
    add(name, geometry, new THREE.MeshStandardMaterial({ map, roughness: 0.95 }), 0, y, 0);
  }
  floor("ground yard", DUEL_ARENA_SIZE, 0, texture(paint(256, drawPaving), 16));
  floor("ground stage", DUEL_STAGE_HALF * 2 + 1, DUEL_STAGE_HEIGHT, texture(paint(1024, drawStage)));

  const base = DUEL_STAGE_HALF * 2 + 1;
  add("stage base", new THREE.BoxGeometry(base, DUEL_STAGE_HEIGHT - 0.02, base), stone, 0, (DUEL_STAGE_HEIGHT - 0.02) / 2, 0);
  const post = new THREE.CylinderGeometry(0.16, 0.2, 1.3, 10);
  const lantern = new THREE.SphereGeometry(0.36, 14, 10).scale(1, 0.82, 1);
  const edge = DUEL_STAGE_HALF + 0.25;
  const railing = new THREE.CylinderGeometry(0.045, 0.045, edge * 2 / 6, 6).rotateZ(Math.PI / 2);
  for (let side = 0; side < 4; side++) {
    const turn = side * Math.PI / 2;
    const place = (along: number, out: number) => new THREE.Vector3(along, 0, out).applyAxisAngle(THREE.Object3D.DEFAULT_UP, turn);
    for (let step = 0; step < 6; step++) {
      const along = -edge + step * edge / 3;
      const at = place(along, edge);
      add("post", post, wood, at.x, DUEL_STAGE_HEIGHT + 0.65, at.z);
      const middle = place(along + edge / 6, edge);
      for (const height of [0.6, 1.1]) add("rope", railing, rope, middle.x, DUEL_STAGE_HEIGHT + height, middle.z, turn);
    }
    for (let step = 0; step < 3; step++) {
      const at = place(0, DUEL_STAGE_HALF + 0.9 + step * 0.6);
      const height = DUEL_STAGE_HEIGHT * (3 - step) / 4;
      add("stairs", new THREE.BoxGeometry(6, height, 0.6), stone, at.x, height / 2, at.z, turn);
    }
    const wall = place(0, WALL);
    add("wall", new THREE.BoxGeometry(WALL * 2 + 1, 5, 1), plaster, wall.x, 2.5, wall.z, turn);
    // A four-sided cone stretched along the wall makes a simple ridge roof.
    add("wall roof", new THREE.CylinderGeometry(0.15, 1.4, 1, 4, 1).rotateY(Math.PI / 4).scale((WALL * 2 + 3) / 1.98, 1, 1),
      roof, wall.x, 5.5, wall.z, turn);
    for (const along of [-27, -9, 9, 27]) {
      const pole = place(along, WALL - 4);
      add("pole", new THREE.CylinderGeometry(0.12, 0.16, 8, 8), wood, pole.x, 4, pole.z);
      const cloth = place(along + 1.05, WALL - 4);
      add("banner", new THREE.PlaneGeometry(1.9, 3.8), banner, cloth.x, 5.7, cloth.z, turn + Math.PI);
    }
    const corner = place(edge, edge);
    add("tall post", new THREE.CylinderGeometry(0.22, 0.28, 4.6, 10), wood, corner.x, DUEL_STAGE_HEIGHT + 2.3, corner.z);
    add("lantern", lantern, lamp, corner.x, DUEL_STAGE_HEIGHT + 4.9, corner.z);
    const drum = place(-14, DUEL_STAGE_HALF + 7);
    add("drum", new THREE.CylinderGeometry(1.1, 1.1, 1.3, 20).rotateX(Math.PI / 2), wood, drum.x, 1.7, drum.z, turn);
    add("drum skin", new THREE.CylinderGeometry(1, 1, 1.36, 20).rotateX(Math.PI / 2), plaster, drum.x, 1.7, drum.z, turn);
    add("drum stand", new THREE.BoxGeometry(1.7, 0.7, 0.9), wood, drum.x, 0.35, drum.z, turn);
  }
  return city;
}

export function duelArenaMinimap() {
  return paint(1024, context => {
    context.scale(4, 4);
    drawPaving(context);
    context.fillStyle = "#4b4a45";
    context.fillRect(0, 0, 256, 8); context.fillRect(0, 248, 256, 8);
    context.fillRect(0, 0, 8, 256); context.fillRect(248, 0, 8, 256);
    const size = 256 * DUEL_STAGE_HALF * 2 / DUEL_ARENA_SIZE;
    context.drawImage(paint(1024, drawStage), 128 - size / 2, 128 - size / 2, size, size);
  }).toDataURL("image/png");
}
