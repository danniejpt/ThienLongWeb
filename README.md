# Lạc Dương · TLBB Web

Mini game Kích Sát Thiên Tử chạy trên trình duyệt. Khám phá Lạc Dương và Tung Sơn, chọn môn phái, khảm ngọc, nuôi thú và tham gia hội Hoa Đăng.

## Kiến trúc

- Next.js, React và TypeScript phục vụ sảnh đăng nhập, giao diện game và API.
- Three.js và WebGL hiển thị thế giới 3D.
- Node.js và WebSocket xử lý chuyển động, chiến đấu và đồng bộ người chơi.
- PostgreSQL lưu tài khoản, phiên đăng nhập, nhân vật và trang bị.

## Chạy trên máy cá nhân

Dùng Node.js 24, npm và PostgreSQL 18 trở lên với database UTF-8. Chạy các lệnh từ thư mục gốc của bản sao dùng để chạy thử. Nếu môi trường có quy định riêng về thư mục build, chuẩn bị bản sao ở nơi được phép trước khi cài đặt.

1. Tạo một database trống và tài khoản PostgreSQL có quyền tạo bảng.
2. Chạy npm ci. Sao chép [.env.example](.env.example) thành `.env.local`.
3. Đặt `LUOYANG_DATABASE_URL` thành chuỗi kết nối PostgreSQL của bạn. Tạo `SESSION_SECRET` bằng lệnh sau và chép kết quả vào tệp môi trường. Giữ bí mật hai giá trị này.

~~~sh
node -p "require('node:crypto').randomBytes(32).toString('base64url')"
~~~

4. Giữ `LUOYANG_WEB_ORIGINS=http://127.0.0.1:3229` và `LUOYANG_GAME_WS_URL=ws://127.0.0.1:3230/play` khi chạy thử. Kiểm tra đúng database trước khi khởi tạo bảng.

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

## Hướng dẫn cho AI agent

Đọc [AGENTS.md](AGENTS.md) và tài liệu Next.js đi kèm phiên bản đã cài. Xác nhận môi trường, database và tiến trình đang chạy trước khi thay đổi. Giữ nguyên dữ liệu người chơi khi đồng bộ mã. Không đưa tệp môi trường, token hoặc bản sao database vào Git.

- Trang chủ ở [page.tsx](app/%28game%29/%28lac-duong%29/page.tsx). Các thư mục trong ngoặc không tham gia URL.
- Mã game server ở [luoyang-online](lib/luoyang-online). Lệnh khởi động dùng [game-server.ts](scripts/lac-duong/game-server.ts).
- Kiểm tra kết nối theo thứ tự PostgreSQL, game server, web. Nếu đăng nhập trả 503, kiểm tra migration và định dạng SESSION_SECRET. Nếu không vào được game, kiểm tra origin, cổng và WebSocket.
- Chạy `npm run check`, `npm test` và `npm run build` trong bản sao kiểm thử. Hai bài tích hợp cần `TEST_LUOYANG_DATABASE_URL` trỏ tới database thử nghiệm riêng.
- Khi được yêu cầu cấp tiền trên database thử nghiệm, xác nhận đúng tài khoản, cho nhân vật thoát và chờ hết phiên ghi. Ví nằm trong `luoyang_world_state.equipment.wallet`. KNB dùng đơn vị nguyên, vàng và giao tử lưu theo đồng. Đối chiếu số dư qua API trạng thái sau khi đăng nhập lại.
