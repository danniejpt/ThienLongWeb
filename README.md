# Lạc Dương · TLBB Web

Mini game Kích Sát Thiên Tử chạy trên trình duyệt. Khám phá Lạc Dương và Tung Sơn, chọn môn phái, khảm ngọc, nuôi thú và tham gia hội Hoa Đăng.

## Kiến trúc

- Next.js, React và TypeScript phục vụ sảnh đăng nhập, giao diện game và API.
- Three.js và WebGL hiển thị thế giới 3D.
- Node.js và WebSocket xử lý chuyển động, chiến đấu và đồng bộ người chơi.
- SQLite lưu tài khoản, phiên đăng nhập, nhân vật và trang bị trong một tệp mà web và game server dùng chung. Mã dùng `node:sqlite` có sẵn trong Node.js.

## Chạy trên máy cá nhân

Dùng Node.js 24 trở lên và npm. Không cần cài máy chủ database. Chạy các lệnh từ thư mục gốc của bản sao dùng để chạy thử. Nếu môi trường có quy định riêng về thư mục build, chuẩn bị bản sao ở nơi được phép trước khi cài đặt.

1. Chạy npm ci. Sao chép [.env.example](.env.example) thành `.env.local`.
2. `LUOYANG_DATABASE_PATH` là đường dẫn tệp SQLite, mặc định `.data/luoyang.sqlite` tính từ thư mục gốc. Web và game server phải trỏ tới cùng một tệp.
3. Tạo `SESSION_SECRET` bằng lệnh sau và chép kết quả vào tệp môi trường. Giữ bí mật giá trị này.

~~~sh
node -p "require('node:crypto').randomBytes(32).toString('base64url')"
~~~

4. Giữ `LUOYANG_WEB_ORIGINS=http://127.0.0.1:3229` và `LUOYANG_GAME_WS_URL=ws://127.0.0.1:3230/play` khi chạy thử. Kiểm tra đúng đường dẫn trước khi khởi tạo bảng. Lệnh này tạo tệp nếu chưa có và giữ nguyên dữ liệu cũ.

~~~sh
npm run db:migrate
~~~

5. Khởi động game server và web trong hai cửa sổ terminal riêng.

~~~sh
npm run game:server
~~~

~~~sh
npm run dev -- --hostname 127.0.0.1 --port 3229
~~~

6. Kiểm tra [game server](http://127.0.0.1:3230/healthz) trả về `ready: true`. Mở [sảnh](http://127.0.0.1:3229/), đăng ký, tạo nhân vật rồi vào game. Tài khoản và dữ liệu chơi không đi kèm mã nguồn.

Game server mặc định lắng nghe trên mọi giao diện mạng. Khi chỉ chạy cá nhân, giới hạn kết nối đến cổng 3230 ở máy cục bộ. Khi triển khai web qua HTTPS, dùng WebSocket bảo mật và cấu hình đúng origin của web.

## Dữ liệu SQLite

- Web và game server phải chạy trên cùng một máy với ổ đĩa bền vững. Không đặt tệp trên ổ mạng.
- Khi đang chạy, dữ liệu mới có thể nằm trong tệp `-wal` bên cạnh. Để sao lưu, dừng cả hai tiến trình rồi chép tệp `.sqlite` cùng các tệp `-wal` và `-shm` nếu có.
- Để chuyển dữ liệu từ PostgreSQL cũ, dừng web và game server, đặt `LUOYANG_DATABASE_URL` thành chuỗi kết nối cũ và `LUOYANG_DATABASE_PATH` thành một tệp chưa tồn tại, rồi chạy lệnh sau. Database cũ chỉ được đọc. Xóa `LUOYANG_DATABASE_URL` sau khi chuyển xong.

~~~sh
npm run db:import-postgres
~~~

## Quản lý tài khoản

Trang quản trị ở [/admin](http://127.0.0.1:3229/admin). Đặt `LUOYANG_ADMIN_PASSWORD` từ 12 ký tự trong `.env.local` để mở trang, bỏ trống để tắt. Mật khẩu này tách khỏi tài khoản game, và đổi nó sẽ đăng xuất mọi phiên quản trị. Khi đưa web ra mạng, chỉ mở trang này qua HTTPS.

Có thể làm các việc tương tự bằng dòng lệnh. Chạy `npm run admin help` để xem các lệnh. Công cụ đọc thẳng tệp ở `LUOYANG_DATABASE_PATH` và chỉ dùng trên máy chứa tệp đó. Sau khi cập nhật mã, chạy `npm run db:migrate` trước.

~~~sh
npm run admin list
npm run admin password tenban
npm run admin lock tenban lý do khóa
npm run admin unlock tenban
npm run admin give tenban knb 5000
npm run admin give tenban gold 500
~~~

Đổi mật khẩu và khóa tài khoản sẽ ngắt phiên đang mở. Lệnh cộng hoặc trừ tiền chỉ chạy khi nhân vật đã thoát game. Mọi thay đổi được ghi vào `luoyang_audit_events`.

## Tặng trang bị

Quân Nhu Quan ở lôi đài Lạc Dương tặng mỗi nhân vật một lần trọn bộ đồ Tiệm Nguyên Bảo hợp phái, mỗi món tối đa 4 ngọc. Dấu đã nhận nằm trong dữ liệu nhân vật, không cần cập nhật database.

## Lệnh bài

Khổng Tướng Như ở lôi đài Lạc Dương trao Bang Hội Lệnh Bài và làm mọi thao tác nâng cấp: thăng 5 cấp, tăng 8 sao, tẩy luyện dòng mở rộng, Tứ Tượng Bảo Châu tới cấp 50, học và đổi kỹ năng bị động. Bảng số và phí nằm trong [command-token.ts](lib/lac-duong-combat/command-token.ts). Game chưa có điểm cống hiến bang, nên 1 điểm trong bảng gốc được tính thành 10 KNB. Những số ghi "suy ra" trong tệp không có nguồn gốc rõ ràng. Lệnh Bài nằm trong dữ liệu nhân vật, không cần cập nhật database.

Yến Thanh (NPC 114 có sẵn ở Lạc Dương) lo Ám Khí: tu luyện tới cấp 119, đột phá, tẩy điểm, tẩy phẩm chất, lĩnh ngộ kỹ năng, luyện chế lên Kim Sí Linh Vũ, tăng 8 sao, tẩy Liên Kích, tôi độc và luyện độc. Ám Khí đang đeo nhận điểm tu luyện khi diệt quái, và tự đột phá bình cảnh nếu đủ phí. Hệ số điểm là `HIDDEN_WEAPON_KILL_EXP` trong `lib/luoyang-online/world.ts`. Bảng số nằm trong [hidden-weapon.ts](lib/lac-duong-combat/hidden-weapon.ts). Tiêu Ưng ở lôi đài lo Long Văn: trưởng thành tới cấp 100, tăng 9 sao, tẩy thuộc tính chính, học và tăng ba dòng mở rộng. Quy tắc nằm trong [dragon-tattoo.ts](lib/lac-duong-combat/dragon-tattoo.ts), bảng giá trị theo cấp nằm trong [dragon-tattoo.json](research/lac-duong-equipment/dragon-tattoo.json).

Kim Sí Linh Vũ và nguyên liệu không có `price` trong các tệp trên và dưới đây (gồm cả Hoán Linh Dịch để tăng sao Lệnh Bài) không bán bằng KNB. Chúng rơi từ boss, Tống Liêu, Phượng Hoàng Cổ Thành; nguyên liệu còn có trong Hoa Đăng. Danh sách gói nguyên liệu là `UPGRADE_BUNDLES` trong `equipment-state.ts`. Các món này nằm trong dữ liệu nhân vật, không cần cập nhật database.

## Giám định, cường hóa, điêu văn và Võ Hồn

Ba NPC ở lôi đài Lạc Dương được khai báo trong [forge-npcs.ts](app/(game)/(lac-duong)/forge-npcs.ts). Bảng số lấy từ game gốc, các số của riêng game này được ghi rõ trong chú thích.

- Phong Hồ Tử: giám định, tư chất (đồ thường quay 1 đến 250 điểm, thần khí 126 đến 250), cường hóa tới +99 và chuyển cường hóa. Ám Khí, Long Văn và Lệnh Bài cũng cường hóa và giám định tư chất được. Từ +9 dùng Chí Tôn Cường Hóa Tinh Hoa và chỉ tăng Xuyên Thích hoặc Kháng Xuyên Thích. Phí, tỷ lệ, Xuyên Thích và thưởng Thiên Nhuệ, Địa Bàn theo bảng client gốc ([enhancement.json](lib/lac-duong-combat/enhancement.json)); mỗi lần thất bại cộng thêm một lần tỷ lệ của bậc đó, khớp với người chơi bản gốc kể lại (lên +8 chắc chắn sau 99 lần thất bại, lên +9 trong khoảng 200 lần). Quy tắc nằm trong [refinement.ts](lib/lac-duong-combat/refinement.ts). Đồ mua ở tiệm đã giám định sẵn, đồ boss và sự kiện thì chưa.
- Trương Hàng Long: 42 loại điêu văn 10 cấp, tinh hội 50 cấp và đặc tính. Quy tắc nằm trong [engraving.ts](lib/lac-duong-combat/engraving.ts), bảng số nằm trong [engraving.json](research/lac-duong-equipment/engraving.json). Hai đặc tính Sinh Tân và Di Thần đi cùng 26 món ăn, 2 tiệc bang và 22 dược phẩm bí chế trong [secret-provisions.ts](lib/secret-provisions.ts): món thường bán ở tiệm KNB, món tốt nhất chỉ rơi từ boss và sự kiện.
- Vũ Đồng: Võ Hồn 119 cấp, hợp thành 7 cấp, 16 dòng mở rộng và 44 kỹ năng. Quy tắc nằm trong [martial-soul.ts](lib/lac-duong-combat/martial-soul.ts), bảng số nằm trong [martial-soul.json](research/lac-duong-equipment/martial-soul.json). Hệ số kinh nghiệm khi diệt quái là `SOUL_KILL_EXP` trong `lib/luoyang-online/world.ts`, tốc độ hao tuổi thọ là `SOUL_LIFE_HITS` (số đòn đánh trúng cho mỗi điểm).
- Huyễn Hồn nằm trong cửa sổ của Vũ Đồng: 6 loại, 10 bậc, mỗi bậc 10 cấp, hai vị Càn và Khôn, tối đa 100 lần nâng mỗi ngày. Quy tắc nằm trong [phantom-soul.ts](lib/lac-duong-combat/phantom-soul.ts), bảng số nằm trong [phantom-soul.json](research/lac-duong-equipment/phantom-soul.json). Mô hình trên người là mô hình gốc: Võ Hồn đổi hình từ cấp hợp thành 5, Huyễn Hồn đổi hình ở bậc 5 và bậc 8. Chúng nằm trong `public/assets/lac-duong-local/souls`, xuất bằng [import-tlbb-souls.ts](scripts/lac-duong/import-tlbb-souls.ts) từ gói dữ liệu kiểm thử của kho `vubach2912/372dragon`. Gói đó thiếu bảng vị trí gắn và biểu tượng, nên chỗ đứng sau vai là số tự đặt và biểu tượng được dựng từ mô hình.

### Phần nội suy

Những phần dưới đây không có trong bảng client gốc. Khi tìm được nguồn chính thức thì sửa tại tệp ghi kèm.

| Phần | Giá trị đang dùng | Dựa vào | Nơi sửa |
| --- | --- | --- | --- |
| Tỷ lệ cường hóa sau thất bại | Mỗi lần thất bại cộng thêm một lần tỷ lệ của bậc | Người chơi bản gốc kể lại | `enhanceChance` trong [refinement.ts](lib/lac-duong-combat/refinement.ts) |
| Xuyên Thích lên quái | Gấp 5 lần so với lên người | Máy chủ dựng lại và một bài thử của người chơi | `pierceDamage` trong [math.ts](lib/lac-duong-combat/math.ts) |
| Cấp Thủ khi đánh quái | Hồi một phần năm | Máy chủ dựng lại | [engraving.ts](lib/lac-duong-combat/engraving.ts), [engine.ts](lib/lac-duong-combat/engine.ts) |
| Hiệu ứng hạt, màu và chuyển động của Võ Hồn, Huyễn Hồn | Màu theo hệ, nhiều hạt hơn khi đổi hình, lao lên khi ra chiêu | Tự đặt, chỉ là hình ảnh | [soul-aura.ts](app/(game)/(lac-duong)/soul-aura.ts) |
| Vị trí Võ Hồn trên người | Sau vai phải | Tự đặt, chỉ là hình ảnh | [soul-appearance.ts](app/(game)/(lac-duong)/soul-appearance.ts) |
| Kinh nghiệm Võ Hồn khi diệt quái | `SOUL_KILL_EXP` | Tự đặt để cày nhanh | [world.ts](lib/luoyang-online/world.ts) |
| Tầm của tiệc bang | 10 m | Tự đặt | `FEAST_RANGE` trong [secret-provisions.ts](lib/secret-provisions.ts) |
| Giá KNB và tỷ lệ rơi nguyên liệu | Theo từng món | Tự đặt | [equipment-state.ts](app/(game)/(lac-duong)/equipment-state.ts) và các tệp bảng ở trên |

Ngăn Nguyên liệu có 90 ô. Dữ liệu cũ 45 ô tự mở rộng khi nạp, không cần cập nhật database.

## Bot và bang chiến

Bot chạy ngay trong máy chủ game, mặc định 60 bot chia đều cho Thanh Long Bang và Bạch Hổ Bang. Thêm, bớt, chia bang, đưa bot về Lạc Dương hoặc gọi boss ở [/admin/bot](http://127.0.0.1:3229/admin/bot). Máy chủ nhận thay đổi sau khoảng 2 giây. Tối đa 80 bot. Đồ của bot mua từ Tiệm Nguyên Bảo theo bốn mức, và bot không nhận phần thưởng boss. Bình thường bot đi dạo khắp Lạc Dương. Khi người chơi bấm Gọi bang chiến ở Sứ Giả Bang Chiến, bot chạy về, vào trận theo cổng của bang và đợi nhau 7 đến 10 giây trước mỗi lần lên boss. 30 giây sau khi boss ngã, bot về lại Lạc Dương.

Người chơi vào Cổ Chiến Trường từ Sứ Giả Bang Chiến ở lôi đài Lạc Dương. Bản đồ này cắt từ Tung Sơn. Khi tệp Tung Sơn thay đổi, chạy lại:

~~~sh
node --import tsx scripts/lac-duong/build-war-map.ts
~~~

Phượng Hoàng Cổ Thành vào từ Sứ Giả Phượng Hoàng, cũng ở lôi đài. Trận mở khi có người chơi vào, và tối đa 12 bot mỗi bang vào theo. Bang có ít bot hơn được bù thêm bot trong lúc đánh, miễn tổng số không quá 80. Luật và thưởng ở [phoenix-war.ts](lib/luoyang-online/phoenix-war.ts). Khi đổi tệp bản đồ gốc, chạy hai lệnh sau rồi khởi động lại máy chủ game:

~~~sh
node --import tsx scripts/lac-duong/build-phoenix-map.ts
npm run game:pack
~~~

Cấu hình bot nằm trong bảng `luoyang_bot_control`, thưởng Tống Liêu đang chờ nằm trong bảng `luoyang_tonglieu_rewards`, nên cần chạy `npm run db:migrate` rồi khởi động lại máy chủ game sau khi cập nhật mã.

## Tống Liêu Đại Chiến

Tự mở ghi danh lúc 12:30 và 21:00 mỗi ngày, giờ Việt Nam, ở Sứ Giả Tống Liêu trên lôi đài Lạc Dương. Bot lấp cho đủ 30 đấu 30. Muốn mở ngay để thử, bấm Mở ghi danh ngay ở [/admin/bot](http://127.0.0.1:3229/admin/bot). Luật, máu tháp và phần thưởng nằm trong [thiết kế luật](research/songliao-war/thiet-ke-luat.md).

Sau khi sửa vị trí công trình hoặc dữ liệu map, chạy lại hai lệnh:

~~~sh
node --import tsx scripts/lac-duong/build-tonglieu-map.ts
npm run game:pack
~~~

## Hướng dẫn cho AI agent

Đọc [AGENTS.md](AGENTS.md) và tài liệu Next.js đi kèm phiên bản đã cài. Xác nhận môi trường, database và tiến trình đang chạy trước khi thay đổi. Giữ nguyên dữ liệu người chơi khi đồng bộ mã. Không đưa tệp môi trường, token hoặc bản sao database vào Git.

- Trang chủ ở [page.tsx](app/%28game%29/%28lac-duong%29/page.tsx). Các thư mục trong ngoặc không tham gia URL.
- Mã game server ở [luoyang-online](lib/luoyang-online). Lệnh khởi động dùng [game-server.ts](scripts/lac-duong/game-server.ts).
- Kiểm tra kết nối theo thứ tự tệp SQLite, game server, web. Nếu đăng nhập trả 503, kiểm tra migration và định dạng SESSION_SECRET. Nếu không vào được game, kiểm tra origin, cổng và WebSocket.
- Chạy `npm run check`, `npm test` và `npm run build` trong bản sao kiểm thử. Các bài tích hợp tự tạo và xóa database tạm.
- Khi được yêu cầu cấp tiền trên database thử nghiệm, xác nhận đúng tài khoản rồi dùng `npm run admin give`. Ví nằm trong `luoyang_world_state.equipment.wallet`. KNB dùng đơn vị nguyên, vàng và giao tử lưu theo đồng. Đối chiếu số dư qua API trạng thái sau khi đăng nhập lại.
