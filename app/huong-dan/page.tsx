import type { Metadata } from "next";
import type { CSSProperties } from "react";
import {
  HOA_DANG_BAG_MS, HOA_DANG_CENTER, HOA_DANG_DAILY_COUNT, HOA_DANG_FLIGHT_MS, HOA_DANG_PLACE_MS, HOA_DANG_PROTECTION_MS,
  HOA_DANG_PROTECTION_PRICE, HOA_DANG_SPACING, HOA_DANG_TUNG_SON_DROP_PERCENT,
} from "@/lib/hoa-dang";
import { BACH_LAM_HY_ICE, BACH_LAM_HY_LIBRARY, BACH_LAM_HY_RESPAWN_MS } from "@/lib/lac-duong-combat/bach-lam-hy";
import { SONGSHAN_BAG_LIFETIME_MS, SONGSHAN_DROP_RULES } from "@/lib/lac-duong-combat/songshan";
import { THIEN_TU_GUARDS, THIEN_TU_ROSTER } from "@/lib/lac-duong-combat/thien-tu";
import { DUEL_ABSENCE_MS, DUEL_COUNTDOWN_MS, DUEL_INVITE_MS, DUEL_LIMIT_MS } from "@/lib/luoyang-online/duel";
import { GUILDS } from "@/lib/luoyang-online/guilds";
import { WAR_BOSS_RESPAWN_MS, WAR_PROTECT_MS, WAR_RELIVE_MS } from "@/lib/luoyang-online/guild-war";
import { PHOENIX_FIRST_CAPTURE_POINTS, PHOENIX_FLAG_POINTS, PHOENIX_GOAL } from "@/lib/luoyang-online/phoenix";
import {
  PHOENIX_AFTERMATH_MS, PHOENIX_CRYSTAL_BACK_MS, PHOENIX_FLAG_BACK_MS, PHOENIX_LIMIT_MS, PHOENIX_SAME_VICTIM_MS, PHOENIX_SEAL_MS,
} from "@/lib/luoyang-online/phoenix-war";
import { BOSS_11X_DROP_PERCENT, BOSS_ARTIFACT_DROP_PERCENT, BOSS_KIM_SI_DROP_PERCENT, BOSS_UPGRADE_BUNDLES, BOSS_TRUNG_LAU_DROP_PERCENT } from "@/app/(game)/(lac-duong)/equipment-state";
import { PHOENIX_CRYSTALS, PHOENIX_FLAG_POINT, PHOENIX_MAP_SIZE } from "@/app/(game)/(lac-duong)/phoenix-map";
import { WAR_BOSS_POINT, WAR_GATES, WAR_MAP_SIZE } from "@/app/(game)/(lac-duong)/war-map";
import {
  TONGLIEU_CAPTURE_MS, TONGLIEU_CART, TONGLIEU_FIGHT_MS, TONGLIEU_GATE_POINTS, TONGLIEU_MIN_POINTS, TONGLIEU_RELIVE_MS,
} from "@/lib/luoyang-online/tonglieu";
import { TONGLIEU_CAULDRONS, TONGLIEU_SIDES, TONGLIEU_SIZE, TONGLIEU_STRUCTURES } from "@/app/(game)/(lac-duong)/tonglieu-map";
import styles from "./guide.module.css";

export const metadata: Metadata = {
  title: "Hướng dẫn sự kiện Lạc Dương",
  description: "Cách tham gia Hội Hoa Đăng, Bạch Lâm Hy, Kích Sát Thiên Tử, săn quái Tung Sơn, bang chiến, Phượng Hoàng Cổ Thành, Tống Liêu Đại Chiến và tỷ võ lôi đài.",
};

const ASSETS = "/assets/lac-duong-local/";
const number = (value: number) => value.toLocaleString("vi-VN");
const minutes = (ms: number) => `${ms / 60_000} phút`;
const seconds = (ms: number) => `${ms / 1_000} giây`;

const MAPS = {
  luoyang: { image: ASSETS + "ui-map-luoyang.webp", size: 512, name: "Lạc Dương" },
  songshan: { image: ASSETS + "songshan/minimap.webp", size: 320, name: "Tung Sơn" },
  cochien: { image: ASSETS + "cochien/minimap.webp", size: WAR_MAP_SIZE, name: "Cổ Chiến Trường" },
  phuonghoang: { image: ASSETS + "phuonghoang/minimap.webp", size: PHOENIX_MAP_SIZE, name: "Phượng Hoàng Cổ Thành" },
  tonglieu: { image: ASSETS + "tonglieu/minimap.webp", size: TONGLIEU_SIZE, name: "Chiến trường Tống Liêu" },
} as const;

type Pin = { x: number; z: number; label: string };
type Reward = readonly [name: string, percent: number];
type Event = {
  id: string;
  name: string;
  summary: string;
  facts: readonly (readonly [label: string, value: string])[];
  map: keyof typeof MAPS;
  center: { x: number; z: number };
  zoom: number;
  pins: readonly Pin[];
  steps: readonly string[];
  rewards?: { note: string; items: readonly Reward[] }[];
  tips: readonly string[];
};

const DUEL_MEETING = { x: 193, z: 327 };
const [thienTu, thienY, thienDao] = THIEN_TU_ROSTER;
const [thienNhat, thienTam] = THIEN_TU_GUARDS;
const [charm, knb, gold, lantern] = SONGSHAN_DROP_RULES.normal;
const [eliteCharm, eliteKnb, eliteGold] = SONGSHAN_DROP_RULES.elite;

const EVENTS: readonly Event[] = [
  {
    id: "hoa-dang",
    name: "Hội Hoa Đăng",
    summary: `Mỗi ngày nhận ${HOA_DANG_DAILY_COUNT} chiếc đèn, thả trong quảng trường và nhặt bọc thưởng khi đèn bay lên. Không cần đánh nhau, nhân vật mới tạo cũng chơi được.`,
    facts: [["Khi nào", "Mỗi ngày, qua 0 giờ được nhận lại"], ["Ở đâu", "Quảng trường Tiền Phủ, Lạc Dương"], ["Gặp ai", "Hoanini"], ["Số người", "Chơi một mình"]],
    map: "luoyang", center: HOA_DANG_CENTER, zoom: 4.2,
    pins: [{ ...HOA_DANG_CENTER, label: "Hoanini" }],
    steps: [
      "Bấm Tiên nhân chỉ lộ dưới bản đồ nhỏ rồi chọn Hoanini. Nhân vật tự đi tới.",
      `Nói chuyện và nhận ${HOA_DANG_DAILY_COUNT} Hoa Đăng.`,
      `Đứng ở chỗ trống trong quảng trường, cách đèn khác ít nhất ${HOA_DANG_SPACING} bước.`,
      `Mở Tay nải (Alt + A), nhấp phải vào Hoa Đăng và đứng yên ${seconds(HOA_DANG_PLACE_MS)}.`,
      `Chờ ${minutes(HOA_DANG_FLIGHT_MS)} cho đèn bay lên. Bạn được 1 điểm xếp hạng.`,
      `Bấm vào bọc thưởng rơi tại chỗ đặt đèn. Bọc chỉ nằm đó ${minutes(HOA_DANG_BAG_MS)}.`,
    ],
    rewards: [{
      note: "Mỗi đèn bay lên quay riêng từng món, nên một bọc có thể có nhiều món.",
      items: [["Búa phá Long Đăng", 70], ["10.000 KNB", 50], ["10 vàng", 50], ["Cao Cấp Bảo Thạch Hợp Thành Phù", 30], ["Đồ 8x, 10 sao", 20], ["Ngọc cấp 8", 20], ["Ngọc cấp 9", 10]],
    }],
    tips: [
      "Búa dùng để phá đèn của người khác và lấy một món thưởng. Người khác cũng phá được đèn của bạn.",
      `Vật phẩm Bảo vệ Long Đăng (${number(HOA_DANG_PROTECTION_PRICE)} KNB) che các đèn của bạn khỏi búa trong ${minutes(HOA_DANG_PROTECTION_MS)}.`,
      `Quái ở Tung Sơn có ${HOA_DANG_TUNG_SON_DROP_PERCENT}% rơi thêm Hoa Đăng.`,
    ],
  },
  {
    id: "bach-lam-hy",
    name: "Bạch Lâm Hy",
    summary: "Kiếm khách Nga My có 200.000 Huyết. Đây là nơi lấy đồ 8x 10 sao đều nhất, và nhiều người có thể cùng đánh.",
    facts: [["Khi nào", `Hiện lại ${minutes(BACH_LAM_HY_RESPAWN_MS)} sau khi bị hạ`], ["Ở đâu", "Thư viện Tung Dương, Tung Sơn"], ["Cấp", "89"], ["Số người", "Một mình hoặc nhiều người"]],
    map: "songshan", center: BACH_LAM_HY_LIBRARY, zoom: 2.3,
    pins: [{ ...BACH_LAM_HY_LIBRARY, label: "Bạch Lâm Hy" }],
    steps: [
      "Cầm vũ khí đúng phái, khảm ngọc và mang theo thuốc hồi Huyết.",
      "Đi ra cổng nam Lạc Dương để sang Tung Sơn.",
      "Vào Thư viện Tung Dương ở phía bắc rồi tiến lại gần Bạch Lâm Hy.",
      `Khi y vận ${BACH_LAM_HY_ICE.name}, chạy ra khỏi vòng ${BACH_LAM_HY_ICE.radius} bước. Bạn có ${seconds(BACH_LAM_HY_ICE.chargeMs)}.`,
      "Lúc y còn khoảng 30% Huyết, dồn chiêu mạnh vì y sẽ tự hồi.",
      `Nhặt bọc của bạn trong ${seconds(SONGSHAN_BAG_LIFETIME_MS)}.`,
    ],
    rewards: [{
      note: "Phần của người giữ quyền. Muốn giữ quyền, hãy gây sát thương sớm và đều tay.",
      items: [["Đồ 8x, 10 sao", 100], ["10.000 KNB", 100], ["Cao Cấp Bảo Thạch Hợp Thành Phù", 100], ["Ngọc cấp 9", 20], ["Đồ 11x, 10 sao", BOSS_11X_DROP_PERCENT], ["Thần khí 102, 10 sao", BOSS_ARTIFACT_DROP_PERCENT], ["Kim Sí Linh Vũ", BOSS_KIM_SI_DROP_PERCENT], ["Trùng Lâu, 10 sao", BOSS_TRUNG_LAU_DROP_PERCENT], [`${BOSS_UPGRADE_BUNDLES} gói nguyên liệu Ám Khí, Long Văn, Lệnh Bài`, 100]],
    }],
    tips: [
      "Người góp sát thương mà không giữ quyền vẫn có cơ hội nhận phần riêng. Đánh càng nhiều, cơ hội càng cao.",
      `${BACH_LAM_HY_ICE.name} bắt đầu xuất hiện khi y còn 60% Huyết và lặp lại sau khoảng ${seconds(BACH_LAM_HY_ICE.cooldownMs)}.`,
      "Chiêu của y thiên về Băng, nên ngọc kháng băng giúp đỡ đau hơn nhiều.",
    ],
  },
  {
    id: "thien-tu",
    name: "Kích Sát Thiên Tử",
    summary: "Trận khó nhất trong game: qua hai cận vệ, rồi một mình đấu với Thiên Tử và hai trợ thủ. Khu này tách riêng cho từng người, không ai vào giúp được.",
    facts: [["Khi nào", "Bất cứ lúc nào"], ["Ở đâu", "Sân điện phía bắc Lạc Dương"], ["Thắng", "Một lần cho mỗi nhân vật"], ["Số người", "Chỉ một mình"]],
    map: "luoyang", center: { x: 255, z: 160 }, zoom: 2.2,
    pins: [
      { x: 256, z: 225, label: "Bậc thang vào" },
      { x: 255, z: 164, label: "Hai cận vệ" },
      { ...thienTu.home, label: "Thiên Tử" },
    ],
    steps: [
      "Từ Quảng trường Tiền Phủ, đi lên bậc thang phía bắc.",
      `Hạ ${thienNhat.name} và ${thienTam.name}, mỗi người ${number(thienNhat.hp)} Huyết.`,
      "Đi tiếp vào sân điện, nói chuyện với Thiên Tử và chọn khiêu chiến.",
      `Đánh Thiên Tử (${number(thienTu.hp)} Huyết). Khi y còn 80%, ${thienY.name} và ${thienDao.name} vào trận.`,
      `Cẩn thận ${thienY.name}: người này hồi Huyết cho Thiên Tử.`,
    ],
    tips: [
      "Thua thì phải đánh lại từ hai cận vệ. Sát thương đã gây vẫn được ghi vào bảng xếp hạng.",
      "Đi ngược ra bậc thang lúc đang đánh cũng tính là bỏ cuộc.",
      `Hai cận vệ thuộc phái ${thienNhat.schoolName} và ${thienTam.schoolName}. Thiên Tử là ${thienTu.schoolName}, trợ thủ là ${thienY.schoolName} và ${thienDao.schoolName}.`,
      "Xem bảng xếp hạng ở chỗ Văn Vương, cạnh lôi đài Lạc Dương.",
    ],
  },
  {
    id: "tung-son",
    name: "Săn quái Tung Sơn",
    summary: "Chỗ kiếm vàng và KNB hằng ngày. Quái cấp 15 đến 21, hợp để tập chiêu trước khi đi đánh boss.",
    facts: [["Khi nào", "Bất cứ lúc nào"], ["Ở đâu", "Toàn bản đồ Tung Sơn"], ["Quái thường", "Hiện lại sau 30 giây"], ["Đầu mục", "Hiện lại sau 3 phút"]],
    map: "songshan", center: { x: 122, z: 118 }, zoom: 1.3,
    pins: [
      { x: 34, z: 55, label: "Cổng Lạc Dương" },
      { x: 60, z: 92, label: "Ác Viên" },
      { x: 50, z: 180, label: "Bạch Ngạch Hổ" },
      { x: 180, z: 193, label: "Dĩnh Thủy Lang" },
    ],
    steps: [
      "Bấm Tiên nhân chỉ lộ, chọn Bản đồ: Tung Sơn để đi tới cổng.",
      "Bắt đầu với Ác Viên ngay gần cổng, chúng yếu nhất.",
      "Bấm Tiên nhân chỉ lộ ở Tung Sơn để tìm đầu mục.",
      `Nhặt túi trong ${seconds(SONGSHAN_BAG_LIFETIME_MS)}, rồi nhấp phải Ngân Phiếu và Phiếu KNB trong Tay nải để nhận tiền.`,
    ],
    rewards: [
      { note: "Quái thường, mỗi con rơi nhiều nhất một món.", items: [["1.000 hoặc 5.000 KNB", knb.percent], ["10 hoặc 20 vàng", gold.percent], ["Cao Cấp Bảo Thạch Hợp Thành Phù", charm.percent], ["Hoa Đăng", lantern.percent]] },
      { note: "Đầu mục.", items: [["Cao Cấp Bảo Thạch Hợp Thành Phù", eliteCharm.percent], ["1.000 hoặc 5.000 KNB", eliteKnb.percent], ["10 hoặc 20 vàng", eliteGold.percent], ["Hoa Đăng", lantern.percent]] },
    ],
    tips: ["Nút Auto Rồng Việt cạnh bản đồ nhỏ có thể tự đánh, tự dùng thuốc và tự nhặt túi."],
  },
  {
    id: "bang-chien",
    name: "Bang chiến",
    summary: "Chọn một bang, vào Cổ Chiến Trường đánh với các bang khác và giành boss. Ai khác bang đều hiện tên đỏ.",
    facts: [["Khi nào", "Bất cứ lúc nào"], ["Ở đâu", "Vào từ Sứ Giả Bang Chiến ở lôi đài Lạc Dương"], ["Boss", `Trở lại sau ${minutes(WAR_BOSS_RESPAWN_MS)}`],
      ["Các bang", GUILDS.map(guild => guild.short).join(", ")]],
    map: "cochien", center: { x: WAR_MAP_SIZE / 2, z: WAR_MAP_SIZE / 2 }, zoom: 1.1,
    pins: [{ ...WAR_BOSS_POINT, label: "Boss" }, ...WAR_GATES.map(({ name, x, z }) => ({ x, z, label: name }))],
    steps: [
      "Gặp Sứ Giả Bang Chiến ở lôi đài Lạc Dương và chọn bang.",
      "Bấm Gọi bang chiến để mọi bang ở Lạc Dương chạy về vào trận. Mỗi bang tập hợp ở một cổng riêng.",
      "Chọn một trong bốn cổng, hoặc để cổng ngẫu nhiên.",
      `Mới vào được bảo vệ ${seconds(WAR_PROTECT_MS)}. Ra chiêu là hết bảo vệ.`,
      "Bấm vào người tên đỏ để đánh. Người cùng bang có thể trị thương cho nhau.",
      "Cùng bang đánh boss ở giữa bản đồ, rồi nhặt túi của mình.",
    ],
    tips: [
      "Phần thưởng giống Bạch Lâm Hy: đồ chế 8x 10 sao, hiếm hơn là đồ 11x, thần khí 102, Kim Sí Linh Vũ và Trùng Lâu, nguyên liệu Ám Khí, Long Văn và Lệnh Bài, ngọc 8 hoặc 9, Phiếu KNB và Hợp Thành Phù. Đánh boss càng nhiều thì cơ hội càng cao.",
      "Bang gây nhiều sát thương lên boss nhất được cộng thêm cơ hội nhận đồ.",
      `Ngã xuống thì ${seconds(WAR_RELIVE_MS)} sau hồi sinh tại cổng, không mất tiền hay đồ.`,
      "Trân thú không được vào. Bấm Rời trận để về Lạc Dương.",
      "Trong trận có bot chơi cùng, nên một mình vẫn chơi được.",
    ],
  },
  {
    id: "phuong-hoang",
    name: "Phượng Hoàng Cổ Thành",
    summary: `Ba bang tranh bốn trụ và một lá cờ trong tòa thành đổ nát. Bang đủ ${number(PHOENIX_GOAL)} điểm trước thì thắng.`,
    facts: [["Khi nào", "Bất cứ lúc nào"], ["Ở đâu", "Vào từ Sứ Giả Phượng Hoàng ở lôi đài Lạc Dương"], ["Thời gian", `Khoảng 10 đến 15 phút, tối đa ${minutes(PHOENIX_LIMIT_MS)}`],
      ["Các bang", GUILDS.map(guild => guild.short).join(", ")]],
    map: "phuonghoang", center: { x: PHOENIX_MAP_SIZE / 2, z: PHOENIX_MAP_SIZE / 2 }, zoom: 1.1,
    pins: [{ ...PHOENIX_FLAG_POINT, label: "Cờ" }, ...PHOENIX_CRYSTALS.map(({ name, x, z }) => ({ x, z, label: name }))],
    steps: [
      "Gặp Sứ Giả Phượng Hoàng ở lôi đài Lạc Dương, chọn bang và chọn doanh trại.",
      `Người đầu tiên vào thì mở trận. ${seconds(PHOENIX_SEAL_MS)} sau các trụ mới đánh được.`,
      `Phá trụ là chiếm. ${seconds(PHOENIX_CRYSTAL_BACK_MS)} sau trụ mọc lại, thuộc về bang của các hạ và cho 1 điểm một giây. Lần chiếm đầu tiên của mỗi trụ được thêm ${PHOENIX_FIRST_CAPTURE_POINTS} điểm.`,
      `Lấy Phượng Hoàng Kỳ ở giữa thành rồi mang về một trụ của bang mình để được ${PHOENIX_FLAG_POINTS} điểm. ${seconds(PHOENIX_FLAG_BACK_MS)} sau cờ mới trở lại.`,
      `Hết trận, bấm Nhặt thưởng trên bảng kết quả trong ${seconds(PHOENIX_AFTERMATH_MS)}.`,
    ],
    rewards: [
      { note: "Bang thắng.", items: [["10.000 KNB", 100], ["Bảo thạch cấp 8", 30], ["Đồ 8x 10 sao", 20], ["Đồ 11x", 3]] },
      { note: "Các bang còn lại.", items: [["1.000 KNB", 100], ["Bảo thạch cấp 8", 10], ["Đồ 8x 10 sao", 5]] },
    ],
    tips: [
      "Phải có ít nhất hai bang tham chiến thì mới có thưởng.",
      "Mười người hạ nhiều đối thủ nhất được thêm KNB: ba người đầu 5.000, còn lại 1.000. Người đứng đầu thêm 3% cơ hội nhận đồ 11x.",
      `Hạ cùng một người trong vòng ${seconds(PHOENIX_SAME_VICTIM_MS)} chỉ tính một lần.`,
      "Ai giữ cờ thì hiện trên bản đồ của mọi người và không cưỡi thú được. Người đó ngã thì cờ rơi tại chỗ, ai nhặt cũng được.",
      `Ngã xuống thì ${seconds(WAR_RELIVE_MS)} sau hồi sinh ở doanh trại, không mất tiền hay đồ.`,
      "Bot vào chơi cùng và chia đều cho ba bang. Không có đối thủ nào tham gia thì trận không có thưởng.",
    ],
  },
  {
    id: "tong-lieu",
    name: "Tống Liêu Đại Chiến",
    summary: "Hai phe 30 đấu 30. Phá tháp ngoài, mở bốn tháp Tứ Tượng rồi hạ chủ soái địch. Thiếu người thì có bot vào thay.",
    facts: [["Khi nào", "Ghi danh từ 12:30 và 21:00 mỗi ngày, trong 10 phút"], ["Ở đâu", "Sứ Giả Tống Liêu ở lôi đài Lạc Dương"], ["Thời gian", `Tối đa ${minutes(TONGLIEU_FIGHT_MS)}`],
      ["Số người", "30 mỗi phe, phe chọn ngẫu nhiên"]],
    map: "tonglieu", center: { x: TONGLIEU_SIZE / 2, z: TONGLIEU_SIZE / 2 }, zoom: 1,
    pins: [...TONGLIEU_SIDES.map(({ name, camp }) => ({ ...camp, label: name })), ...TONGLIEU_CAULDRONS.map(({ x, z }) => ({ x, z, label: "Đỉnh" })),
      ...TONGLIEU_STRUCTURES.filter(({ kind }) => kind === "outer" || kind === "chu-soai").map(({ kind, x, z }) => ({ x, z, label: kind === "outer" ? "Tháp" : "Soái" }))],
    steps: [
      "Ghi danh ở Sứ Giả Tống Liêu và đừng thoát game. Hết giờ ghi danh, bạn được đưa thẳng vào trận.",
      "Phá ba tháp ngoài của địch ở ba đường tây, trung và đông.",
      `Góp đủ ${number(TONGLIEU_GATE_POINTS)} điểm phe bằng cách hạ người, chiếm đỉnh và phá tháp. Khi đó bốn tháp Tứ Tượng mở ra.`,
      `Đứng cạnh một đỉnh ${seconds(TONGLIEU_CAPTURE_MS)} khi không có địch để chiếm. Giữ cả ba đỉnh ${minutes(TONGLIEU_CART.holdMs)} thì xe công thành của phe xuất trận.`,
      "Phá hết Tứ Tượng rồi hạ chủ soái để thắng ngay. Hết giờ thì phe còn chủ soái và tháp khỏe hơn thắng.",
      "Sau trận, quay lại gặp Sứ Giả Tống Liêu để nhận thưởng.",
    ],
    tips: [
      `Cần ít nhất ${TONGLIEU_MIN_POINTS} điểm cá nhân mới có thưởng. Rời trận giữa chừng là mất thưởng.`,
      "Hạng 1 của phe thắng nhận 50.000 KNB, hạng 1 của phe thua nhận 30.000 KNB. Hạng càng cao càng dễ có ngọc và đồ hiếm.",
      "Phá Huyền Vũ trước, vì khi còn đứng nó giảm sát thương lên các tháp Tứ Tượng khác.",
      "Bạch Hổ đánh rất đau một người. Thanh Long đánh lan, nên đừng đứng cụm. Thấy vòng lửa Chu Tước thì chạy ra.",
      `Ngã xuống thì ${seconds(TONGLIEU_RELIVE_MS)} sau hồi sinh ở trại. Đánh cùng một người quá 2 lần trong 3 phút không được thêm điểm.`,
    ],
  },
  {
    id: "loi-dai",
    name: "Tỷ võ lôi đài",
    summary: "Đấu tay đôi với người chơi khác. Đối thủ đồng ý thì cả hai sang một khu lôi đài riêng, xong trận trở về đúng chỗ cũ.",
    facts: [["Khi nào", "Bất cứ lúc nào"], ["Ở đâu", "Mời ở bất kỳ đâu, đấu ở khu riêng"], ["Thời gian", `Tối đa ${minutes(DUEL_LIMIT_MS)}`], ["Số người", "Hai người"]],
    map: "luoyang", center: DUEL_MEETING, zoom: 3,
    pins: [{ ...DUEL_MEETING, label: "Chỗ hay gặp nhau" }],
    steps: [
      "Đứng gần đối thủ và bấm vào nhân vật của họ.",
      "Bấm Mời lên lôi đài ở phía trên màn hình.",
      `Đối thủ có ${seconds(DUEL_INVITE_MS)} để đồng ý. Từ chối thì không có gì xảy ra.`,
      `Lên đài, chờ đếm ngược ${seconds(DUEL_COUNTDOWN_MS)} rồi bấm vào đối thủ để đánh.`,
      "Ai hết Huyết trước thì thua.",
    ],
    tips: [
      "Vào trận ai cũng đầy Huyết và Khí. Ra khỏi đài thì Huyết trở lại như trước trận.",
      "Hết giờ thì người còn nhiều phần trăm Huyết hơn thắng.",
      `Bấm Nhận thua để rời trận sớm. Mất kết nối quá ${seconds(DUEL_ABSENCE_MS)} cũng bị xử thua.`,
      "Thua không mất tiền hay đồ, chỉ mất thuốc đã dùng. Trân thú và thú cưỡi không được lên đài.",
    ],
  },
];

const PREPARATION = [
  ["Vào phái", "Gặp Triệu Thiên Sư ở lôi đài Lạc Dương."],
  ["Cầm vũ khí", "Nguyên bảo, Tiệm Trang Bị, Thần khí. Mua xong nhấp phải trong Tay nải. Chưa có vũ khí thì chưa đánh được."],
  ["Đặt chiêu", "Chiêu được xếp sẵn lên thanh phím tắt. Mở Kỹ năng để kéo chiêu khác xuống, hoặc bấm Xếp vào ô nhanh để lấp ô trống."],
  ["Mang thuốc", "Mua ở Trương Minh Cảnh và kéo lên phím tắt. Long Bá Thiên trị thương, tốn một ít vàng."],
] as const;

function MapView({ map, center, zoom, pins, className }: Pick<Event, "map" | "center" | "zoom" | "pins"> & { className?: string }) {
  const { image, size, name } = MAPS[map];
  const place = ({ x, z }: { x: number; z: number }): CSSProperties => ({ left: `${x / size * 100}%`, top: `${z / size * 100}%` });
  const sheet = { width: `${zoom * 100}%`, left: `${50 - center.x / size * zoom * 100}%`, "--focus": center.z / size } as CSSProperties;
  return <figure className={`${styles.map} ${className ?? ""}`}>
    <div className={styles.sheet} style={sheet}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={image} alt="" />
      {pins.map(pin => <span key={`${pin.x},${pin.z}`} className={styles.pin} style={place(pin)}>{pin.label}</span>)}
    </div>
    <figcaption>{name}: {[...new Set(pins.map(pin => pin.label))].join(", ")}</figcaption>
  </figure>;
}

export default function GuidePage() {
  return <main className={styles.page}>
    <header className={styles.hero}>
      <div className={styles.intro}>
        <h1>Sự kiện ở Lạc Dương</h1>
        <p>Có gì để chơi, đi đâu, làm gì trước và nhận được gì. Mới vào game thì bắt đầu với Hội Hoa Đăng.</p>
        <nav aria-label="Các sự kiện">
          {EVENTS.map(event => <a key={event.id} href={"#" + event.id}>{event.name}</a>)}
        </nav>
      </div>
      <MapView className={styles.heroMap} map="luoyang" center={{ x: 256, z: 215 }} zoom={1.75} pins={[
        { ...thienTu.home, label: "Thiên Tử" },
        { ...HOA_DANG_CENTER, label: "Hội Hoa Đăng" },
        { ...DUEL_MEETING, label: "Lôi đài" },
      ]} />
    </header>

    <section className={styles.prepare} aria-labelledby="chuan-bi">
      <h2 id="chuan-bi">Chuẩn bị trước khi đi đánh</h2>
      <ol>{PREPARATION.map(([name, text]) => <li key={name}><strong>{name}</strong><span>{text}</span></li>)}</ol>
    </section>

    {EVENTS.map(event => <section key={event.id} id={event.id} className={styles.event} aria-labelledby={event.id + "-title"}>
      <div className={styles.lead}>
        <h2 id={event.id + "-title"}>{event.name}</h2>
        <p>{event.summary}</p>
        <dl>{event.facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      </div>
      <MapView map={event.map} center={event.center} zoom={event.zoom} pins={event.pins} />
      <div className={styles.steps}>
        <h3>Cách chơi</h3>
        <ol>{event.steps.map(step => <li key={step}>{step}</li>)}</ol>
      </div>
      <div className={styles.side}>
        {event.rewards && <>
          <h3>Phần thưởng</h3>
          {event.rewards.map(({ note, items }) => <div key={note} className={styles.rewards}>
            <p>{note}</p>
            <ul>{items.map(([name, percent]) => <li key={name}>
              <span>{name}</span><b>{percent}%</b>
              <i style={{ width: `${percent}%` }} />
            </li>)}</ul>
          </div>)}
        </>}
        <h3>Nên biết</h3>
        <ul className={styles.tips}>{event.tips.map(tip => <li key={tip}>{tip}</li>)}</ul>
      </div>
    </section>)}

    <footer className={styles.footer}>
      <p>Trang này mở ở thẻ riêng, game vẫn chạy ở thẻ cũ. Trong game, Văn Vương cạnh lôi đài cũng trả lời các câu hỏi về sự kiện.</p>
    </footer>
  </main>;
}
