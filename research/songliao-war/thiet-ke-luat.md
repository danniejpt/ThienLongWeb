# Tống Liêu Đại Chiến: thiết kế luật

Đã duyệt và làm xong mục 1 đến 9 ngày 27/12/2026. Số trong bài khớp với `lib/luoyang-online/tonglieu.ts`. Ký hiệu trong các bảng:

- **Gốc**: lấy từ chữ hoặc dữ liệu của game gốc.
- **Chỉnh**: có trong bản gốc, đã đổi cho hợp game mình.
- **Mới**: bản gốc không ghi con số, đây là số đề xuất.

## 1. Tóm tắt

Hai phe Tống và Liêu, mỗi phe 30 người, đánh trong 20 phút. Phá ba tháp ngoài, phá bốn tháp Tứ Tượng, rồi hạ chủ soái địch. Ba đỉnh giữa bản đồ cho điểm và giúp phá tháp nhanh hơn. Chỗ trống được bot lấp đầy, nên một người thật cũng mở được trận.

## 2. Vào trận

| Luật | Giá trị | Nguồn |
|---|---|---|
| Giờ đăng ký | 12:30 và 21:00 mỗi ngày, giờ Việt Nam, mở 10 phút | Chỉnh. Gốc chỉ mở thứ Tư và Chủ nhật |
| Nơi đăng ký | Một NPC mới, Sứ Giả Tống Liêu, ở Lạc Dương | Chỉnh |
| Số người | 30 đấu 30 | Gốc |
| Người thật tối thiểu | 1, phần còn lại là bot | Mới. Gốc cần hơn 20 người |
| Quá 60 người đăng ký | Ai đăng ký trước vào trước, người dư được ưu tiên trận sau | Chỉnh. Gốc mở thêm trận |
| Chia phe | Ngẫu nhiên, số người thật hai phe lệch nhau tối đa 1 | Chỉnh |
| Điều kiện cấp | Không có, vì mọi nhân vật đều cấp 119 | Chỉnh. Gốc từ cấp 60 và chia theo cấp |
| Thời gian | 30 giây chuẩn bị, 20 phút đánh | Chỉnh. Gốc đánh 30 phút |

Bang hội không ảnh hưởng tới phe: hai người cùng bang có thể ở hai bên. Trong trận, tên đồng đội màu xanh, tên địch màu đỏ. Trân thú không được vào, giống bang chiến.

## 3. Bản đồ

Tọa độ tính theo ô của map, mỗi ô 1 mét. Hai phe đối xứng qua tâm bản đồ, riêng trại và chủ soái lệch vài mét theo map gốc. Các vị trí dưới đây đã được đo lại trên mô hình 3D, nên khác bản nháp đầu, vốn ước từ bản đồ nhỏ.

| Công trình | Liêu (bắc) | Tống (nam) |
|---|---|---|
| Trại hồi sinh | (19, 88) | (297, 233) |
| Tháp ngoài cánh tây | (108, 92) | (108, 238) |
| Tháp ngoài giữa | (160, 101) | (159, 228) |
| Tháp ngoài cánh đông | (212, 92) | (211, 238) |
| Thanh Long | (106, 58) | (108, 277) |
| Bạch Hổ | (126, 85) | (124, 250) |
| Chu Tước | (194, 85) | (196, 250) |
| Huyền Vũ | (212, 58) | (212, 277) |
| Chủ soái | (159, 24) | (159, 295) |

Ba đỉnh: Tây (106, 160), Trung (159, 160), Đông (210, 160).

Chạy bộ từ trại tới tháp ngoài gần nhất mất khoảng 30 giây, tới đỉnh gần nhất khoảng 50 giây.

Vị trí trại hồi sinh lấy từ map gốc. Vị trí tháp, chủ soái và đỉnh là đề xuất, vì file gốc không ghi.

## 4. Diễn biến một trận

1. **Mở màn.** Chỉ tháp ngoài và người chơi bị đánh. Tháp Tứ Tượng và chủ soái bất tử. *(Gốc)*
2. **Phá Tứ Tượng.** Mở khi phe bạn phá hết 3 tháp ngoài của địch **và** đạt 2.000 điểm phe. *(Chỉnh. Gốc là 3.000 điểm cho trận 30 phút)*
3. **Hạ chủ soái.** Mở khi cả 4 tháp Tứ Tượng của địch đã đổ. *(Gốc)*
4. **Kết thúc.** Hạ chủ soái là thắng ngay. *(Gốc)*

Hết 20 phút mà hai chủ soái còn sống thì so lần lượt, hơn ở mục nào thì thắng ở mục đó *(Gốc)*:

1. Phần trăm máu chủ soái còn lại.
2. Số tháp Tứ Tượng còn lại.
3. Tổng máu các tháp Tứ Tượng.
4. Tổng điểm phe.

Bằng nhau cả bốn mục là hòa, hai phe cùng nhận thưởng thua.

## 5. Công trình

| Loại | Máu | Đòn đánh | Riêng |
|---|---|---|---|
| Tháp ngoài | 450.000 | 8% máu tối đa của mục tiêu, 2 giây một lần, tầm 12 mét | Đánh kẻ gần nhất |
| Thanh Long | 180.000 | 6%, lan sang 2 người đứng gần | Trị đội hình đứng cụm |
| Bạch Hổ | 180.000 | 15%, 3 giây một lần, một mục tiêu | Đánh rất đau |
| Chu Tước | 180.000 | 4% mỗi giây trong vòng lửa 5 mét | Buộc phải di chuyển |
| Huyền Vũ | 180.000 | 5%, làm chậm 30% trong 3 giây | Khi còn đứng, các tháp Tứ Tượng khác và chính nó giảm 20% sát thương nhận |
| Chủ soái | 500.000 | 10%, lan quanh mình, tầm 6 mét | Quay về chỗ và không hồi máu nếu bị kéo xa quá 15 mét |

Tất cả số trong bảng là **Mới**. Công trình không hồi máu, miễn nhiễm khống chế và miễn nhiễm chiêu giảm máu tối đa.

**Cơ sở để đặt máu.** Mỗi mức máu được thử ba hoặc bốn trận đầy đủ, 30 bot đấu 30 bot trên map này:

| Tháp ngoài / Tứ Tượng / chủ soái | Kết quả |
|---|---|
| 1.500.000 / 2.000.000 / 5.000.000 (bản nháp) | Bốn trận đều hết giờ, không tháp Tứ Tượng nào đổ |
| 700.000 / 400.000 / 1.000.000 | Ba trận đều hết giờ, không tháp Tứ Tượng nào đổ |
| 450.000 / 300.000 / 700.000 | Một trận hạ chủ soái ở phút 12, hai trận hết giờ |
| 450.000 / 180.000 / 500.000 (đang dùng) | Một trận hạ chủ soái ở phút 13, hai trận hết giờ nhưng đã có tháp Tứ Tượng đổ |

**Đo lại ngày 27/12/2026.** Bốn lượt trên chạy với mô phỏng tính đường đi quá chậm, nên bot đứng yên phần lớn thời gian. Sau khi sửa mô phỏng cho sát máy chủ thật và cho bot công tháp ưu tiên tháp hơn người, mức đang dùng cho kết quả: 7 trên 10 trận hạ được chủ soái, từ phút 10 đến 15, ba trận còn lại hết giờ.

Bản nháp ước quá cao vì bot dành phần lớn thời gian đánh nhau, không phải đánh tháp. Người thật đánh khác bot, nên nên xem lại sau vài trận thật.

## 6. Ba đỉnh

| Luật | Giá trị | Nguồn |
|---|---|---|
| Chiếm | Đứng trong vòng 6 mét đủ 8 giây khi không có địch trong vòng | Mới |
| Điểm khi chiếm | 50 điểm phe | Chỉnh. Gốc có cho điểm nhưng không ghi số |
| Điểm khi giữ | 5 điểm phe mỗi 10 giây, cho từng đỉnh | Mới |
| Giữ cả ba đỉnh 3 phút liền | Gọi "Xe" chạy đường giữa, 400.000 máu, đánh công trình 1% máu tối đa mỗi giây | Chỉnh. Gốc cần 6 phút |

Mỗi phe chỉ có một Xe trên sân. Muốn gọi chiếc tiếp theo, phe phải giữ đủ ba đỉnh thêm 3 phút sau khi chiếc cũ bị phá. Xe chỉ đánh công trình đang mở, và không đánh người.

Bản gốc còn có sáu đỉnh cố định của hai phe, dùng để gọi lính theo đợt. Đề xuất để phần lính sang giai đoạn sau, vì trận đã có 60 người và thêm lính sẽ nặng máy chủ.

## 7. Điểm

**Điểm phe** quyết định mốc 2.000 và việc phân định khi hết giờ. **Điểm cá nhân** quyết định thứ hạng nhận thưởng.

| Hành động | Điểm cá nhân | Điểm phe | Nguồn |
|---|---|---|---|
| Hạ một người | 10, cộng 2 cho mỗi mạng liên tiếp trước đó, tối đa 30 | Bằng điểm cá nhân | Gốc, từ bản bốn tế đàn |
| Hỗ trợ (đánh trúng trong 10 giây trước khi địch ngã) | 4 | 0 | Mới |
| Gây 10.000 sát thương lên người | 1 | 0 | Mới |
| Chịu 20.000 sát thương từ người | 1 | 0 | Mới |
| Hồi 10.000 máu cho đồng đội | 1 | 0 | Mới |
| Phá tháp ngoài | Chia 150 theo sát thương | 300 | Mới |
| Phá tháp Tứ Tượng | Chia 250 theo sát thương | 500 | Mới |
| Hạ chủ soái | Chia 500 theo sát thương | Thắng trận | Mới |
| Đòn cuối vào công trình | Gấp đôi phần của mình | 0 | Gốc |
| Chiếm đỉnh | 20 cho mỗi người đứng trong vòng | 50 | Mới |

Sát thương, chịu đòn và trị liệu chỉ vào điểm cá nhân, để không ai cày điểm phe bằng cách đánh qua lại hoặc tự hồi máu.

Trong các trận thử, một phe chạm mốc 2.000 điểm vào khoảng phút 7 đến phút 11.

**Chống cày điểm**

- Hạ cùng một người lần thứ ba trở đi trong 3 phút thì không được điểm.
- Máu hồi dư không tính.
- Chuỗi mạng về 0 khi ngã.

## 8. Ngã xuống và rời trận

- Hồi sinh sau 15 giây tại trại, được bảo vệ 10 giây, ra chiêu là hết. Giống bang chiến hiện có. *(Chỉnh)*
- Không mất tiền, đồ hay điểm. *(Gốc)*
- Địch không vào được trại hồi sinh. *(Mới)*
- Rớt mạng: bot đánh thay, quay lại trong 3 phút thì lấy lại chỗ và điểm. *(Mới)*
- Bấm Rời trận: mất thưởng của trận đó. *(Gốc)*
- Dưới 80 điểm cá nhân thì không có thưởng, để tránh treo máy. *(Mới)*

## 9. Phần thưởng

Hạng tính riêng trong từng phe và **tính cả bot**, để người chơi một mình không tự nhiên đứng nhất. Bot không nhận thưởng.

| Hạng trong phe | KNB khi thắng | KNB khi thua | Hợp Thành Phù | Ngọc | Đồ 8x 10 sao |
|---|---|---|---|---|---|
| 1 | 50.000 | 30.000 | 3 | 1 ngọc cấp 9 | Chắc chắn 1 món |
| 2 đến 3 | 35.000 | 20.000 | 2 | 1 ngọc cấp 8 | Chắc chắn 1 món |
| 4 đến 10 | 25.000 | 15.000 | 1 | 20% ngọc cấp 8 | 50% |
| 11 đến 30 | 15.000 | 10.000 | Thắng được 1 | Không | 20% |

Cơ hội thêm cho đồ hiếm, quay riêng từng loại:

| Hạng trong phe | Đồ 11x | Thần khí 102 | Trùng Lâu |
|---|---|---|---|
| 1 | 10% | 3% | 1% |
| 2 đến 3 | 5% | 1,5% | 0,5% |
| 4 đến 10 | 2% | 0,6% | 0,2% |

Tỷ lệ của hạng 1 bằng người giữ quyền boss Bạch Lâm Hy hiện nay. Để so sánh, hạ Bạch Lâm Hy với tư cách người giữ quyền luôn được 10.000 KNB, 1 Hợp Thành Phù và 1 món 8x. Một trận Tống Liêu dài hơn nhiều và chỉ có hai lần mỗi ngày, nên thưởng cao hơn.

**Cách nhận:** tới Sứ Giả Tống Liêu bất cứ lúc nào. Còn thưởng chưa nhận thì không đăng ký được trận sau. *(Gốc)* Cách này không cần làm hệ thống thư.

## 10. Để giai đoạn sau

Các phần này có trong bản gốc nhưng game chưa có nền để làm:

| Phần | Còn thiếu |
|---|---|
| Danh hiệu theo số trận thắng: 1, 10, 20, 50, 100 | Hệ thống danh hiệu |
| Tọa kỵ 7 ngày cho hạng nhất mỗi phe | Đồ có hạn dùng |
| Lính theo đợt | Đo lại tải máy chủ khi có 60 người |
| Hộp cờ Lục Bác, trang bị chiến trường | Bộ đồ và cách nâng cấp riêng |

Tuyến hành quân gốc đã có trong `rules/Songliao_War_patrolpoint.ini`, dùng được khi làm lính và Xe.

## 11. Việc kỹ thuật cần biết trước

- Dữ liệu đường đi do `scripts/lac-duong/build-tonglieu-map.ts` tạo. Đỉnh Trung nằm trên tấm lưới sắt phía trên một hố sâu 18 mét, nên phải đánh dấu tấm lưới là đi được.
- Khi trận mở, bot ở Lạc Dương và bang chiến được điều sang, thiếu thì máy chủ thêm bot tạm.
- Bot chia ba việc: 12 trong 20 bot đi phá tháp, 5 đi chiếm đỉnh, 3 ở lại thủ.
- Phần thưởng của người vắng mặt lúc trận kết thúc chỉ nằm trong bộ nhớ máy chủ tới khi họ quay lại. Khởi động lại máy chủ trước đó thì mất.

## 12. Cần bạn quyết

Code đang dùng: hai trận mỗi ngày, chia phe ngẫu nhiên, thưởng như mục 9, 20 phút.

1. **Lịch:** hai trận mỗi ngày như trên, hay chỉ vài tối mỗi tuần như bản gốc?
2. **Chia phe:** ngẫu nhiên như bản gốc, hay cho người cùng bang đứng chung phe?
3. **Thưởng:** mức KNB và tỷ lệ đồ hiếm ở mục 9 có quá cao hay quá thấp không?
4. **Thời gian:** 20 phút, hay giữ 30 phút như bản gốc? Nếu 30 phút thì mốc điểm trở lại 3.000 và máu công trình tăng khoảng một nửa.
