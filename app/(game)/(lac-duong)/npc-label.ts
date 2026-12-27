import * as THREE from "three";

const FONT = '400 10pt "LD Tahoma", Tahoma, sans-serif';
const LINE_HEIGHT = 16;
const BASELINE = 13;
const TITLE_OFFSET = 22;
const TEXTURE_SCALE = 2;

export async function loadNpcLabelMaker(signal: AbortSignal) {
  await document.fonts.load('400 10pt "LD Tahoma"');
  signal.throwIfAborted();

  return (name: string, title?: string, style = { color: "#ffff00", outline: "#888800" }) => {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d")!;
    ctx.font = FONT;
    const nameWidth = ctx.measureText(name).width;
    const width = Math.ceil(Math.max(nameWidth, title ? ctx.measureText(title).width : 0)) + 6;
    const height = (title ? TITLE_OFFSET : 0) + LINE_HEIGHT;
    canvas.width = width * TEXTURE_SCALE;
    canvas.height = height * TEXTURE_SCALE;
    ctx.scale(TEXTURE_SCALE, TEXTURE_SCALE);
    ctx.font = FONT;
    ctx.textAlign = "center";
    ctx.lineJoin = "round";
    ctx.lineWidth = 2;
    ctx.fillStyle = "#ffff00";

    function draw(text: string, baseline: number, outline: string) {
      ctx.strokeStyle = outline;
      ctx.strokeText(text, width / 2, baseline);
      ctx.fillText(text, width / 2, baseline);
    }

    if (title) draw(title, BASELINE, "#323232");
    ctx.fillStyle = style.color;
    draw(name, BASELINE + (title ? TITLE_OFFSET : 0), style.outline);

    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.minFilter = THREE.LinearFilter;
    map.generateMipmaps = false;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map, transparent: true, depthWrite: false, fog: false, toneMapped: false, sizeAttenuation: false,
    }));
    sprite.center.set(0.5, 0);
    // Names stay readable above the glow of a fight.
    sprite.renderOrder = 1;
    return { sprite, width, height };
  };
}
