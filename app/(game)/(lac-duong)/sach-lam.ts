import type { GameMapId } from "./game-maps";

export const SACH_LAM = { id: "sach-lam", name: "Sách Lâm", model: 65, point: { x: 46, z: 56 }, heading: 5.0613 };

const LINES = [
  "Thư viện Tùng Dương đang bị kiếm khách Bạch Lâm Hy chiếm giữ. Nếu các hạ muốn giúp một tay, hãy thử đến trước cửa thư viện.",
  "Tại hạ vừa từ thư viện trở về. Bạch Lâm Hy đã chặn cửa, chẳng cho thư sinh lui tới. Xin các hạ đến đó hỏi rõ đầu đuôi.",
  "Kiếm khách Nga My ấy đang giữ cửa thư viện. Hễ thấy y sắp cạn Huyết, các hạ hãy đề phòng y áp sát rồi vận Thanh Tâm.",
  "Mấy hôm nay tiếng kiếm át cả tiếng đọc sách trên Tung Sơn. Các hạ đến gần thư viện sẽ nghe tiếng kiếm của Bạch Lâm Hy.",
  "Thư sinh trong núi đang chờ ngày mở lại thư viện. Muốn gặp Bạch Lâm Hy, các hạ thử tìm quanh lối vào thư viện.",
];

const ARENA_LINES = [
  "Bạch Lâm Hy đang chờ người tỷ thí ở lôi đài Lạc Dương. Các hạ muốn gặp y thì đến đó.",
  "Kiếm khách Nga My ấy đã tới lôi đài Lạc Dương. Khi y sắp cạn Huyết, hãy đề phòng y áp sát rồi vận Thanh Tâm.",
  "Nếu các hạ muốn so kiếm với Bạch Lâm Hy, hãy tìm y quanh lôi đài Lạc Dương.",
];

export function sachLamDialogue(bossMap: GameMapId | undefined, previous: number, random = Math.random) {
  const lines = bossMap === "luoyang" ? ARENA_LINES : LINES;
  const choices = lines.map((_, index) => index).filter(index => index !== previous);
  const index = choices[Math.floor(random() * choices.length)];
  const text = lines[index] + " Nghe đâu người kích sát y có cơ hội nhận phiếu dùng Auto Rồng Việt 1 tháng khi máy chủ còn phiếu.";
  return { index, text };
}
