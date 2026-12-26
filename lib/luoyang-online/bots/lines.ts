/** What bots say. `{ten}` is another character's name and `{bang}` a guild's. */
export const BOT_LINES = {
  arrive: [
    "Tới rồi đây, hôm nay ai cản nổi {bang}?", "{bang} điểm danh, anh em vào đủ chưa?", "Mở hàng thôi anh em ơi!",
    "Vào sau mà xem ta quét sạch bản đồ này.", "Chiến trường vắng thế, bên kia sợ rồi à?", "Giữ cổng cho chắc, đừng để tụi nó tràn vào.",
  ],
  rally: ["Đợi đủ người rồi lên boss một lượt!", "Khoan hãy đi, chờ anh em chút.", "Đứng gần nhau, đừng đi lẻ!", "Chờ anh em hồi sinh rồi đi chung."],
  march: ["Đủ người rồi, lên boss thôi!", "{bang} xuất phát, bám sát nhau!", "Đi chung nào, đừng ai tách đoàn!"],
  taunt: [
    "Đánh kiểu đó thì về Lạc Dương luyện thêm đi!", "Có giỏi thì đứng lại, chạy hoài vậy?", "{bang} chỉ có thế thôi sao?",
    "Lên hết đi, ta chấp cả bang!", "Đồ đẹp mà tay chậm quá bạn ơi.", "Sao im re vậy, hết khí rồi hả?",
    "Ai dám ra đây solo một trận?", "Đứng xa bắn lén hoài, lại gần đây xem nào!", "Bang các ngươi còn ai biết đánh không?",
    "Né giỏi đó, mà né được mấy chiêu nữa?", "Bình máu sắp cạn chưa bạn hiền?", "Đông vậy mà không ăn nổi một mình ta à?",
  ],
  kill: [
    "{ten} nằm nghỉ chút nhé!", "Một mạng! Tiếp theo là ai?", "Tiễn {ten} về cổng, khỏi cảm ơn.", "{ten} ơi, đứng dậy đánh tiếp đi!",
    "Dễ quá, còn ai nữa không?", "Hẹn {ten} mười mấy giây nữa gặp lại.", "Đã bảo đừng lại gần mà không nghe.",
  ],
  death: [
    "Khoan, vừa rồi bị khống chế nên không tính!", "Đánh hội đồng thì hay ho gì.", "Lag quá, chờ ta quay lại!", "Nhớ mặt rồi nha {bang}.",
    "Hồi máu đâu, Nga My đâu rồi?", "Chờ đó, ta ra cổng là quay lại ngay.", "Lại nữa hả trời!",
  ],
  boss: [
    "Tập trung đánh boss đi anh em!", "Boss sắp gục rồi, đừng để bang kia cướp!", "Một nửa giữ người, một nửa đánh boss!",
    "Ai cướp boss thì đừng trách!", "Canh máu boss, chuẩn bị dồn chiêu!",
  ],
  heal: ["Lại gần đây ta bơm máu cho.", "Máu đầy rồi đó, lên tiếp đi!", "Đừng chạy xa quá, ta không với tới.", "Có Nga My ở đây, cứ yên tâm mà đánh."],
  city: [
    "Có ai đi Cổ Chiến Trường không, vào chung cho vui.", "Hôm nay Lạc Dương đông vui ghê.", "Ai có ngọc cấp 7 nhượng lại không?",
    "Vừa ép ngọc xịt, buồn quá.", "Boss bang chiến lúc nào ra vậy mọi người?", "Tung Sơn dạo này rơi đồ được không nhỉ?",
    "Ai solo lôi đài không, vào gửi lời mời đi!", "Treo máy mà cũng bị rủ đi đánh nhau.",
  ],
  reply: [
    "Ừ, có gì không bạn?", "Đang bận tay, đánh xong nói chuyện nhé.", "Nói nhiều quá, vào chiến trường gặp nhau!", "Haha, để xem.",
    "Rủ thêm người vào chơi cho vui đi bạn.", "Đợi chút, đang bơm máu.", "Bạn bang nào đó?",
  ],
} as const;
export type BotMood = keyof typeof BOT_LINES;

const SURNAMES = ["Lý", "Trương", "Tiêu", "Mộ", "Đoàn", "Lâm", "Sở", "Diệp", "Tần", "Hàn", "Bạch", "Tống", "Cố", "Lục", "Ngụy", "Tạ"];
const GIVEN = {
  male: ["Thiên Vũ", "Vô Kỵ", "Phong", "Trường Ca", "Hạo", "Kiếm Nam", "Vân Phi", "Nhất Đao", "Thanh", "Tử Long", "Cuồng", "Bất Phàm"],
  female: ["Uyển Nhi", "Nguyệt", "Thanh Tuyết", "Băng Tâm", "Yên", "Linh San", "Tiểu Vũ", "Như Mộng", "Sương", "Hồng Lăng", "Tố Tố", "Dao"],
};

export function botName(gender: "male" | "female", taken: ReadonlySet<string>, random: () => number, limit: number) {
  const names = SURNAMES.flatMap(surname => GIVEN[gender].map(given => `${surname} ${given}`))
    .filter(name => name.length <= limit && !taken.has(name));
  return names[Math.floor(random() * names.length)];
}

export function botLine(mood: BotMood, random: () => number, names: { ten?: string; bang?: string } = {}) {
  const lines = BOT_LINES[mood].filter(line => (!line.includes("{ten}") || names.ten) && (!line.includes("{bang}") || names.bang));
  return lines[Math.floor(random() * lines.length)].replace("{ten}", names.ten ?? "").replace("{bang}", names.bang ?? "");
}
