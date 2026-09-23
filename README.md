# Fleet Health - System Monitoring Dashboard

Fleet Health is a real-time infrastructure monitoring application designed to track the performance of a server fleet. It provides live insights into system metrics including CPU, RAM, and Disk usage with historical data tracking and an elegant dark-themed UI.

## ✨ Features

- **Real-time Monitoring**: Streams live system metrics via Socket.IO.
- **CPU Metrics**: Tracks CPU usage percentage and core counts.
- **Memory Metrics**: Tracks RAM usage, total, and used capacity.
- **Disk Metrics**: Tracks Disk usage, total, and used capacity.
- **Historical Data**: Displays realtime trend charts maintaining the last 30 data points.
- **Resilient Connection**: Handles disconnects and reconnects smoothly with visible status indicators.
- **Modern UI**: Polished, dark-themed dashboard using Ant Design and Recharts.

## 🛠 Tech Stack

### Backend
- **Node.js & Express**: API and server framework.
- **Socket.IO**: Real-time bidirectional event-based communication.
- **systeminformation**: Cross-platform system data retrieval.
- **TypeScript**: Static typing for safer code.

### Frontend
- **React 18**: UI Library.
- **Vite**: Next-generation frontend tooling.
- **Ant Design (antd)**: Enterprise-class UI components (Dark Theme).
- **Recharts**: Composable charting library built on React components.
- **TypeScript**: Static typing for components and hooks.
- **Socket.IO-Client**: Connecting to the realtime backend.

## 📁 Project Structure

```
.
├── backend/                  # Node.js + Express backend
│   ├── src/                  # Source code for backend
│   │   ├── config/           # Environment and configuration
│   │   ├── routes/           # REST API routes
│   │   ├── services/         # System metric services
│   │   ├── socket/           # Socket.IO handlers
│   │   ├── types/            # TypeScript interfaces
│   │   └── index.ts          # Entry point
│   └── package.json
│
├── frontend/                 # React + Vite frontend
│   ├── src/                  # Source code for frontend
│   │   ├── components/       # UI Components (HostCard, Banner, etc.)
│   │   ├── context/          # React Context (MetricsProvider)
│   │   ├── hooks/            # Custom Hooks (useSystemSocket)
│   │   ├── lib/              # Utilities (formatting, constants)
│   │   ├── types/            # TypeScript interfaces
│   │   └── App.tsx           # Main application layout
│   └── package.json
│
└── docs/                     # Project documentation
```

## 🚀 Getting Started

### Prerequisites

- Node.js (v18 or higher recommended)
- npm or yarn

### 1. Backend Setup

Open a terminal and navigate to the backend directory:

```bash
cd backend
npm install
npm run dev
```
*The backend server will start on `http://localhost:4000`.*

### 2. Frontend Setup

Open another terminal and navigate to the frontend directory:

```bash
cd frontend
npm install
npm run dev
```
*The frontend application will start on `http://localhost:5173`. Open this URL in your browser.*

---

# Subagent Development Workflow

Tài liệu này ghi lại quy trình sử dụng AI (như Claude Code) và các subagent để phát triển sản phẩm phần mềm từ ý tưởng ban đầu đến phiên bản hoàn chỉnh của project Fleet Health này.

### Mục tiêu:
- Chia một project lớn thành các phase rõ ràng.
- Giao đúng nhiệm vụ cho từng subagent.
- Kiểm soát phạm vi của từng agent.
- Tránh các agent sửa chồng chéo code.
- Kiểm tra kết quả sau mỗi phase.
- Giảm token usage nhưng vẫn đảm bảo chất lượng.
- Không để agent tự ý mở rộng scope.
- Có thể dùng lại workflow này cho project khác.

### 1. Tổng quan quy trình

Quy trình chuẩn:
Idea → Project Requirements → Specification → Architecture → Agent Design → Implementation Plan → Phase 1–2: Validate → Phase 3: Backend → Phase 4: Realtime / Integration → Phase 5: Frontend → Phase 6: Testing → Phase 7: Final Review → Phase 8: Targeted Fixes → Final Verification → COMPLETE

**Nguyên tắc:**
Không bắt đầu code ngay khi mới có ý tưởng.
Trước tiên phải xác định: Sản phẩm cần làm gì? Requirements là gì? Architecture như thế nào? Những agent nào cần thiết? Mỗi agent sở hữu file nào? Các agent phụ thuộc nhau như thế nào? Cách test và acceptance criteria là gì?

### 2. Chuẩn bị project
Tạo cấu trúc cơ bản bao gồm `GUIDE.md` (source of truth của project chứa mục tiêu, kiến trúc, API contract, Testing constraints) và các agent specific documents.

### 3. Phase 1 — Tạo và kiểm tra Specification
Ở phase đầu tiên, chưa nên yêu cầu agent code.
Prompt mẫu để thiết kế `GUIDE.md` bao gồm:
- Product goal & requirements
- Architecture & Tech stack
- API & Realtime contracts
- Error handling & Security
*Important: Do not implement application code yet.*

### 4. Phase 2 — Review Specification và thiết kế Agents
Tạo các agent (VD: backend-agent, frontend-agent) với các ranh giới file rõ ràng (Allowed files / Forbidden files). Điều này giúp tránh việc agent sửa lấn sang phần việc của agent khác hoặc refactor bừa bãi.

### 5. File ownership
Mỗi file hoặc nhóm file quan trọng nên có owner. Một file quan trọng chỉ nên có một owner chính. Agent khác chỉ đọc hoặc đề xuất thay đổi.

### 6. Dependency Graph
Xác định agent nào phải chạy trước (Ví dụ: Backend API phải có trước Frontend).

### 7. Tạo IMPLEMENTATION_PLAN.md
Lập kế hoạch chia phase cụ thể, mỗi phase cần: Goal, Inputs, Agents, Tasks, Dependencies, Acceptance Criteria, Expected Output.

### 8. Quy tắc quan trọng khi giao task cho Subagent
Prompt phải có Context, Scope, Allowed/Forbidden files, Tasks cụ thể, Acceptance criteria, Verification steps, và điểm dừng (Stop condition). Không bao giờ prompt "Build the backend" chung chung.

### 9 & 10. Chạy và Verify Subagent
- Không giao quá nhiều scope cho một agent.
- Sau mỗi phase phải có checkpoint Verify (Chạy unit test, type-check, build). Nếu PASS mới qua phase tiếp theo.

### 11 & 12. Khi Agent báo DONE & Phân loại Issue
Không mặc định tin agent đã hoàn thành. Kiểm tra git diff, test, build.
Nếu review ra lỗi, phân loại chúng thành BLOCKER (phải sửa), SHOULD FIX, ACCEPTABLE, INFORMATIONAL. Ghi vào `ISSUES.md`.

### 13 & 14. Phase Testing & Review Phase
Test không chỉ chạy code mà kiểm tra Edge cases, Reconnect, Cleanup memory, Contract compliance.
Review project dựa vào GUIDE.md mà không sửa code. Liệt kê lỗi cụ thể.

### 15. Targeted Fix Phase
Sau khi review, chỉ giao cho agent sửa đúng danh sách những Issue BLOCKER/SHOULD FIX đã phân loại. Không để agent refactor thêm chức năng mới.

### 16. Final Verification
Sau khi fix, kiểm tra lại toàn bộ và dừng (STOP), không tiếp tục phát triển thêm tính năng để chốt release.

### 17. Lựa chọn Model (Haiku / Sonnet / Opus)
- Haiku: Documentation, format, small analysis.
- Sonnet: Implementation, architecture, code review.
- Opus: Hệ thống phức tạp, conflict lớn, debug lỗi khó.

### 18 & 19. Giảm Token Usage & Giới hạn Scope
Chỉ cung cấp cho agent những file cần thiết liên quan trực tiếp đến scope của nó, không cho đọc toàn bộ repository. 
Luôn thêm câu lệnh: Do not add new features, do not modify another agent's files.

### 20-27. Golden Rules
- Specification trước, Code sau.
- One agent → one responsibility.
- One important file → one owner.
- Không tin "DONE" nếu chưa có bằng chứng (evidence/test pass).
- Resume thay vì restart agent.
