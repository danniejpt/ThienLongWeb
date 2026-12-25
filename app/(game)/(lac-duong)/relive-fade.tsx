import data from "./relive-data.json";

const { weights, colorAmount, grayAmount } = data.fade;
const [red, green, blue] = weights.map(weight => weight * grayAmount);
const colorMatrix = [
  red + colorAmount, green, blue, 0, 0,
  red, green + colorAmount, blue, 0, 0,
  red, green, blue + colorAmount, 0, 0,
  0, 0, 0, 1, 0,
].join(" ");

export function ReliveFade({ id }: { id: string }) {
  return <svg width="0" height="0" aria-hidden="true" style={{ position: "absolute" }}>
    <defs>
      <filter id={id} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
        <feColorMatrix type="matrix" values={colorMatrix} />
      </filter>
    </defs>
  </svg>;
}
