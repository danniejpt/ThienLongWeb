import descriptions from "../../../public/assets/lac-duong-local/pets/skill-tooltips.json";

const bySkill: Readonly<Partial<Record<number, string[]>>> = descriptions;

export function petSkillDescription(skillId: number, level: number) {
  const bands = bySkill[skillId];
  if (!bands?.length) return undefined;
  const band = Math.min(Math.floor(level / 10), bands.length - 1);
  const raw = bands[band] || bands.find(Boolean);
  // The client selects the skill row by tens of pet levels, then applies B for each remaining level.
  return raw?.split("#r").filter(line =>
    !/Linh Thú Đan|thanh công cụ nhanh/i.test(line)).join("#r")
    .replace(/\{A:\s*(-?\d+(?:\.\d+)?)\s+B:\s*(-?\d+(?:\.\d+)?)\s*\}/g, (_, base, step) =>
      Math.trunc(Number(base) + Number(step) * (level % 10)).toLocaleString("vi-VN"));
}
