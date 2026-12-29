# Exness Bridge cho GOLD-TRADING-SMC V15.0 (v2.1 · Gemini AI Auto Scan)

Trình duyệt web (GitHub Pages) không thể gắn các header ký bảo mật `EXN-*` (Ed25519) vào kết nối WebSocket trực tiếp tới Exness và không nên lưu lộ Private Key hay Gemini API Key trong mã nguồn công khai. Thư mục này là cầu nối Node.js để:

1. Ký handshake `GET` bằng Ed25519 (`EXN-API-KEY`, `EXN-TIMESTAMP`, `EXN-SIGN-VERSION`, `EXN-DATA`, `EXN-SIGN`).
2. Gọi Host Discovery (`/v1/trading/access-point?account_id=...`) để lấy đúng Access Point của tài khoản.
3. Kết nối `wss://{access_point}/v1/server-events/accounts/{account_id}/ws/ticks` và đăng ký mã `XAUUSD`, `BTCUSD`.
4. Chuyển tiếp giá live (`bid`, `ask`, `price`, `time`) sang giao diện web **GOLD-TRADING-SMC**.
5. **(Mới · v2.1)** Quét tín hiệu tự động bằng **Gemini API** qua endpoint server-side, lưu & theo dõi trạng thái `pending` / `open` / `win` / `loss` theo giá live và broadcast `{ type: 'ai_signal', signal }` về mọi thiết bị đang mở web.

## Biến môi trường trên Render / `.env` (Node.js >= 18)

| Biến | Bắt buộc | Mô tả |
|------|----------|-------|
| `EXNESS_ACCOUNT_ID` | Khuyên dùng | Account ID Exness |
| `EXNESS_API_KEY` | Khuyên dùng | API Key Exness |
| `EXNESS_PRIVATE_KEY` | Khuyên dùng | Private Key Ed25519 (PEM hoặc base64/hex) |
| `GEMINI_API_KEY` | Cho AI Auto server | API Key Google AI Studio (Gemini) |
| `GEMINI_MODEL` | Tuỳ chọn | Mặc định: `gemini-2.5-flash` |

> Nếu bạn chưa điền `GEMINI_API_KEY` trên Render, giao diện web **vẫn tự quét được** bằng Gemini API Key đã lưu trong trình duyệt (`⚙️ Key`).

## Endpoints mới (v2.1)

- `GET /health` — trả thêm `hasGeminiKey`, `geminiModel`, `aiSignalCount`.
- `POST /api/ai-scan` — nhận `{ snapshot, apiKey?, model?, minConfidence?, force? }`, gọi Gemini trả về JSON tín hiệu (`BUY`/`SELL`/`WAIT`), kiểm tra hình học `SL`/`TP`, chống trùng và broadcast qua WebSocket. Có cooldown 3 phút cho mỗi cặp `symbol + tf` (trừ khi `force: true`).
- `GET /api/ai-signals?sym=PAXGUSDT` — lấy danh sách tín hiệu AI Auto đang lưu trên server.
- `DELETE /api/ai-signals?sym=PAXGUSDT` — xoá danh sách tín hiệu AI Auto trên server.

## Chạy nhanh trên máy

```bash
cd exness_bridge
npm install
npm start
```
