import { useEffect, useRef, useState } from "react";
import { BitmapText, BitmapWords } from "./hud-font";
import { NpcMenuWindow } from "./npc-menu-window";
import "./guide-dialog.css";

type Topic = { id: string; label: string; keys?: readonly (readonly [string, string])[]; lines?: readonly string[] };

const TOPICS: readonly Topic[] = [
  {
    id: "start",
    label: "Bắt đầu chơi",
    lines: [
      "1. Gặp Triệu Thiên Sư ở lôi đài Lạc Dương để gia nhập một môn phái.",
      "2. Gặp Quân Nhu Quan ở lôi đài để nhận miễn phí trọn bộ trang bị hợp phái. Mỗi nhân vật nhận một lần. Muốn mua thêm, mở Nguyên bảo cạnh bản đồ nhỏ.",
      "3. Mở Kỹ năng, chọn tâm pháp rồi kéo chiêu thức xuống thanh phím tắt.",
      "4. Thử chiêu với Cọc Gỗ Luyện Võ ở giữa lôi đài.",
      "5. Mua thuốc, rồi sang Tung Sơn đánh quái để kiếm vàng, KNB và trang bị.",
      "Muốn tìm ai, bấm Tiên nhân chỉ lộ dưới bản đồ nhỏ rồi chọn tên để tự đi tới.",
    ],
  },
  {
    id: "keys",
    label: "Phím và chuột",
    keys: [
      ["Chuột trái", "Đi tới, nói chuyện, chọn và đánh mục tiêu"],
      ["Chuột phải", "Giữ và kéo để xoay góc nhìn"],
      ["Con lăn", "Phóng to, thu nhỏ"],
      ["W A S D", "Đi. Dùng phím mũi tên cũng được"],
      ["Space", "Nhảy"],
      ["Ctrl + chuột", "Khinh công tới điểm bấm"],
      ["R", "Lên hoặc xuống ngựa"],
      ["F1 - F10", "Dùng ô phím tắt chính"],
      ["Alt + 1 - 0", "Dùng ô phím tắt phụ"],
      ["Alt + A", "Tay nải"],
      ["Alt + C", "Nhân vật"],
      ["Tab, M", "Bản đồ khu vực"],
      ["Esc", "Hủy chiêu, bỏ mục tiêu, đóng cửa sổ"],
    ],
  },
  {
    id: "school",
    label: "Môn phái và kỹ năng",
    lines: [
      "Có 9 môn phái: Thiếu Lâm, Minh Giáo, Cái Bang, Võ Đang, Nga My, Tinh Túc, Thiên Long, Thiên Sơn và Tiêu Dao.",
      "Gia nhập xong là có ngay bộ chiêu của phái. Muốn đổi phái, gặp lại Triệu Thiên Sư.",
      "Mỗi phái có một thanh phím tắt riêng, lúc đầu chỉ có đòn đánh thường ở F1. Kéo các chiêu còn lại vào ô trống.",
      "Rê chuột lên chiêu thức để xem tầm đánh, thời gian hồi và lượng Khí hoặc Nộ cần dùng.",
    ],
  },
  {
    id: "weapon",
    label: "Chọn vũ khí theo phái",
    lines: [
      "Bấm Nguyên bảo cạnh bản đồ nhỏ, vào Tiệm Trang Bị rồi chọn mục Thần khí. Mỗi món cấp 82 giá 350 KNB. Đúng loại thì được thêm sức công.",
      "Thiếu Lâm, Minh Giáo, Cái Bang: Dung Kim Lạc Nhật Đao. Bản cấp 102 là Đại Đường Côn Nhạc, Đại Hạ Long Tước, Đại Tần Phong Đích.",
      "Võ Đang, Nga My, Tinh Túc: Thu Thủy Vô Ngấn Kiếm. Bản cấp 102 là Đại Thương Trần Ảnh, Đại Chu Lam Dạ, Đại Tấn Tinh Ngân.",
      "Thiên Long, Thiên Sơn, Tiêu Dao: Vạn Hác Tùng Phong Phiến hoặc Bích Hải Ngân Đào Hoàn. Bản cấp 102 là Đại Hán Hoằng Cương, Đại Tùy Ngưng Sương, Đại Tống Quân Sầm.",
      "Thần khí cấp 102 không bán, chỉ boss sự kiện mới rơi.",
      "Thần khí có hiệu ứng riêng khi đánh trúng, xem trong bảng thông tin của món đồ.",
    ],
  },
  {
    id: "combat",
    label: "Đánh quái và hồi phục",
    lines: [
      "Bấm vào quái để chọn và đánh, rồi dùng chiêu bằng phím tắt. Vài chiêu cần bấm thêm một điểm trên mặt đất.",
      "Quái ở Tung Sơn. Bấm Tiên nhân chỉ lộ, chọn Bản đồ: Tung Sơn để đi tới cổng.",
      "Bấm vào túi rơi để nhặt đồ. Túi chỉ nằm trên đất một lúc.",
      "Kéo bình hồi từ Tay nải lên ô phím tắt để dùng nhanh. Mua thuốc ở Trương Minh Cảnh, hồi máu ở Long Bá Thiên.",
      "Nút Auto Rồng Việt cạnh bản đồ nhỏ có thể tự dùng thuốc, tự đánh và tự nhặt bọc.",
    ],
  },
  {
    id: "duel",
    label: "Tỷ võ lôi đài",
    lines: [
      "Bấm vào người chơi khác rồi chọn Mời lên lôi đài. Người đó đồng ý thì cả hai sang khu lôi đài riêng.",
      "Vào trận ai cũng đầy Huyết và Khí. Hết đếm ngược thì bấm vào đối thủ để đánh.",
      "Ai hết Huyết trước thì thua. Hết 5 phút thì người còn nhiều phần trăm Huyết hơn thắng.",
      "Xong trận, cả hai trở về chỗ cũ. Bấm Nhận thua để rời trận sớm.",
    ],
  },
  {
    id: "gear",
    label: "Trang bị và bảo thạch",
    lines: [
      "Nhấp phải món đồ trong Tay nải để mặc. Trong bảng Nhân vật, nhấp phải để tháo.",
      "Bành Hoài Ngọc khảm, gỡ và hợp thành bảo thạch. Tiệm Nguyên Bảo cạnh bản đồ nhỏ bán đồ bằng KNB.",
      "Đồ 11x và thần khí 102 không bán. Bạch Lâm Hy và boss bang chiến có thể rơi. Đồ 11x hiếm hơn đồ 8x, thần khí 102 còn hiếm hơn.",
      "Hiếm nhất là Trùng Lâu: Giới, Ngọc, Liên, Giáp và Kiên. Cấp 50 đã mặc được, luôn đủ chín dòng.",
      "Trùng Lâu Giới, Ngọc và Liên có cơ hội khống chế đối thủ khi đánh trúng. Trùng Lâu Giáp tăng giới hạn Huyết, Trùng Lâu Kiên giảm sát thương. Ngọc, Liên, Giáp và Kiên còn có bản Chân mạnh hơn.",
      "Điểm tiềm năng còn dư nằm trong bảng Nhân vật.",
    ],
  },
  {
    id: "war",
    label: "Bang chiến",
    lines: [
      "Gặp Sứ Giả Bang Chiến ở lôi đài Lạc Dương, chọn bang rồi chọn một trong bốn cổng.",
      "Bấm Gọi bang chiến để mọi bang ở Lạc Dương chạy về Sứ Giả rồi vào trận. Mỗi bang tập hợp ở một cổng, đợi nhau rồi cùng lên boss.",
      "Trong Cổ Chiến Trường, người khác bang hiện tên đỏ và đánh được ngay. Mới vào có 10 giây bảo vệ, ra chiêu là hết.",
      "Đánh Boss Bang Chiến ở giữa bản đồ để nhận phần thưởng. Bang gây nhiều sát thương nhất được thêm cơ hội.",
      "Ngã xuống thì 15 giây sau hồi sinh tại cổng. Bấm Rời trận để về Lạc Dương.",
    ],
  },
  {
    id: "more",
    label: "Trân thú, sự kiện và boss",
    lines: [
      "Bấm Trân thú trên thanh dưới để xem và cho thú xuất chiến. Vân Diêu Diêu dạy kỹ năng cho thú.",
      "Gặp Hoanini ở Quảng trường Tiền Phủ để thắp Hoa Đăng mỗi ngày.",
      "Văn Vương ở lôi đài kể kỹ hơn về Hoa Đăng, Bạch Lâm Hy, Thiên Tử và cách kiếm tiền.",
    ],
  },
];

export function GuideDialog({ onClose }: { onClose: () => void }) {
  const [topic, setTopic] = useState<Topic>();
  const topicTitle = useRef<HTMLHeadingElement>(null);
  useEffect(() => { topicTitle.current?.focus({ preventScroll: true }); }, [topic]);

  return <div className="ld-equipment-layers" data-equipment-panel>
    <NpcMenuWindow title="Hướng dẫn chơi" className="ld-guide-dialog" onClose={onClose} draggable>
      <div key={topic?.id ?? "topics"} className="ld-equip-npc-content">
        {topic ? <article aria-label={topic.label}>
          <h3 ref={topicTitle} tabIndex={-1} className="ld-guide-topic">
            <BitmapText className="ld-equip-npc-text" value={topic.label} />
          </h3>
          {topic.keys && <dl className="ld-guide-keys">
            {topic.keys.map(([key, use]) => <div key={key}>
              <dt><BitmapText className="ld-equip-npc-text" value={key} /></dt>
              <dd className="ld-equip-npc-greeting"><BitmapWords className="ld-equip-npc-text" value={use} /></dd>
            </div>)}
          </dl>}
          {topic.lines?.map(line => <p key={line} className="ld-equip-npc-greeting">
            <BitmapWords className="ld-equip-npc-text" value={line} />
          </p>)}
        </article> : <>
          <p className="ld-equip-npc-greeting"><BitmapWords className="ld-equip-npc-text" value="Chọn mục muốn xem." /></p>
          <nav className="ld-equip-npc-menu" aria-label="Mục hướng dẫn">
            <button type="button" autoFocus onClick={() => window.open("/huong-dan", "_blank", "noopener")}>
              <BitmapText className="ld-equip-npc-text" value="Xem các sự kiện (mở trang mới)" />
            </button>
            {TOPICS.map(entry => <button key={entry.id} type="button" onClick={() => setTopic(entry)}>
              <BitmapText className="ld-equip-npc-text" value={entry.label} />
            </button>)}
          </nav>
        </>}
      </div>
      <footer className="ld-equip-npc-actions">
        {topic && <button type="button" className="ld-guide-back" onClick={() => setTopic(undefined)}>
          <BitmapText className="ld-equip-npc-text" value="Quay lại" />
        </button>}
        <button type="button" onClick={onClose}><BitmapText className="ld-equip-npc-text" value="Đóng" /></button>
      </footer>
    </NpcMenuWindow>
  </div>;
}
