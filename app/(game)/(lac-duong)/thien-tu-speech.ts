import type { CombatEvent, CombatState } from "@/lib/lac-duong-combat/model";
import {
  isThienTuGuard, THIEN_DAO, THIEN_NHAT, THIEN_TAM, THIEN_TU, THIEN_TU_GUARDS, THIEN_TU_REFUSAL, THIEN_TU_ROSTER, THIEN_Y,
  type BossId, type GuardId, type ThienTuGuardPhase, type ThienTuPhase,
} from "@/lib/lac-duong-combat/thien-tu";

export type ThienTuSpeech = { speaker: BossId | GuardId; text: string; at: number };

const SPEECH_LIFE_MS = 7_000; // TLBB_Look_CreatureBoard / __auto_paopao__
const HEALS = [
  "Giữ vững thế thủ thêm một nhịp. Để muội hồi Huyết rồi chúng ta cùng phản công.",
  "Lùi về phía muội một bước. Hồi đủ Huyết rồi hãy quay lại giao đấu.",
];
const COVER = [
  "Thiên Ý, tranh thủ hồi Huyết. Ta sẽ giữ chân các hạ trong chốc lát.",
  "Để ta cản đường các hạ. Hai người hãy nhân lúc này mà chỉnh lại thế trận.",
];
const EVADE = [
  "Ta lùi một nhịp để tránh chiêu này. Các hạ hãy coi chừng đòn kế tiếp.",
  "Chiêu ấy hay lắm. Ta sẽ đổi hướng rồi quay lại thử sức với các hạ.",
];
const CHALLENGE = [
  "Mời các hạ xuất chiêu. Ta sẽ thử vài đường võ với các hạ trước.",
  "Hãy cho ta thấy bản lĩnh của các hạ.",
];
const CALL_RETAINERS = ["Thiên Ý, Thiên Đạo, vào thế!"];
const GREETING = [
  "Ta đang tìm người có bản lĩnh. Các hạ có muốn cùng ta và hai hộ vệ thử vài đường võ?",
  "Nếu các hạ muốn rèn luyện võ công, hãy lại gần. Ta và hai hộ vệ đang chờ người thử sức.",
];
const DEFEAT = [
  "Các hạ cứ hồi sức trước. Khi đã sẵn sàng, hãy quay lại tỷ thí với chúng ta từ đầu.",
  "Trận vừa rồi đã phân thắng bại. Ta sẽ chờ các hạ hồi sức rồi thử tài thêm lần nữa.",
];
const SPARRING: Record<BossId, readonly string[]> = {
  [THIEN_TU]: ["Các hạ đổi thế nhanh đấy. Thử xem còn giữ được nhịp khi ta áp sát không."],
  [THIEN_Y]: ["Muội sẽ yểm trợ từ phía sau. Hai người cứ giữ vững thế trận."],
  [THIEN_DAO]: ["Thiên Ý, cứ giữ vị trí. Ta sẽ vòng sang bên kia để hỗ trợ Thiên Tử."],
};

type Cue = { speaker: BossId; lines: readonly string[] };

function cueFor(event: CombatEvent): Cue | undefined {
  if (event.source === THIEN_Y && event.kind === "heal" && event.target !== THIEN_Y) {
    return { speaker: THIEN_Y, lines: HEALS };
  }
  if (event.kind !== "cast") return;
  if (event.source === THIEN_DAO && (event.skillId === 435 || event.skillId === 455)) {
    return { speaker: THIEN_DAO, lines: ["Ta sẽ cản các hạ ở đây. Thiên Ý, tranh thủ hồi Huyết cho Thiên Tử."] };
  }
  if (event.source === THIEN_TU && event.skillId === 525) return { speaker: THIEN_TU, lines: COVER };
  if (event.source === THIEN_Y && event.skillId === 420) {
    return { speaker: THIEN_Y, lines: ["Muội tạm thủ thế để tránh đòn. Thiên Đạo, giúp muội giữ bên này một lát."] };
  }
  if (event.source && (event.skillId === 248 || [27, 28, 31].includes(event.skillId ?? 0))) {
    const speaker = THIEN_TU_ROSTER.find(boss => boss.id === event.source)?.id;
    if (speaker) return { speaker, lines: EVADE };
  }
}

export function createThienTuSpeech(random = Math.random) {
  let message: (ThienTuSpeech & { speaker: BossId }) | undefined;
  let phase: ThienTuPhase = "waiting";
  let lastEvent = 0;
  let nextSpeech = 0;
  let greetingSaid = false;
  let retainersCalled = false;

  function say(cue: Cue, now: number) {
    message = { speaker: cue.speaker, text: cue.lines[Math.floor(random() * cue.lines.length)], at: now };
    nextSpeech = now + SPEECH_LIFE_MS + 500;
  }

  return {
    get current() { return message; },
    update(now: number, nextPhase: ThienTuPhase, state: CombatState, retainersActive: boolean,
      nearby: (id: BossId) => boolean, canChallenge = true) {
      const newEvents = state.events.filter(event => event.id > lastEvent && event.at >= now - 1_000);
      lastEvent = state.nextId - 1;
      if (message && (now >= message.at + SPEECH_LIFE_MS || !nearby(message.speaker))) message = undefined;
      const living = THIEN_TU_ROSTER.filter(boss => nearby(boss.id) &&
        (nextPhase !== "fighting" || retainersActive || boss.id === THIEN_TU)).map(boss => boss.id);
      const nextSpeaker = living[Math.floor(random() * living.length)];
      if (nextPhase !== phase) {
        phase = nextPhase;
        if (phase === "fighting") {
          retainersCalled = false;
          say({ speaker: THIEN_TU, lines: CHALLENGE }, now);
          return message;
        }
        if (phase === "lost" && nextSpeaker) {
          say({ speaker: living.includes(THIEN_TU) ? THIEN_TU : nextSpeaker, lines: DEFEAT }, now);
          return message;
        }
        if (phase === "waiting") {
          greetingSaid = false;
          nextSpeech = now;
        }
      }
      if (phase === "waiting") {
        if (!nearby(THIEN_TU)) greetingSaid = false;
        else if (!greetingSaid && state.player.hp > 0 && now >= nextSpeech) {
          greetingSaid = true;
          say({ speaker: THIEN_TU, lines: canChallenge ? GREETING : [THIEN_TU_REFUSAL] }, now);
        }
      } else if (phase === "fighting" && retainersActive && !retainersCalled) {
        retainersCalled = true;
        if (living.includes(THIEN_TU)) say({ speaker: THIEN_TU, lines: CALL_RETAINERS }, now);
      } else if (phase === "fighting" && nextSpeaker && now >= nextSpeech) {
        const cue = newEvents.map(cueFor).find(candidate => candidate && nearby(candidate.speaker));
        if (cue) say(cue, now);
        else if (now >= nextSpeech + 2_000 && random() < 0.6) say({ speaker: nextSpeaker, lines: SPARRING[nextSpeaker] }, now);
        else if (now >= nextSpeech + 2_000) nextSpeech = now + 450;
      }
      return message;
    },
  };
}

const GUARD_LINES = {
  [THIEN_NHAT]: ["Ai đến cửa? Thiên Tâm, cùng ta chặn đường!", "Muốn vào gặp Thiên Tử, trước hết hãy thử võ công của ta!",
    "Các hạ còn sức thì cứ tiến lên!"],
  [THIEN_TAM]: ["Dừng bước! Cửa này do ta và Thiên Nhật trấn giữ.", "Thiên Nhật, ta chặn lối này. Huynh hãy áp sát!",
    "Thử vượt qua đường kiếm này xem!"],
};
const GUARD_COVER = {
  [THIEN_NHAT]: ["Thiên Tâm, huynh mau dùng đan. Ta giữ chân hắn!", "Ta khóa đường tiến. Thiên Tâm, hồi Huyết đi!"],
  [THIEN_TAM]: ["Thiên Nhật, tranh thủ hồi Huyết!", "Để ta giữ chân hắn. Thiên Nhật, huynh cứ thi triển!"],
};
const GUARD_HEALS = {
  [THIEN_NHAT]: ["Hồi Huyết xong rồi, tiếp tục giữ cửa!", "Giữ vững thế trận. Ta đã kịp hồi Huyết!"],
  [THIEN_TAM]: ["Ta đã dùng đan, cùng lên nào!", "Đã hồi sức. Ta trở lại giữ cửa đây!"],
};

export function createThienTuGuardSpeech(random = Math.random) {
  let message: (ThienTuSpeech & { speaker: GuardId }) | undefined;
  let lastEvent = 0;
  let nextSpeech = 0;

  return (now: number, phase: ThienTuGuardPhase, state: CombatState, nearby: (id: GuardId) => boolean) => {
    if (phase !== "fighting") {
      message = undefined;
      lastEvent = state.nextId - 1;
      nextSpeech = now;
      return;
    }
    if (message && (now - message.at >= SPEECH_LIFE_MS || !nearby(message.speaker))) message = undefined;
    const events = state.events.filter(event => event.id > lastEvent && event.at >= now - 1_000);
    lastEvent = state.nextId - 1;
    if (now < nextSpeech || state.player.hp <= 0) return message;
    const living = THIEN_TU_GUARDS.filter(guard => state.mobs?.[guard.id]?.hp && nearby(guard.id));
    if (!living.length) return message;
    const cue = events.findLast(event => living.some(guard => guard.id === event.source &&
      (event.kind === "heal" || (event.kind === "cast" && event.phase === "release" && guard.control.some(id => id === event.skillId)))));
    const speaker = cue?.source && isThienTuGuard(cue.source) ? cue.source : living[Math.floor(random() * living.length)].id;
    const lines = cue?.kind === "heal" ? GUARD_HEALS[speaker] : cue ? GUARD_COVER[speaker] : GUARD_LINES[speaker];
    message = { speaker, at: now, text: lines[Math.floor(random() * lines.length)] };
    nextSpeech = now + SPEECH_LIFE_MS + 700;
    return message;
  };
}
