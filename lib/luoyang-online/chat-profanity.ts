import { chatParts } from "../../app/(game)/(lac-duong)/chat-format";

const VIETNAMESE_WORDS = new Set([
  "địt", "đụ", "đù", "đéo", "đếch", "đệch", "đĩ", "lồn", "loz", "lồz", "l0n",
  "cặc", "cẹc", "c4c", "cak", "cứt", "cức", "buồi", "đit", "dit", "djt",
  "duma", "dume", "ditme", "ditmay", "ditcon", "ditnhau", "deome", "conmemay",
  "vailon", "vailoz", "sucvat", "đm", "đcm", "đmm", "đkm", "dcm", "dcmm", "dmm", "dkm",
  "vcl", "vkl", "vl", "clgt", "clm", "clmm",
]);

// Accented words stay distinct. Unaccented spellings with common meanings are matched in phrases.
const VIETNAMESE_PHRASES = new Set([
  "du ma", "du me", "du má", "du mẹ", "deo me", "deo may", "dm mày", "dm may", "dm mẹ",
  "vai lon", "vai loz", "vãi lon", "vay lon", "vay loz", "đồ chó", "thằng chó", "thang cho",
  "đồ ngu", "do ngu", "súc vật", "suc vat", "khốn nạn", "khon nan", "khốn kiếp", "khon kiep", "mẹ kiếp", "me kiep",
]);

const ENGLISH_WORDS = new Set([
  "fuck", "fucks", "fuckin", "fucking", "fucker", "fuckers", "fucked", "fuckhead", "fuckheads", "fuckface", "fuckoff", "fvck",
  "motherfuck", "motherfucker", "motherfuckers", "motherfucking", "motherfuckin",
  "shit", "shits", "shitty", "shittier", "shittiest", "shitting", "shithead", "shitheads", "bullshit", "dipshit", "horseshit", "batshit",
  "ass", "asses", "asshole", "assholes", "arse", "arsehole", "arseholes", "dumbass", "dumbasses", "jackass", "jackasses",
  "bitch", "bitches", "bitchy", "bitched", "bitching", "cunt", "cunts", "bastard", "bastards",
  "dick", "dicks", "dickhead", "dickheads", "dickless", "cock", "cocks", "cocksucker", "cocksuckers",
  "piss", "pisses", "pissed", "pissing", "pussy", "pussies", "prick", "pricks", "twat", "twats",
  "whore", "whores", "slut", "sluts", "slutty", "wank", "wanker", "wankers", "wanking", "bollock", "bollocks",
  "douchebag", "douchebags", "damn", "damned", "goddamn", "goddamned", "stfu", "gtfo",
  "faggot", "faggots", "nigger", "niggers", "nigga", "niggas", "retard", "retards", "retarded",
]);

const WORDS = /[\p{L}\p{M}\p{N}]+/gu;
const MASKED_WORD = /(?<![\p{L}\p{M}\p{N}])(?:f\*+ck(?:s|in|ing|er|ers|ed)?|sh\*+t(?:s|ty|head)?|b\*+tch(?:es|y)?|c\*+nt(?:s)?|a\*+hole(?:s)?|c[@*]c|l\*+n|đ\*+t)(?![\p{L}\p{M}\p{N}])/u;
const INLINE_SEPARATOR = /(?<=[\p{L}\p{M}\p{N}])[\p{Pd}._·]+(?=[\p{L}\p{N}])/gu;
const SPELLED_WORD = /(?<![\p{L}\p{M}\p{N}])(?:[\p{L}\p{N}] +){2,}[\p{L}\p{N}](?![\p{L}\p{M}\p{N}])/gu;
const LEET_CHARACTERS: Readonly<Record<string, string>> = {
  "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", "!": "i", "$": "s",
};

function hasBlockedWords(text: string) {
  const words = text.match(WORDS) ?? [];
  return words.some((word, index) => {
    const next = words[index + 1];
    const core = word.replace(/^\d+|\d+$/g, "");
    const latin = core.normalize("NFD").replace(/\p{M}/gu, "");
    return VIETNAMESE_WORDS.has(word) || VIETNAMESE_WORDS.has(core) || ENGLISH_WORDS.has(latin) ||
      (next !== undefined && VIETNAMESE_PHRASES.has(word + " " + next));
  });
}

export function containsChatProfanity(text: string) {
  const visible = chatParts(text).map(part => "text" in part ? part.text : " ").join("");
  const normalized = visible.replace(/\p{Default_Ignorable_Code_Point}/gu, "").normalize("NFKC").toLowerCase();
  if (hasBlockedWords(normalized) || MASKED_WORD.test(normalized)) return true;

  const joined = normalized.replace(INLINE_SEPARATOR, "").replace(SPELLED_WORD, word => word.replaceAll(" ", ""));
  // Decode digits inside words so positions and timers such as 455 and 45s remain valid.
  const leet = joined.replace(/[@!$](?=[\p{L}\p{N}])/gu, char => LEET_CHARACTERS[char])
    .replace(WORDS, word => /\p{L}.*\p{L}/u.test(word) ? word.replace(/[013457]/g, char => LEET_CHARACTERS[char]) : word);
  return (joined !== normalized && hasBlockedWords(joined)) || (leet !== joined && hasBlockedWords(leet));
}
