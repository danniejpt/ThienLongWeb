import { useEffect, useRef, useState } from "react";
import { HOA_DANG_DAILY_COUNT, HOA_DANG_FLIGHT_MS, HOA_DANG_PLACE_MS } from "@/lib/hoa-dang";
import { BACH_LAM_HY_VOUCHER_DROP_PERCENT, HOA_DANG_VOUCHER_DROP_PERCENT } from "@/lib/lac-duong-combat/auto-rong-viet-voucher";
import type { GameMapId } from "./game-maps";
import { BitmapText, BitmapWords } from "./hud-font";
import { NpcMenuWindow } from "./npc-menu-window";
import { VAN_VUONG } from "./van-vuong";
import "./van-vuong-dialog.css";

const BACH_LAM_HY_AREAS: Partial<Record<GameMapId, string>> = {
  luoyang: "Ta nghe tin Bạch Lâm Hy đang quanh khu võ đài Lạc Dương.",
  songshan: "Ta nghe tin Bạch Lâm Hy đang ở vùng thư viện bên Tung Sơn.",
};

const TOPICS = [
  {
    id: "hoa-dang",
    label: "Thắp Hoa Đăng cùng Hoanini",
    replies: [
      "Các hạ ghé Quảng trường Tiền Phủ ở Lạc Dương nhé. Hoanini đang đợi trên thảm đỏ. Cứ chọn tên nàng trong Tiên nhân chỉ lộ để tìm đường.",
      `Mỗi ngày nàng tặng các hạ ${HOA_DANG_DAILY_COUNT} Hoa Đăng. Tìm chỗ trống trong quảng trường, nhấp phải đèn trong Tay nải rồi vận khí ${HOA_DANG_PLACE_MS / 1_000} giây.`,
      `Sau ${HOA_DANG_FLIGHT_MS / 60_000} phút, đèn bay lên, các hạ được một điểm và có bọc thưởng. Khi còn suất, bọc có ${HOA_DANG_VOUCHER_DROP_PERCENT}% cơ hội chứa phiếu dùng Auto Rồng Việt miễn phí một tháng.`,
    ],
  },
  {
    id: "power",
    label: "Lên sức mạnh bằng cách nào?",
    replies: [
      "Nếu còn phân vân về môn phái, các hạ cứ ghé hỏi Triệu Thiên Sư. Chọn được vài chiêu thuận tay thì kéo lên thanh phím tắt. Điểm tiềm năng còn dư nằm trong bảng Nhân vật.",
      "Ta thường chọn đồ có công nguyên tố hợp với chiêu mình hay dùng. Món phòng thủ thì để ý Huyết và Kháng. Cứ khảm ngọc vừa túi tiền trước, tìm được viên ưng ý thì đổi dần nhé.",
    ],
  },
  {
    id: "currency",
    label: "Kiếm vàng và KNB như thế nào?",
    replies: [
      "Nếu cần thêm chút lộ phí, các hạ thử săn quái thường hoặc đầu mục ở Tung Sơn. Chúng có thể rơi Ngân Phiếu và Phiếu Kim Nguyên Bảo.",
      "Thấy túi rơi của mình thì nhặt sớm nhé. Mở túi đồ, nhấn chuột phải lên Ngân Phiếu để nhận vàng, hoặc lên Phiếu Kim Nguyên Bảo để nhận KNB. Ta thường chừa ít vàng cho việc bảo thạch.",
    ],
  },
  {
    id: "gems",
    label: "Bảo thạch cấp 8, 9 ở đâu?",
    replies: [
      "Các hạ góp sức hạ Bạch Lâm Hy thì có cơ hội nhận ngọc cấp 8. Ngọc cấp 9 có thể nằm trong phần thưởng của người giữ quyền.",
      "Nếu thích tự hợp, ta gợi ý bắt đầu từ ngọc cấp 6 ở Tiệm Nguyên Bảo. Mang ngọc cùng loại, cùng cấp và Cao Cấp Bảo Thạch Hợp Thành Phù đến Bành Hoài Ngọc. Xem kỹ tỷ lệ từng lần rồi hẵng xác nhận nhé.",
    ],
  },
  {
    id: "gear",
    label: "Đồ chế 8x cấp 10 ở đâu?",
    replies: [
      "À, món các hạ hỏi sẽ hiện 10 sao trong túi đồ. Khi hạ Bạch Lâm Hy, người giữ quyền nhận một món ngẫu nhiên. Người góp sát thương cũng có cơ hội nhận phần riêng.",
      "Đồ 11x và thần khí 102 thì không tiệm nào bán, chỉ boss sự kiện mới rơi. Đồ 11x đã hiếm, thần khí 102 còn hiếm hơn, Trùng Lâu thì hiếm nhất.",
      "Kim Sí Linh Vũ và các nguyên liệu nâng cấp xịn nhất của Ám Khí, Long Văn, Lệnh Bài cũng chỉ rơi từ boss và sự kiện.",
      "Nếu nhặt được món ưng mắt, cứ so với đồ đang mặc trước nhé. Ta thường giữ món vừa hợp võ học vừa bù được chỉ số mình còn thiếu.",
    ],
  },
  {
    id: "bach-lam-hy",
    label: "Khiêu chiến Bạch Lâm Hy",
    challenge: {
      area: "Ta từng nghe tin về y quanh khu võ đài Lạc Dương và vùng thư viện Tung Sơn.",
      rewards: `Có thể rơi đồ chế 8x 10 sao, hiếm hơn là đồ 11x, thần khí 102, Kim Sí Linh Vũ và Trùng Lâu, nguyên liệu Ám Khí, Long Văn và Lệnh Bài, ngọc 8 hoặc 9, Phiếu KNB và Cao Cấp Bảo Thạch Hợp Thành Phù. Người kết liễu có ${BACH_LAM_HY_VOUCHER_DROP_PERCENT}% cơ hội nhận phiếu Auto Rồng Việt khi còn suất.`,
      story: "Một kiếm khách kể vừa so đòn đã lạnh run tay. Lần sau, vị ấy đổi một viên công sang ngọc kháng băng. Gặp lại ta, vị ấy cười bảo đã đủ sức đánh hết bài kiếm.",
    },
  },
  {
    id: "thien-tu",
    label: "Khiêu chiến Thiên Tử",
    challenge: {
      area: "Các hạ thử để ý vùng sân điện phía bắc thành Lạc Dương.",
      rewards: "Giải kích sát Thiên Tử là hiện vật. Các hạ có thể xem thành tích của mình trên bảng xếp hạng sát thương.",
      story: "Một hiệp khách kể chiêu hỏa của mình đánh mãi mới làm Thiên Tử mất chút Huyết. Lần sau, vị ấy giữ ngọc công hỏa rồi thêm giảm kháng hỏa. Về uống trà với ta, vị ấy cười bảo chiêu cũ đã nặng tay hơn.",
    },
  },
] as const;

type Topic = (typeof TOPICS)[number];
const GREETING = "Các hạ ghé đúng lúc rồi. Ta là Văn Vương, Đại Sứ Lạc Dương. Muốn hỏi chuyện luyện võ, tìm trang bị hay đi hội Hoa Đăng, cứ hỏi ta nhé.";

export function VanVuongDialog({ bachLamHyMap, onRanking, onClose }: {
  bachLamHyMap?: GameMapId;
  onRanking: () => void;
  onClose: () => void;
}) {
  const [topic, setTopic] = useState<Topic>();
  const topicTitle = useRef<HTMLHeadingElement>(null);
  useEffect(() => { topicTitle.current?.focus({ preventScroll: true }); }, [topic]);

  return <div className="ld-equipment-layers ld-van-vuong-windows" data-equipment-panel>
    <NpcMenuWindow title={VAN_VUONG.name} className="ld-van-vuong-dialog" onClose={onClose} draggable>
      <div key={topic?.id ?? "greeting"} className="ld-equip-npc-content">
        {topic ? <article aria-label={topic.label}>
          <h3 ref={topicTitle} tabIndex={-1} className="ld-van-vuong-topic">
            <BitmapText className="ld-equip-npc-text" value={topic.label} />
          </h3>
          {"challenge" in topic ? <dl className="ld-van-vuong-challenge">
            {[
              ["Khu vực", topic.id === "bach-lam-hy" && (bachLamHyMap && BACH_LAM_HY_AREAS[bachLamHyMap]) || topic.challenge.area],
              ["Phần thưởng", topic.challenge.rewards],
              ["Gợi ý so chiêu", topic.challenge.story],
            ].map(([label, reply]) => <div key={label}>
              <dt><BitmapText className="ld-equip-npc-text" value={label} /></dt>
              <dd className="ld-equip-npc-greeting"><BitmapWords className="ld-equip-npc-text" value={reply} /></dd>
            </div>)}
          </dl> : topic.replies.map(reply => <p key={reply} className="ld-equip-npc-greeting">
            <BitmapWords className="ld-equip-npc-text" value={reply} />
          </p>)}
        </article> : <>
          <p className="ld-equip-npc-greeting"><BitmapWords className="ld-equip-npc-text" value={GREETING} /></p>
          <nav className="ld-equip-npc-menu" aria-label="Hỏi đáp và bảng xếp hạng">
            {TOPICS.map((entry, index) => <button key={entry.id} type="button" autoFocus={index === 0} onClick={() => setTopic(entry)}>
              <BitmapText className="ld-equip-npc-text" value={entry.label} />
            </button>)}
            <button type="button" onClick={onRanking}>
              <BitmapText className="ld-equip-npc-text" value="Bảng xếp hạng Kích Sát Thiên Tử" />
            </button>
          </nav>
        </>}
      </div>
      <footer className="ld-equip-npc-actions">
        {topic && <button type="button" className="ld-van-vuong-back" onClick={() => setTopic(undefined)}>
          <BitmapText className="ld-equip-npc-text" value="Quay lại" />
        </button>}
        <button type="button" onClick={onClose}><BitmapText className="ld-equip-npc-text" value="Tạm biệt" /></button>
      </footer>
    </NpcMenuWindow>
  </div>;
}
