import assert from "node:assert/strict";
import { test } from "node:test";
import { chatParts, FACE_PAGES } from "../app/(game)/(lac-duong)/chat-text";
import { createChatRoom, type ChatPlayer } from "../lib/luoyang-online/chat-room";
import { CHAT_MAX_LENGTH } from "../lib/luoyang-online/chat";
import { parseGameMessage } from "../lib/luoyang-online/protocol";

function player(name: string, fields: Partial<ChatPlayer> = {}): ChatPlayer {
  return { accountId: name, id: name, name, map: "luoyang", position: { x: 0, z: 0 }, challenging: false,
    level: 89, schoolId: 2, ...fields };
}

test("chat shares the authenticated sequence and accepts only a bounded message and a channel", () => {
  const base = { type: "chat", seq: 7 };
  const chat = { channel: "near", text: "#GChào bạn #1 " };
  assert.deepEqual(parseGameMessage({ ...base, chat }), { ...base, chat });
  assert.equal(parseGameMessage({ ...base, chat: { ...chat, sender: "Hạ Vân" } }), null);
  assert.equal(parseGameMessage({ ...base, chat: { ...chat, channel: "system" } }), null);
  assert.equal(parseGameMessage({ ...base, chat: { ...chat, text: "x".repeat(CHAT_MAX_LENGTH + 1) } }), null);
  assert.equal(parseGameMessage({ ...base, chat: { ...chat, text: "x\u0000" } }), null);
});

test("near chat follows visible range and challenge isolation, and world and school use their own audiences", () => {
  const room = createChatRoom(72);
  const sender = player("Vân");
  const near = player("Linh", { position: { x: 72, z: 0 }, schoolId: 8 });
  const far = player("Khánh", { position: { x: 72.1, z: 0 } });
  const otherMap = player("Hà", { map: "songshan" });
  const challenge = player("Liên", { challenging: true });
  const players = [sender, near, far, otherMap, challenge];
  const local = room.route(sender, players, { channel: "near", text: "Xin chào" }, 1000);
  assert.ok(local.ok);
  assert.deepEqual(local.recipients, [sender, near]);
  const isolated = room.route(challenge, players, { channel: "near", text: "Xin chào" }, 1000);
  assert.ok(isolated.ok);
  assert.deepEqual(isolated.recipients, [challenge]);
  const world = room.route(sender, players, { channel: "scene", text: "Chào mọi người" }, 1000);
  assert.ok(world.ok);
  assert.deepEqual(world.recipients, players);
  const school = room.route(sender, players, { channel: "menpai", text: "Chào đồng môn" }, 1000);
  assert.ok(school.ok);
  assert.deepEqual(school.recipients, [sender, far, otherMap, challenge]);
});

test("private messages match the full online name and never reach a bystander", () => {
  const room = createChatRoom(72);
  const sender = player("Vân");
  const bystander = player("Linh");
  const target = player("Linh An", { map: "songshan" });
  const players = [sender, bystander, target];
  const sent = room.route(sender, players, { channel: "near", text: "/linh an #GXin chào" }, 1000);
  assert.ok(sent.ok);
  assert.equal(sent.message.channel, "private");
  assert.equal(sent.message.target, "Linh An");
  assert.equal(sent.message.text, "#GXin chào");
  assert.deepEqual(sent.recipients, [sender, target]);
  assert.deepEqual(room.route(sender, players, { channel: "near", text: "/missing Xin chào" }, 2000),
    { ok: false, code: "chat_target" });
});

test("profanity is rejected in every channel without spending the sender's cooldown", () => {
  const room = createChatRoom(72);
  const sender = player("Vân");
  const target = player("Linh An");
  const players = [sender, target];
  const cases = [
    ["near", "địt mẹ", "Xin chào"],
    ["scene", "What the FUCK?", "Join my class"],
    ["menpai", "vãi lồn", "Đeo kiếm đi"],
    ["private", "/Linh An đồ chó", "/Linh An vào đội nhé"],
  ] as const;

  for (const [channel, blocked, allowed] of cases) {
    const rejected = room.route(sender, players, { channel, text: blocked }, 1000);
    assert.deepEqual(rejected, {
      ok: false, code: "chat_profanity", message: "Tin nhắn chứa từ ngữ dung tục. Vui lòng sửa nội dung.",
    });
    assert.ok(room.route(sender, players, { channel, text: allowed }, 1000).ok, allowed);
  }
});

test("profanity checks visible Unicode text and common altered spellings", () => {
  const room = createChatRoom(72);
  const sender = player("Vân");
  const players = [sender];

  for (const text of ["LỒN".normalize("NFD"), "du ma", "vcl", "fu#Gck", "l#cFF0000ồn", "ｂｉｔｃｈ",
    "sh\u200Bit", "f.u.c.k", "f u c k", "sh!t!", "b1tch", "f*ck", "l0n", "c4c", "c@c", "dcm123"]) {
    const result = room.route(sender, players, { channel: "near", text }, 1000);
    assert.equal(result.ok ? "sent" : result.code, "chat_profanity", text);
  }
});

test("moderation preserves ordinary Vietnamese, English word boundaries and chat markup", () => {
  const room = createChatRoom(72);
  const sender = player("Vân");
  const target = player("Dick An");
  const players = [sender, target];
  const allowed = [
    "Các bạn đi đường lớn, mình đến buổi tối.",
    "cac ban deo kiem, minh den buoi toi",
    "Đủ mà, nhớ mang cái lon.",
    "Our class needs an assassin. DM me.",
    "Chờ 45s ở tọa độ 455, 258 và mang item 400455.",
    "#GChào bạn#n #1 Mình tới rồi.",
    "##123 press this button",
  ];

  for (const [index, text] of allowed.entries()) {
    const result = room.route(sender, players, { channel: "near", text }, index * 3000);
    assert.ok(result.ok, text);
    assert.equal(result.message.text, text);
  }

  const privateChat = room.route(sender, players, { channel: "near", text: "/Dick An Chào bạn" }, 0);
  assert.ok(privateChat.ok);
  assert.deepEqual(privateChat.recipients, [sender, target]);
});

test("the native channel intervals apply per character through reconnect and include the starter override", () => {
  const room = createChatRoom(72);
  const sender = player("Vân");
  const reopened = { ...sender, id: "another socket" };
  assert.ok(room.route(sender, [sender], { channel: "near", text: "1" }, 1000).ok);
  assert.deepEqual(room.route(reopened, [reopened], { channel: "near", text: "2" }, 3999), { ok: false, code: "chat_too_fast" });
  assert.ok(room.route(reopened, [reopened], { channel: "near", text: "3" }, 4000).ok);
  assert.ok(room.route(sender, [sender], { channel: "scene", text: "1" }, 1000).ok);
  assert.deepEqual(room.route(sender, [sender], { channel: "scene", text: "2" }, 30999), { ok: false, code: "chat_too_fast" });
  assert.ok(room.route(sender, [sender], { channel: "scene", text: "3" }, 31000).ok);

  const starter = player("Khánh", { level: 10 });
  assert.ok(room.route(starter, [starter], { channel: "near", text: "1" }, 1000).ok);
  assert.deepEqual(room.route(starter, [starter], { channel: "near", text: "2" }, 60999), { ok: false, code: "chat_too_fast" });
  assert.ok(room.route(starter, [starter], { channel: "near", text: "3" }, 61000).ok);
  assert.deepEqual(room.route(starter, [starter], { channel: "scene", text: "xin chào" }, 62000), { ok: false, code: "chat_world_level" });
});

test("the native face IDs and color runs survive mixed input and escaping", () => {
  assert.deepEqual(FACE_PAGES.map(page => page.faces.length), [100, 36, 36, 33, 36, 24, 9]);
  assert.deepEqual(chatParts("#GChào #1 #cFF0000bạn ##1#r#709 #999"), [
    { text: "Chào ", style: { color: "#00ff00" } }, { face: 1 },
    { text: "bạn #1", style: { color: "#FF0000" } }, { break: true }, { face: 709 },
    { text: "#999", style: { color: "#FF0000" } },
  ]);
  assert.deepEqual(chatParts("#Rr#Gg#Bb#Kk#Pp#Hh#Ii#Yy#Ww").map(part => "style" in part ? part.style.color : null),
    ["#ffc0cb", "#00ff00", "#00b4ff", "#000000", "#ff99cc", "#00ffff", "#ffffcc", "#ffff00", "#ffffff"]);
  assert.deepEqual(chatParts("#Gx#gFF0FA0y#lz").map(part => "style" in part ? part.style.color : null),
    ["#00ff00", ["#FF0", "#FA0"], "#00ff00"]);
});
