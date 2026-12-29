# Exness Bridge cho GOLD-TRADING-SMC V15.0

Trình duyệt web (GitHub Pages) không thể gắn các header ký bảo mật `EXN-*` (Ed25519) vào kết nối WebSocket trực tiếp tới Exness và không nên lưu lộ Private Key trong mã nguồn công khai. Thư mục này là một cầu nối Node.js nhỏ gọn để:

1. Ký handshake `GET` bằng Ed25519 (`EXN-API-KEY`, `EXN-TIMESTAMP`, `EXN-SIGN-VERSION`, `EXN-DATA`, `EXN-SIGN`).
2. Gọi Host Discovery (`/v1/trading/access-point?account_id=...`) để lấy đúng Access Point của tài khoản.
3. Kết nối `wss://{access_point}/v1/server-events/accounts/{account_id}/ws/ticks` và đăng ký mã `XAUUSD`.
4. Chuyển tiếp giá live (`bid`, `ask`, `price`, `time`) sang giao diện web **GOLD-TRADING-SMC**.

## Cách chạy nhanh trên máy (Node.js >= 18)

```bash
cd exness_bridge
npm install
cp .env.example .env
```

Có 2 cách điền thông tin tài khoản Exness:
- **Cách 1 (Khuyên dùng - an toàn hơn):** Mở file `.env` và điền `EXNESS_ACCOUNT_ID`, `EXNESS_API_KEY`, `EXNESS_PRIVATE_KEY`, rồi chạy `npm start`.
- **Cách 2 (Tự điền trực tiếp trên web):** Chạy `npm start` ngay (có thể để trống `.env`), sau đó mở tab **Dữ liệu** trên web **GOLD-TRADING-SMC**, chọn nguồn **Exness Trading API (giá live qua Bridge)**, điền `ws://localhost:8787`, Account ID, API Key, Secret/Private Key rồi bấm **Lưu & Kết nối Exness**.

## Lưu ý nếu gặp lỗi chữ ký / xác thực

Nếu Exness trả lỗi `signature` hoặc `401 Unauthorized`, hãy đối chiếu 2 điểm sau với trang **Request Signing** trong Developer Portal của bạn:
1. Định dạng trường JSON bên trong `EXN-DATA` trong hàm `signExnessRequest()` của `server.js`.
2. Định dạng `EXNESS_PRIVATE_KEY` (PEM PKCS#8 `-----BEGIN PRIVATE KEY-----...` hay seed Ed25519 32-byte dạng hex/base64).
