import { CHARACTER_NAME_MAX, CHARACTER_OPTIONS, HAIR_COLORS, type LuoyangCharacter } from "./luoyang-character";

const USERNAME = /^[a-z0-9_.-]{3,32}$/;
export const LUOYANG_PASSWORD_MIN = 6;
export const LUOYANG_PASSWORD_MAX = 128;
const DIGIT_LETTERS: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t" };

const PROFANITY = /địt|lồn|cặc|đéo|đĩ|đụ(?!ng)|đùmẹ|buồi|(?:đồ|con)chó/;
const PROFANE_PHRASE = /ditme|ditcon|ditnhau|duma|dume|deome|conmemay|vailon|vailoz|sucvat|fuck|bitch|shit|cunt/;
const PROFANE_WORD = /^(?:dit|lon|loz|cac|deo|buoi|dcm|dcmm|dm|dmm|vcl|vl|cc)$/;

function replaceDigits(value: string) {
  return value.replace(/[013457]/g, digit => DIGIT_LETTERS[digit]);
}

function foldVietnamese(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d");
}

export function validateLuoyangCredentials(input: Record<string, unknown>) {
  const username = typeof input.username === "string" ? input.username.trim().toLowerCase() : "";
  const { password } = input;
  if (!USERNAME.test(username)) return "Tên đăng nhập cần 3–32 ký tự, gồm chữ cái, số, dấu chấm, gạch dưới hoặc gạch ngang.";
  if (typeof password !== "string" || !password.trim() || !password.isWellFormed() ||
      password.length < LUOYANG_PASSWORD_MIN || password.length > LUOYANG_PASSWORD_MAX) {
    return "Mật khẩu cần từ 6 đến 128 ký tự.";
  }
  return { username, password };
}

export function validateLuoyangName(value: unknown): { name: string } | string {
  const name = typeof value === "string" ? value.normalize("NFKC").trim().replace(/ +/g, " ") : "";
  const length = [...name].length;
  if (length < 2 || length > CHARACTER_NAME_MAX || !/^[\p{Script=Latin}0-9]+(?: [\p{Script=Latin}0-9]+)*$/u.test(name)) {
    return `Tên nhân vật cần 2–${CHARACTER_NAME_MAX} ký tự, gồm chữ cái, số hoặc khoảng trắng.`;
  }
  const lower = name.toLowerCase();
  const compact = replaceDigits(lower.replaceAll(" ", ""));
  if (/thi[eê]n/.test(compact)) return "Tên nhân vật không được chứa “Thiên”.";

  const words = name.replace(/(\p{Ll})(\p{Lu})/gu, "$1 $2").toLowerCase().split(" ");
  const profaneWord = [...words, lower.replaceAll(" ", "")].some(word => {
    const folded = foldVietnamese(word);
    return PROFANE_WORD.test(folded.replace(/\d+$/, "")) || PROFANE_WORD.test(replaceDigits(folded));
  });
  if (profaneWord || PROFANITY.test(compact) || PROFANE_PHRASE.test(foldVietnamese(compact))) {
    return "Tên nhân vật chứa từ dung tục. Vui lòng chọn tên khác.";
  }
  return { name };
}

export function validateLuoyangCharacter(input: Record<string, unknown>): LuoyangCharacter | string {
  const checkedName = validateLuoyangName(input.name);
  if (typeof checkedName === "string") return checkedName;

  const { gender, hairId, faceId, hairColor, avatarId } = input;
  if (gender !== "male" && gender !== "female") return "Vui lòng chọn giới tính.";
  const options = CHARACTER_OPTIONS[gender];
  if (typeof hairId !== "number" || !options.hair.some(option => option.id === hairId)) return "Kiểu tóc không hợp lệ.";
  if (typeof faceId !== "number" || !options.face.some(option => option.id === faceId)) return "Khuôn mặt không hợp lệ.";
  if (typeof avatarId !== "number" || !options.avatar.some(option => option.id === avatarId)) return "Ảnh đại diện không hợp lệ.";
  if (typeof hairColor !== "string" || !Object.hasOwn(HAIR_COLORS, hairColor)) return "Màu tóc không hợp lệ.";
  return { ...checkedName, gender, hairId, faceId, avatarId, hairColor: hairColor as LuoyangCharacter["hairColor"] };
}
