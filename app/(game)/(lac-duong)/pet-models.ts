import assets from "../../../public/assets/lac-duong-local/pets/asset-manifest.json";
import { PET_MUTATION_EGGS } from "@/lib/lac-duong-pets/mutations";
import mutations from "./pet-mutation-media.generated.json";

export type PetLight = { color: string; height: number; range: number; intensity: number };
export type PetVisual = { url: string; portrait?: string; height: number; light?: PetLight; idleIntervalMs?: number; nativeAttacks?: boolean;
  camera?: { height: number; distance: number } };

export const PET_VISUALS: Readonly<Partial<Record<string, PetVisual>>> = { ...assets.models, ...mutations.models };

const items: Readonly<Partial<Record<number, { url: string; description: string }>>> = assets.items;
const mutationEggIds = new Set<number>(PET_MUTATION_EGGS.map(({ itemId }) => itemId));

export function petItemIcon(itemId: number) {
  return items[itemId]?.url ?? (mutationEggIds.has(itemId) ? mutations.egg : undefined);
}

export function petItemDescription(itemId: number) {
  return items[itemId]?.description;
}
