import { CAMP_RADIUS, otherSide, type SideId } from "../../../app/(game)/(lac-duong)/tonglieu-map";
import type { ArenaPoint } from "../../lac-duong-combat/model";
import { TONGLIEU_CAPTURE_RADIUS } from "../tonglieu";
import type { TongLieuField, TongLieuFighter } from "../tonglieu-field";
import { battle, march, type BotBody } from "./brain";

/** Out of twenty, twelve push the lanes, five see to the cauldrons and three stand guard. */
const DUTIES = 20;
const PUSHERS = 12;
const CAPTURERS = 5;
/** Guards answer a tower that was struck this recently. */
const ALARM_MS = 8_000;
const DANGER_MARGIN = 1.5;

const gap = (from: ArenaPoint, to: ArenaPoint) => Math.hypot(to.x - from.x, to.z - from.z);
const nearest = <Place extends ArenaPoint>(places: readonly Place[], from: ArenaPoint) =>
  places.reduce<Place | undefined>((best, place) => !best || gap(place, from) < gap(best, from) ? place : best, undefined);
const at = <Item>(items: readonly Item[], index: number) => items.length ? items[index % items.length] : undefined;

type Goal = ArenaPoint & { spread: number };

function cauldronGoal(field: TongLieuField, side: SideId, duty: number): Goal | undefined {
  const cauldrons = field.cauldrons();
  const wanted = cauldrons.filter(cauldron => cauldron.owner !== side || (cauldron.taking && cauldron.taking !== side));
  const goal = at(wanted.length ? wanted : cauldrons, duty);
  return goal && { x: goal.x, z: goal.z, spread: TONGLIEU_CAPTURE_RADIUS - 2 };
}

function towerGoal(field: TongLieuField, side: SideId, duty: number): Goal | undefined {
  const open = field.structures().filter(mob => mob.side !== side && field.isOpen(mob));
  const lane = open.filter(mob => mob.place!.lane);
  // Three lanes at first. Behind them the side keeps together and brings the weakest tower down.
  const goal = lane.length ? at(lane, duty)
    : open.sort((left, right) => left.hp / left.spawn.maxHp - right.hp / right.spawn.maxHp || left.id.localeCompare(right.id))[0];
  return goal && { ...goal.position, spread: 8 };
}

function guardGoal(field: TongLieuField, side: SideId, duty: number, from: ArenaPoint, now: number): Goal | undefined {
  const own = field.structures().filter(mob => mob.side === side && mob.hp > 0);
  const alarm = nearest(own.filter(mob => field.isOpen(mob) && mob.struckAt > now - ALARM_MS).map(mob => mob.position), from);
  if (alarm) return { ...alarm, spread: 5 };
  const post = at(own.filter(mob => field.isOpen(mob)), duty) ?? at(own, duty);
  return post && { ...post.position, spread: 9 };
}

/** Steps out of the ring of fire that Chu Tước lays. */
function dodge(body: BotBody, field: TongLieuField, side: SideId, from: ArenaPoint, now: number, random: () => number) {
  const fire = field.structures().find(mob => mob.side !== side && mob.danger && now < mob.danger.endsAt &&
    gap(from, mob.danger.ground) < mob.danger.radius)?.danger;
  if (!fire || random() < 0.4) return false;
  const angle = Math.atan2(from.z - fire.ground.z, from.x - fire.ground.x) + (random() - 0.5);
  const away = fire.radius + DANGER_MARGIN;
  return body.world.perform({ type: "goTo", point: { x: fire.ground.x + Math.cos(angle) * away, z: fire.ground.z + Math.sin(angle) * away } }).ok;
}

/** One decision in the Tống Liêu match. */
export function thinkInTongLieu(body: BotBody, field: TongLieuField, self: TongLieuFighter, now: number, random: () => number) {
  const { side } = self;
  const phase = field.phase();
  if (phase !== "prep" && phase !== "fight") return;
  const from = body.world.combatState().position;
  if (body.world.combatState().player.hp > 0 && dodge(body, field, side, from, now, random)) return;
  const duty = body.duty ?? body.order;
  const role = duty % DUTIES;
  body.storming = role < PUSHERS;
  if (battle(body, field, self, now, random) || phase === "prep") return;
  const push = () => towerGoal(field, side, duty) ?? cauldronGoal(field, side, duty);
  const goal = role < PUSHERS ? push()
    : role < PUSHERS + CAPTURERS ? cauldronGoal(field, side, duty)
      : guardGoal(field, side, duty, from, now) ?? push();
  if (!goal || gap(goal, field.camp(otherSide(side)).camp) < CAMP_RADIUS) return;
  march(body, goal, now, random, field.terrain);
}
