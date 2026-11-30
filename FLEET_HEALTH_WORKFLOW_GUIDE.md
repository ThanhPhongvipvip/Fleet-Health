# Fleet Health — Tài Liệu Tổng Hợp Toàn Bộ Dự Án & Đặc Tả Workflow Cho Agent

> Tài liệu này tổng hợp toàn bộ nội dung thư mục `Fleet-Health` (tài liệu đặc tả `GUIDE.md`, `README.md`, `IMPLEMENTATION_PLAN.md`, `docs/*`, `agents/*`, `agents/reports/*` và mã nguồn thực tế `backend/`, `frontend/`) thành một file Markdown duy nhất để AI agent có thể đọc nhanh, hiểu đúng kiến trúc/trạng thái code hiện tại và sử dụng **Archify** (`diagram_type: "workflow"`, `schema_version: 2`) để dựng workflow diagram.

---

## 1. Thông tin chung & Metadata kho mã nguồn

- **Tên dự án**: `Fleet Health` — System Monitoring Dashboard (Single Host)
- **Mục tiêu cốt lõi**: Ứng dụng web giám sát tài nguyên thời gian thực cho **duy nhất 1 máy chủ** đang chạy Node.js backend (CPU %, RAM % + used/total bytes, Disk % + used/total bytes của root filesystem). Mặc dù tên thư mục là `Fleet-Health`, phiên bản v1 **không** hỗ trợ multi-host/fleet, không lưu database (chỉ in-memory), không authentication, không cảnh báo ngưỡng.
- **Git Repository**:
  - `origin`: `https://github.com/ThanhPhongvipvip/Fleet-Health.git`
  - `HEAD` đã kiểm chứng: `bcffffa49b9a951dcb74dc10a02bad2d991b14bb` (nhánh `main`)
- **Tech Stack thực tế**:
  - **Backend (`backend/package.json`)**: Node.js 20+ (`"type": "module"`), TypeScript 5.3 (`strict: true`, `moduleResolution: "NodeNext"`), Express `^4.18.2`, Socket.IO `^4.7.2`, `systeminformation` `^5.21.23`, `dotenv` `^16.4.5`, `cors` `^2.8.5`, chạy dev bằng `tsx`, test bằng `vitest` + `socket.io-client`.
  - **Frontend (`frontend/package.json`)**: React `^18.2.0`, Vite `^5.4.0`, TypeScript 5.3 (`strict: true`, `moduleResolution: "bundler"`), `socket.io-client` `^4.7.2`, Ant Design (`antd` `^5.13.2`, Dark Theme), Recharts `^2.10.4`, test bằng `vitest` + `@testing-library/react` + `@testing-library/jest-dom` + `jsdom` + `socket.io` (devDependency phục vụ test server tạm thời).

---

## 2. Cấu trúc thư mục & Ranh giới sở hữu (File Ownership)

Toàn bộ dự án gồm 2 package độc lập (`backend/`, `frontend/`, không dùng monorepo tool hay shared npm workspace):

| Thành phần / File | Chủ sở hữu (Agent) | Vai trò chính |
|---|---|---|
| `GUIDE.md`, `IMPLEMENTATION_PLAN.md`, `docs/*.md` | `architect` (đọc bởi tất cả) | Source of truth (31 mục) + ghi chú kỹ thuật chi tiết & kế hoạch Phase 1–2 |
| `backend/package.json`, `tsconfig.json`, `.env.example` | `backend` | Cấu hình package Node.js ESM & TypeScript strict |
| `backend/src/types/metrics.ts` | `backend` (source of truth) | Schema chuẩn: `CpuMetrics`, `RamMetrics`, `DiskMetrics`, `MetricsPayload`, `SystemErrorPayload` |
| `backend/src/config/env.ts` | `backend` | Đọc `dotenv.config()`, parse env và clamp `SAMPLE_INTERVAL_MS >= 1000` |
| `backend/src/logger.ts` | `backend` | Console logger 4 mức (`debug`, `info`, `warn`, `error`) lọc theo `LOG_LEVEL` |
| `backend/src/services/systemMonitor.ts` | `backend` | `readMetrics()` gọi `Promise.allSettled([si.currentLoad(), si.mem(), si.fsSize()])` |
| `backend/src/routes/system.routes.ts` | `backend` | REST `GET /api/health` và `GET /api/system/snapshot` gắn tại `/api` |
| `backend/src/index.ts` | `backend` | Tạo Express + `httpServer` + `SocketIOServer`, CORS, graceful shutdown (`SIGTERM`/`SIGINT`), `unhandledRejection` |
| `backend/src/socket/registerSocket.ts` | `realtime` | `registerSocket(io)`, `startSampler(io, intervalMs)`, `stopSampler(handle)`, giữ `lastKnownPayload` |
| `frontend/src/types/metrics.ts` | `realtime` (mirror) | Bản sao **giống từng byte** của `backend/src/types/metrics.ts` |
| `frontend/src/hooks/useSystemSocket.ts` | `realtime` | Lifecycle Socket.IO qua `useRef`, 5 trạng thái kết nối, ring buffer 30 điểm, cleanup `.off()` an toàn cho StrictMode |
| `frontend/src/lib/constants.ts` | `frontend` (pre-created by `realtime`) | Hằng số `MAX_HISTORY_POINTS = 30` |
| `frontend/src/lib/format.ts` | `frontend` | `formatBytes()` (hệ nhị phân 1024) và `formatTimestamp()` (`HH:mm:ss`) |
| `frontend/src/context/MetricsProvider.tsx` | `frontend` | Gọi `useSystemSocket()` duy nhất 1 lần, cung cấp `useMetrics()` kèm guard |
| `frontend/src/components/ConnectionBanner.tsx` | `frontend` | Ant Design `Alert` cho `reconnecting`, `disconnected`, `error`, hoặc `connected` + `lastError` |
| `frontend/src/components/HostCard.tsx` | `frontend` | Card hiển thị host + 3 `MetricBlock` (CPU, Memory, Disk) với `Progress` circle & Recharts `AreaChart` |
| `frontend/src/App.tsx`, `main.tsx`, `index.html`, `vite.config.ts` | `frontend` | Layout Dark Theme (`ConfigProvider`), mounting `<StrictMode><MetricsProvider><App /></MetricsProvider></StrictMode>` |
| `backend/src/**/*.test.ts`, `frontend/src/**/*.test.tsx` | `tester` (+ test cơ bản từng phase) | Unit tests, ephemeral server Socket.IO integration tests, StrictMode & UI component tests |
| `agents/*.md`, `agents/ISSUES.md`, `agents/reports/*.md` | Hệ thống điều phối & `reviewer` | Prompt vai trò, log vấn đề xuyên suốt các phase và báo cáo hoàn thành |

---

## 3. Quy trình 1 — Multi-Agent Development Workflow (Quy trình phát triển bằng AI Subagent)

Dự án `Fleet-Health` được thiết kế và triển khai theo mô hình phân tách vai trò subagent nghiêm ngặt (ghi trong `README.md`, `IMPLEMENTATION_PLAN.md` và `agents/*.md`).

### 3.1. Nguyên tắc vận hành cốt lõi

1. **Specification trước, Code sau**: Không viết code khi chưa chốt `GUIDE.md` (31 mục) và kiểm tra xung đột kiến trúc.
2. **One agent → One responsibility & One important file → One owner**: Agent bị cấm sửa file ngoài phạm vi sở hữu (`Allowed files` / `Forbidden files`).
3. **Contract Parity Check**: Vì `backend` và `frontend` tách package, `realtime` agent bắt buộc đối chiếu `diff` giữa `backend/src/types/metrics.ts` và `frontend/src/types/metrics.ts`, đồng thời grep tên sự kiện `"system:metrics"` / `"system:error"`.
4. **Không tin "DONE" nếu thiếu bằng chứng**: Mọi phase phải có checkpoint verify (`type-check`, `build`, `npm test`, hoặc kiểm tra runtime thực tế) và ghi báo cáo vào `agents/reports/*.md`.
5. **Gaps/Conflicts → `agents/ISSUES.md`**: Không tự ý đổi spec hoặc im lặng sửa file của agent khác; mọi vấn đề đều ghi vào `agents/ISSUES.md` kèm phân loại `BLOCKER` / `SHOULD FIX` / `ACCEPTABLE FOR V1` / `INFORMATIONAL`.

### 3.2. Chuỗi 8 Phase thực thi

```text
Phase 0: Spec & Docs Authoring (README.md, GUIDE.md, docs/*, agents/*.md)
   │
   ▼
Phase 1–2: Architect Validation (agents/architect.md → IMPLEMENTATION_PLAN.md / CHECKLIST)
   │  • Quét xung đột trong GUIDE.md, kiểm tra §4/§6/§9/§10/§11
   │  • Chốt ambiguity: chọn Vitest, chốt constants.ts, giao sampler cho realtime
   │  • Gate: Không còn blocking issue mới mở Phase 3
   ▼
Phase 3: Backend Implementation (agents/backend.md → agents/reports/backend.md)
   │  • Tạo types/metrics.ts, config/env.ts, logger.ts, systemMonitor.ts, system.routes.ts, index.ts
   │  • Tạo stub registerSocket.ts đúng chữ ký tích hợp với realtime
   │  • Gate: readMetrics() đúng schema §11, npm run type-check & build pass
   ▼
Phase 4: Realtime & Contract Audit (agents/realtime.md → agents/reports/realtime.md)
   │  • Hoàn thiện registerSocket(io), startSampler(), stopSampler()
   │  • Tạo scaffold frontend tối thiểu + constants.ts (MAX_HISTORY_POINTS=30)
   │  • Mirror frontend/src/types/metrics.ts & viết useSystemSocket.ts
   │  • Contract Check: diff types + grep event strings + verify socket.io Manager listener
   ▼
Phase 5: Frontend UI Implementation (agents/frontend.md → agents/reports/frontend.md)
   │  • Mở rộng frontend/package.json (antd, recharts, vitest, testing-library)
   │  • Viết format.ts, MetricsProvider.tsx, ConnectionBanner.tsx, HostCard.tsx, App.tsx
   │  • Verify vite build, component tests, và chạy thử dev server localhost:4000 ↔ 5173
   ▼
Phase 6: Edge-Case Testing (agents/tester.md → tester-test-plan.md & reports/tester.md)
   │  • Viết test plan trước khi viết code test
   │  • Test với Socket.IO server thật (ephemeral port): StrictMode double-mount, 45-tick history cap,
   │    backend unavailable at startup, disconnect/reconnect giữ dữ liệu đóng băng
   │  • Test malformed/null systeminformation responses → phát hiện bug null crash & disk fallback
   ▼
Phase 7: Read-Only Review & Triage (agents/reviewer.md → agents/ISSUES.md)
   │  • Đối chiếu toàn bộ code với GUIDE.md §31, không trực tiếp sửa source code
   │  • Phân loại issue: BLOCKER (null crash), SHOULD FIX (disk rounding, /api/health, disk largest),
   │    ACCEPTABLE FOR V1 (startSampler gọi trong listen() callback)
   ▼
Phase 8: Targeted Fixes & Final Verification (agents/ISSUES.md resolutions)
      • Sửa đúng các lỗi được duyệt trong systemMonitor.ts & system.routes.ts
      • Thêm regression tests (systemMonitor.test.ts: 11 tests; system.routes.test.ts: 1 test)
      • Chốt phát hành (STOP, không feature creep)
```

### 3.3. Lựa chọn Model theo vai trò (từ `README.md`)

- **Haiku**: Tài liệu, format, phân tích nhỏ.
- **Sonnet**: Implementation, architecture, code review.
- **Opus**: Hệ thống phức tạp, conflict lớn, debug lỗi khó.

---

## 4. Quy trình 2 — Runtime System Monitoring & Telemetry Workflow (Luồng vận hành ứng dụng)

Đây là quy trình chạy thực tế giữa Backend Node.js (`backend/src/`) và Frontend React (`frontend/src/`).

### 4.1. Khởi động Backend & Cấu hình (`env.ts` → `index.ts`)

1. `backend/src/config/env.ts` gọi `dotenv.config()` trước khi các module khác đọc cấu hình:
   - `PORT` (mặc định `4000`)
   - `FRONTEND_ORIGIN` (mặc định `http://localhost:5173`, **không bao giờ dùng `"*"`**)
   - `SAMPLE_INTERVAL_MS` (mặc định `2000`, bị clamp `Math.max(sampleIntervalMs, 1000)` kèm `console.warn` nếu `< 1000` vì `si.currentLoad()` cần tối thiểu 1 giây giữa 2 tick để tính delta CPU chính xác)
   - `LOG_LEVEL` (mặc định `'info'`)
2. `backend/src/index.ts` khởi tạo theo trình tự:
   - Tạo `express()` app, `http.createServer(app)`, và `new SocketIOServer(httpServer, { cors: { origin: config.frontendOrigin, methods: ['GET', 'POST'] } })`.
   - Gắn `cors(...)`, `express.json()`, mount `createSystemRoutes()` tại `/api`.
   - Gọi `registerSocket(io)`.
   - Đăng ký `SIGTERM`, `SIGINT` (gọi `shutdown()`), và `process.on('unhandledRejection', ...)` làm lưới an toàn cuối.
   - `httpServer.listen(config.port, ...)` → bên trong callback bắt đầu gọi `samplerHandle = startSampler(io, config.sampleIntervalMs)`. *(Lưu ý: thực tế gọi `startSampler` trong callback của `listen()`, khác nhẹ thứ tự mô tả chữ nghĩa ở `GUIDE.md §7` nhưng đã được chấp nhận ở Phase 7/8).*

### 4.2. Chu kỳ lấy mẫu & Xử lý lỗi (`registerSocket.ts` ↔ `systemMonitor.ts`)

Mỗi `SAMPLE_INTERVAL_MS` (2000 ms), **một `setInterval` duy nhất toàn process** trong `startSampler(io, intervalMs)` thực thi hàm `tick()`:

1. Gọi `readMetrics()` trong `backend/src/services/systemMonitor.ts`.
2. `readMetrics()` thực thi song song `await Promise.allSettled([si.currentLoad(), si.mem(), si.fsSize()])`:
   - **Nhánh lỗi toàn phần** (`!cpuSuccess && !ramSuccess && !diskSuccess`):
     - Ghi `logger.error('All metric sources failed')`.
     - Trả về `SystemErrorPayload`: `{ message: 'Unable to read system metrics', timestamp }`.
     - `startSampler` kiểm tra `!isMetricsPayload(result)` → broadcast `io.emit('system:error', result)`.
   - **Nhánh thành công hoặc lỗi từng phần** (ít nhất 1 nguồn `fulfilled`):
     - **CPU**: Nếu `fulfilled && data != null` → `usagePercent = Math.round(data.currentLoad * 10) / 10`, `coreCount = (data.cpus || []).length || 1`, `perCoreUsagePercent = map(round 1 decimal)`. Nếu `null` → `logger.warn`, giữ mặc định `0`.
     - **RAM**: Nếu `fulfilled && data != null` → `totalBytes = data.total || 0`, `usedBytes = totalBytes - (data.available || 0)` (dùng `available` thay `free` để trừ page cache thu hồi được), `usagePercent = Math.round((usedBytes / totalBytes) * 1000) / 10`. Nếu `null` → `logger.warn`, giữ mặc định `0`.
     - **Disk**: Nếu `fulfilled && Array.isArray(data) && data.length > 0` → tìm `mount === '/'`; nếu không có, fallback bằng `data.reduce((largest, fs) => (fs.size > largest.size ? fs : largest))`; `usagePercent = target.use !== undefined ? Math.round(target.use * 10) / 10 : 0` (lấy `target.use` trực tiếp thay vì tự chia `used/size`).
     - Trả về `MetricsPayload` (`{ timestamp, cpu, ram, disk }`).
     - `startSampler` kiểm tra `isMetricsPayload(result)` (`'cpu' in payload`) → cập nhật `lastKnownPayload = result` và broadcast `io.emit('system:metrics', result)` tới mọi client trên namespace `/`.

### 4.3. Kết nối Socket mới & REST Endpoints

- **Khi client mới kết nối (`io.on('connection', socket)`)**:
  - `registerSocket.ts` log `socket.id`.
  - Nếu `lastKnownPayload` đã tồn tại → gọi ngay `socket.emit('system:metrics', lastKnownPayload)` (chỉ gửi riêng cho socket vừa vào để UI không bị trống chờ tới tick kế tiếp).
  - Đăng ký `socket.on('disconnect', reason => logger.info(...))`; **không** tạo timer hay state riêng cho từng socket.
- **REST API độc lập (`backend/src/routes/system.routes.ts`)**:
  - `GET /api/health` → trả HTTP 200 `{ status: 'ok', uptimeSeconds: process.uptime() }`.
  - `GET /api/system/snapshot` → `await readMetrics()` trong `try/catch`; nếu throw bất ngờ trả HTTP 500 `{ message: 'Failed to read system metrics', timestamp }` (chuỗi sanitized, không lộ stack trace).

### 4.4. Luồng Frontend: Hook, State Machine, Ring Buffer & UI (`useSystemSocket.ts` → `HostCard.tsx`)

1. `main.tsx` bọc `<StrictMode><MetricsProvider><App /></MetricsProvider></StrictMode>`.
2. `MetricsProvider.tsx` gọi `useSystemSocket()` **duy nhất 1 lần** và đưa `{ status, latest, history, lastError }` vào `MetricsContext` (component con đọc qua `useMetrics()`).
3. `useSystemSocket.ts` quản lý kết nối Socket.IO:
   - Lưu `socket` trong `useRef<Socket | null>(null)` (không dùng `useState`).
   - Khởi tạo `io(SOCKET_URL, { autoConnect: true, reconnection: true, reconnectionAttempts: Infinity, reconnectionDelay: 1000, reconnectionDelayMax: 5000, timeout: 10000 })`.
   - **State machine 5 trạng thái (`ConnectionStatus`)**:
     - Khởi đầu: `'connecting'`
     - `socket.on('connect')` → `'connected'`
     - `socket.on('disconnect', reason)` → `'disconnected'`; **đặc biệt**: nếu `reason === 'io server disconnect'`, bắt buộc gọi thủ công `socket.connect()` vì Socket.IO không tự reconnect khi server chủ động ngắt.
     - `socket.on('connect_error', err)` → `'error'` + `setLastError(err.message)`
     - `socket.io.on('reconnect_attempt')` → `'reconnecting'` *(gắn trên Manager `socket.io`, không phải trên `socket`)*
   - **Xử lý dữ liệu**:
     - `system:metrics`: cập nhật `latest = payload`, `lastError = null`, và append vào `history.cpu / ram / disk` qua hàm `appendPoint()`. Nếu độ dài `> MAX_HISTORY_POINTS (30)`, gọi `next.shift()` (ring buffer tối đa 30 mẫu = 60 giây ở chu kỳ 2s).
     - `system:error`: cập nhật `lastError = payload.message`, **giữ nguyên `latest` và `history`** (không xóa trắng dashboard).
   - **Cleanup an toàn cho React 18 StrictMode**: Tất cả 6 listener đều khai báo bằng biến hàm có tên (`onConnect`, `onDisconnect`, `onConnectError`, `onReconnectAttempt`, `onMetrics`, `onSystemError`), hủy đủ bằng `.off(...)` tương ứng rồi gọi `socket.disconnect()` và đặt `socketRef.current = null`.
4. **Render UI (`App.tsx`, `ConnectionBanner.tsx`, `HostCard.tsx`)**:
   - `App.tsx`: Ant Design Dark Theme (`#000000` / `#141414`), `Header` hiển thị tiêu đề `Fleet Health`, badge `1 Online` / `0 Online`, và `<ConnectionBanner />`; `Content` render `<HostCard />`; `Footer` có đồng hồ cập nhật mỗi giây.
   - `ConnectionBanner.tsx`: `reconnecting` → `Alert type="warning"`; `disconnected` → `Alert type="error"` ("Showing last known data."); `error` → `Alert type="error"`; `connected && lastError` → `Alert type="warning"`; `connected` bình thường → `null`.
   - `HostCard.tsx`: Hiển thị trạng thái host và 3 `MetricBlock` (`CPU Usage`, `Memory Usage`, `Disk Usage`) trong lưới `Row`/`Col` (`xs={24}`, `md={8}`). Khi `latest === null` hiển thị `"Waiting for data..."`. Khi có dữ liệu, giữ nguyên giá trị cũ kể cả lúc mất kết nối (frozen-not-blanked). Màu theo ngưỡng: `<70%` xanh (`#52c41a`), `70–90%` cam (`#faad14`), `>90%` đỏ (`#ff4d4f`). Biểu đồ Recharts `AreaChart` khóa `YAxis domain={[0, 100]}` và tắt animation (`isAnimationActive={false}`).

### 4.5. Graceful Shutdown (`backend/src/index.ts`)

Khi nhận `SIGTERM` hoặc `SIGINT`:
1. Gọi `stopSampler(samplerHandle)` (`clearInterval`) để dừng vòng lấy mẫu.
2. Gọi `io.close()` (ngắt toàn bộ WebSocket đang mở và đóng `httpServer`, tránh treo tiến trình mà `httpServer.close()` đơn lẻ có thể gặp).
3. Log hoàn tất và thoát `process.exit(0)`.

---

## 5. Hợp đồng dữ liệu & Endpoints (Data & API Contracts)

```ts
// Khai báo giống hệt nhau tại:
// - backend/src/types/metrics.ts
// - frontend/src/types/metrics.ts

export interface CpuMetrics {
  usagePercent: number;          // 0–100, làm tròn 1 chữ số thập phân
  coreCount: number;
  perCoreUsagePercent: number[]; // % từng core, làm tròn 1 chữ số thập phân
}

export interface RamMetrics {
  usagePercent: number;          // 0–100, làm tròn 1 chữ số thập phân
  usedBytes: number;             // total - available
  totalBytes: number;
}

export interface DiskMetrics {
  usagePercent: number;          // 0–100, lấy từ fs.use làm tròn 1 chữ số thập phân
  usedBytes: number;
  totalBytes: number;
  mount: string;                 // "/" trên Linux/macOS hoặc drive lớn nhất fallback
}

export interface MetricsPayload {
  timestamp: string;             // ISO 8601
  cpu: CpuMetrics;
  ram: RamMetrics;
  disk: DiskMetrics;
}

export interface SystemErrorPayload {
  message: string;               // chuỗi đã sanitize, không lộ Error.stack
  timestamp: string;
}
```

| Kênh | Tên / Đường dẫn | Hướng | Payload / Kết quả |
|---|---|---|---|
| Socket.IO (`/`) | `system:metrics` | Server → Client | `MetricsPayload` (broadcast mỗi tick + gửi riêng khi mới connect nếu có `lastKnownPayload`) |
| Socket.IO (`/`) | `system:error` | Server → Client | `SystemErrorPayload` (chỉ emit khi cả 3 nguồn `si.*` cùng reject) |
| REST | `GET /api/health` | Client → Server | `{ status: 'ok', uptimeSeconds: number }` |
| REST | `GET /api/system/snapshot` | Client → Server | `MetricsPayload` hoặc `SystemErrorPayload` (HTTP 500 nếu lỗi ngoài ý muốn) |

---

## 6. Đối chiếu Spec (`GUIDE.md`) vs. Mã nguồn thực tế & Kết quả Test/Issues

Một agent đọc dự án cần lưu ý các điểm thực tế khác với tài liệu thiết kế ban đầu:

1. **Cấu trúc UI component (`HostCard.tsx`)**: `GUIDE.md §6/§8/§20` và `agents/reports/frontend.md` mô tả `MetricCard.tsx`, `CpuPanel.tsx`, `RamPanel.tsx`, `DiskPanel.tsx` với Recharts `LineChart` và Ant Design `Skeleton`. Mã nguồn hiện tại trên disk sử dụng `frontend/src/components/HostCard.tsx` (chứa component nội bộ `MetricBlock` dùng `Progress type="circle"` + Recharts `AreaChart`, dòng chờ `"Waiting for data..."`, và tiêu đề host đang hardcode `"asr"` / `"192.168.0.102"`).
2. **Fallback khi lỗi 1 nguồn (`systemMonitor.ts`)**: `GUIDE.md §16` nêu khi 1 nguồn lỗi thì dùng lại giá trị *last known good* cho riêng phần đó. Trong code thực tế `backend/src/services/systemMonitor.ts`, `lastKnownGood` **không** được cache theo từng phần (`cpu`/`ram`/`disk` khởi tạo bằng `0` cho mỗi lần gọi `readMetrics()`, nên phần bị lỗi trả về `0` trong khi 2 phần còn lại vẫn trả số liệu thật). Cache `lastKnownPayload` chỉ tồn tại ở mức toàn payload trong `registerSocket.ts` để phục vụ client mới kết nối.
3. **Thứ tự `startSampler` (`backend/src/index.ts`)**: `GUIDE.md §7` viết gọi `startSampler` trước `listen()`, còn `index.ts:61-67` gọi `startSampler` bên trong callback của `httpServer.listen()`. Đã được Reviewer phân loại là `ACCEPTABLE FOR V1` trong `agents/ISSUES.md` (không có ảnh hưởng chức năng).
4. **Các lỗi đã sửa xong ở Phase 8** (xác nhận trực tiếp trong code hiện tại):
   - Guard `data != null` cho CPU và RAM trong `systemMonitor.ts` để tránh reject toàn bộ `readMetrics()` khi nguồn trả về `null`.
   - Fallback chọn ổ đĩa dung lượng lớn nhất (`data.reduce(...)`) khi không có `mount === '/'` trong `systemMonitor.ts`.
   - Làm tròn `disk.usagePercent` tới 1 chữ số thập phân (`Math.round(target.use * 10) / 10`).
   - `GET /api/health` trả `{ status: 'ok', uptimeSeconds: process.uptime() }` đúng theo `GUIDE.md §21`.
5. **Tài liệu tham chiếu vắng mặt trên disk**: `agents/architect.md` và `IMPLEMENTATION_PLAN.md` có nhắc tới `agents/CHECKLIST.md` và `agents/reports/architect.md` / `agents/reports/reviewer.md`, nhưng hiện tại trên repo chỉ có `IMPLEMENTATION_PLAN.md`, `agents/ISSUES.md`, và 5 file báo cáo (`backend.md`, `realtime.md`, `frontend.md`, `tester-test-plan.md`, `tester.md`).
6. **Danh sách test hiện có trên repo**:
   - **Backend (3 files, 16 test cases)**: `systemMonitor.test.ts` (11 tests: thành công, partial failure, total failure, malformed `{}`/`null`, disk `[]`, fallback disk lớn nhất, làm tròn disk %), `registerSocket.test.ts` (4 tests: broadcast đúng hạn, immediate catch-up, 5 vòng connect/disconnect không leak, `system:error`), `system.routes.test.ts` (1 test `/api/health`).
   - **Frontend (5 files, 11 test cases)**: `useSystemSocket.strictmode.test.tsx` (1 test), `useSystemSocket.historycap.test.tsx` (1 test với 45+ tick), `useSystemSocket.reconnect.test.tsx` (2 tests: backend unavailable at startup & mid-session disconnect/reconnect), `HostCard.test.tsx` (2 tests), `ConnectionBanner.test.tsx` (5 tests).

---

## 7. Blueprint cho Agent dựng Workflow Diagram bằng Archify

Khi agent đọc file này để tạo Archify workflow diagram (`schema_version: 2`, `diagram_type: "workflow"`), hãy giữ `meta.repository` cố định tại commit `bcffffa49b9a951dcb74dc10a02bad2d991b14bb` (`https://github.com/ThanhPhongvipvip/Fleet-Health.git`), không bịa các file chưa kiểm chứng, và chọn đúng loại workflow cần vẽ (hoặc nối 2 diagram cùng thư mục qua `href` / `parentHref`):

### 7.1. Blueprint A — Multi-Agent Development Workflow (`dev-workflow`)
- **Lanes (`lanes[]`)**:
  1. `spec` — Specification & Architecture (`README.md`, `GUIDE.md`, `IMPLEMENTATION_PLAN.md`)
  2. `impl` — Core Implementation (`backend`, `realtime`, `frontend` agents)
  3. `qa` — Verification & Review (`tester`, `reviewer` agents)
  4. `issues` (`variant: "exception"`) — Issue Triage & Targeted Fixes (`agents/ISSUES.md`)
- **Phases (`phases[]`, `col` `0..5`)**:
  - `col 0..1`: Spec & Architecture Gate (`GUIDE.md` → `IMPLEMENTATION_PLAN.md`)
  - `col 2..3`: Implementation & Contract Audit (Backend `readMetrics()` → Realtime Socket & `diff types` → Frontend UI)
  - `col 4..5`: Verification, Review & Release (Vitest Edge-Case Suite → Read-Only Review → Targeted Fixes Phase 8 → Final Stop)
- **Các điểm nhánh quan trọng cần giữ**:
  - Gate Phase 1–2 chặn Phase 3 nếu có blocking conflict.
  - Contract Parity Check ở Phase 4 (`backend/src/types/metrics.ts` == `frontend/src/types/metrics.ts` + event strings).
  - Vòng phản hồi ngoại lệ từ `tester` / `reviewer` qua `agents/ISSUES.md` (`BLOCKER` / `SHOULD FIX`) → Targeted Fixes Phase 8 → Re-verify trước khi chốt release.

### 7.2. Blueprint B — Runtime Telemetry & Monitoring Workflow (`runtime-workflow`)
- **Lanes (`lanes[]`)**:
  1. `host` — Host OS & Config (`systeminformation`, `env.ts`)
  2. `backend` — Node.js Backend (`index.ts`, `systemMonitor.ts`, `registerSocket.ts`, `system.routes.ts`)
  3. `client` — React Socket Client (`useSystemSocket.ts`, `MetricsProvider.tsx`, `HostCard.tsx`, `ConnectionBanner.tsx`)
  4. `recovery` (`variant: "exception"`) — Failure, Reconnect & Shutdown (`system:error`, `io server disconnect`, `SIGTERM`/`SIGINT`)
- **Phases (`phases[]`, `col` `0..5`)**:
  - `col 0..1`: Boot & Single-Loop Sampling (`env.ts` clamp `>=1000ms` → `setInterval` → `Promise.allSettled`)
  - `col 2..3`: Transport & Catch-Up (`system:metrics` broadcast, immediate `socket.emit` on connect, REST `/api/health` & `/api/system/snapshot`)
  - `col 4..5`: Client State & Rendering (5-state machine, ring buffer `MAX_HISTORY_POINTS=30`, `HostCard` / `ConnectionBanner` frozen display)
- **Các điểm nhánh quan trọng cần giữ**:
  - Lỗi 1–2 nguồn (hoặc `null`) → fallback zeroed section + `logger.warn` → vẫn emit `system:metrics`; lỗi cả 3 nguồn → emit `system:error` → hiện `ConnectionBanner` warning mà không xóa trắng `latest`/`history`.
  - `disconnect` với `reason === 'io server disconnect'` → gọi thủ công `socket.connect()`; các lý do mạng khác dùng auto-reconnect (`reconnectionAttempts: Infinity`, `socket.io.on('reconnect_attempt')`).
  - `SIGTERM`/`SIGINT` → `stopSampler()` → `io.close()` → `process.exit(0)`.

### 7.3. Quy tắc kiểm chứng Archify
- Dùng `schema_version: 2`, bỏ `meta.viewBox`, đặt `meta.quality_profile: "showcase"`.
- Mọi node chính có `sources` trỏ đúng path trong repo (`GUIDE.md`, `README.md`, `IMPLEMENTATION_PLAN.md`, `backend/src/...`, `frontend/src/...`, `agents/...`), tối đa 3 range/node, không trỏ tới file chưa commit.
- Chạy `node <archify-dir>/bin/archify.mjs finalize workflow <candidate.json> <output.html> --repo-root /home/phongvt/phong/Nghich_Linh_tinh/AI/Fleet-Health --quality showcase --json` để xác thực schema, hình học, provenance và browser check.
