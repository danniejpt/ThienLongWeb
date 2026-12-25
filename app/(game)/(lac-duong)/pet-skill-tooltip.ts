import { petSkillIconUrl } from "@/lib/lac-duong-pets/catalog";
import type { PetSkillDefinition, PetTemperament } from "@/lib/lac-duong-pets/model";
import { petSkillProcChance } from "@/lib/lac-duong-pets/rules";
import type { SkillTooltipContent } from "./combat-overlay";
import { petSkillDescription } from "./pet-skill-description";

const labels = { manual: "Chủ động", automatic: "Tự động", passive: "Bị động" } as const;

export function petSkillTooltipContent(skill: PetSkillDefinition, level: number, temperament?: PetTemperament): SkillTooltipContent {
  const lines = [labels[skill.kind] as string];
  if (skill.kind === "automatic" && temperament !== undefined) {
    lines.push(`Tỉ lệ kích hoạt ${petSkillProcChance(skill, temperament)}%`);
  }
  return {
    name: skill.name,
    iconUrl: petSkillIconUrl(skill.id),
    lines,
    description: petSkillDescription(skill.id, level) ?? skill.description,
  };
}
