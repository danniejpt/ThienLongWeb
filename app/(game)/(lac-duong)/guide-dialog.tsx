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
      "3. Chiêu của phái được xếp sẵn vào thanh phím tắt. Muốn đổi, mở Kỹ năng rồi kéo chiêu khác xuống.",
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
      "Mỗi phái có một thanh phím tắt riêng, được xếp sẵn chiêu. Bấm Xếp vào ô nhanh trong Kỹ năng để lấp các ô còn trống. Ô bạn đã đặt được giữ nguyên.",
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
      "Khổng Tướng Như ở lôi đài trao Bang Hội Lệnh Bài. Lệnh Bài thăng qua 5 cấp, từ Giang Hồ Lệnh đến Bá Vương Lệnh, và tăng tới 8 sao.",
      "Yến Thanh ở Lạc Dương lo việc Ám Khí. Đeo Ám Khí khi diệt quái để tu luyện tới cấp 119, gặp bình cảnh thì tự trừ phí và đột phá. Ở cấp 40, 70 và 90 Ám Khí lĩnh ngộ kỹ năng ném, đả huyệt và hộ thể, dùng được trong mục Sơ cấp của bảng Kỹ năng.",
      "Tiêu Ưng ở lôi đài lo việc Long Văn: trưởng thành tới cấp 100, tăng tới 9 sao, tẩy thuộc tính chính và học ba dòng mở rộng.",
      "Trang bị nhặt từ boss và sự kiện chưa giám định. Bấm chuột phải để giám định bằng Thông Dụng Giám Định Phù, mua ở Tiệm Bảo Thạch.",
      "Phong Hồ Tử ở lôi đài cường hóa trang bị, Ám Khí, Long Văn và Lệnh Bài, chuyển cường hóa sang món cùng loại và giám định tư chất. Thất bại không giảm cấp và làm lần sau dễ thành công hơn. Tới +9 dùng Thiên Cương Cường Hóa Tinh Hoa, rơi từ quái Tung Sơn, boss và sự kiện.",
      "Từ +9 tới +99 dùng Chí Tôn Cường Hóa Tinh Hoa, chỉ rơi từ boss và sự kiện. Vũ khí, trang sức, Ám Khí, Long Văn và Lệnh Bài thêm Xuyên Thích: sát thương cộng thẳng vào mọi chiêu, lên quái gấp 5 lần. Đồ phòng thủ thêm Kháng Xuyên Thích để triệt tiêu. Sáu món một nhóm cùng đạt +30, +40, +50 hoặc +60 thì kích hoạt Thiên Nhuệ hoặc Địa Bàn.",
      "Trương Hàng Long ở lôi đài lo việc Điêu Văn, từ cấp 52: hợp thành, khắc, nâng tới cấp 10, mở tinh hội tới cấp 50 và gắn đặc tính.",
      "Món ăn bí chế tăng sức mạnh 60 phút, dược phẩm bí chế 20 giây, dùng từ cấp 50. Loại thường bán ở tiệm KNB, loại tốt nhất rơi từ boss và sự kiện.",
      "Vũ Đồng ở lôi đài lo việc Võ Hồn, từ cấp 65: bồi dưỡng cấp và độ trưởng thành, hợp thành tới cấp 7, học dòng mở rộng và ba kỹ năng. Đeo Võ Hồn khi diệt quái để tăng kinh nghiệm, nhớ hồi tuổi thọ khi sắp hết.",
      "Từ cấp 80, Vũ Đồng còn mở Huyễn Hồn trong cùng cửa sổ. Có sáu loại, mỗi loại mười bậc. Đặt một loại vào vị Càn để tăng sát thương và một loại vào vị Khôn để giảm sát thương phải nhận. Huyễn Hồn chỉ có tác dụng khi Võ Hồn đang đeo hợp thành từ cấp 5 và còn tuổi thọ. Võ Hồn và Huyễn Hồn hiện sau vai nhân vật, càng cao bậc hình càng cầu kỳ, và có thể ẩn trong thẻ Huyễn Hồn. Huyễn Hồn Tàn Phiến rơi từ boss và sự kiện.",
      "Kim Sí Linh Vũ, Thiên Thối Thần Ngọc, Linh Tựu Thạch, Ngũ Độc Châu, Long Tuyền Thiết Anh, Cao Cấp và Huyễn Sắc Câu Thiên Thái, Xuyết Long Thạch, Chú Văn Tinh Ngọc và Hoán Linh Dịch của Lệnh Bài, Linh Tàm Ti, Miêu Kim Thái, Tinh Hội Thạch, sách đặc tính, Phá Thiên Tiễn và Hồi Thiên Thần Thạch không bán bằng KNB. Chúng rơi từ boss, Tống Liêu, Phượng Hoàng Cổ Thành; nguyên liệu còn có trong Hoa Đăng.",
      "Cũng ở đó, tẩy luyện dòng mở rộng, khảm và thăng Tứ Tượng Bảo Châu tới cấp 50. Bá Vương Lệnh còn chọn được một kỹ năng bị động. Nguyên liệu mua ngay tại chỗ hoặc ở Tiệm Bảo Thạch, mục Lệnh bài.",
      "Điểm tiềm năng còn dư nằm trong bảng Nhân vật.",
    ],
  },
  {
    id: "join",
    label: "Đăng ký, gọi bot và vào sự kiện",
    lines: [
      "Các Sứ Giả đều đứng ở lôi đài Lạc Dương. Bấm Tiên nhân chỉ lộ cạnh bản đồ nhỏ, chọn tên Sứ Giả rồi bấm Dịch để tự chạy tới.",
      "Bang chiến: không cần ghi danh. Gặp Sứ Giả Bang Chiến, chọn bang, bấm Gọi bang chiến để bot kéo vào, rồi chọn cổng.",
      "Phượng Hoàng Cổ Thành: không cần ghi danh. Gặp Sứ Giả Phượng Hoàng, chọn bang rồi chọn doanh trại. Bot tự vào theo các hạ.",
      "Tống Liêu Đại Chiến: phải ghi danh ở Sứ Giả Tống Liêu lúc 12:30 hoặc 21:00, trong 10 phút. Tới giờ tự được đưa vào trận, bot lấp chỗ trống.",
      "Tỷ võ lôi đài: bấm vào một người chơi hoặc bot ở gần, rồi bấm Mời lên lôi đài.",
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
    id: "phoenix",
    label: "Phượng Hoàng Cổ Thành",
    lines: [
      "Gặp Sứ Giả Phượng Hoàng cạnh lôi đài Lạc Dương, chọn bang rồi chọn doanh trại. Vào được bất cứ lúc nào, bot sẽ vào chơi cùng.",
      "Bốn trụ ở bốn góc thành. Phá trụ là chiếm, 15 giây sau trụ mọc lại và thuộc về bang mình. Mỗi trụ cho bang 1 điểm một giây.",
      "Phượng Hoàng Kỳ hiện ở giữa thành. Tới gần rồi bấm vào cờ để lấy, mang về trụ bang mình được 120 điểm. Ai giữ cờ thì mọi người đều thấy trên bản đồ.",
      "Bang đủ 2.000 điểm trước thì thắng. Hạ người khác bang không cộng điểm bang, nhưng mười người hạ nhiều nhất có thưởng.",
      "Ngã xuống thì rơi cờ, 15 giây sau hồi sinh ở doanh trại. Hết trận, bấm Nhặt thưởng trên bảng kết quả trong 45 giây. Phải có ít nhất hai bang tham chiến thì mới có thưởng.",
    ],
  },
  {
    id: "tonglieu",
    label: "Tống Liêu Đại Chiến",
    lines: [
      "Ghi danh ở Sứ Giả Tống Liêu cạnh lôi đài Lạc Dương, lúc 12:30 và 21:00 mỗi ngày. Mười phút sau, các hạ được đưa vào phe Tống hoặc phe Liêu.",
      "Phá ba tháp ngoài của địch và góp đủ 2.000 điểm phe để mở bốn tháp Tứ Tượng. Hết bốn tháp thì đánh được chủ soái. Hạ chủ soái là thắng.",
      "Đứng cạnh đỉnh 8 giây khi không có địch để chiếm. Giữ cả ba đỉnh 3 phút thì xe công thành của phe xuất trận.",
      "Thanh Long đánh lan 3 người, Bạch Hổ đánh rất đau một người, Chu Tước đốt một vùng, Huyền Vũ làm chậm và che chắn cho các tháp khác.",
      "Ngã xuống thì 15 giây sau hồi sinh ở trại. Đủ 80 điểm mới có thưởng, nhận ở Sứ Giả Tống Liêu sau trận.",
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
