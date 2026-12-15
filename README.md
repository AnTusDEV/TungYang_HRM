# TungYang HRM – Hệ thống Quản lý Hồ sơ Nhân sự

Hệ thống quản lý hồ sơ công nhân viên nội bộ dành cho **Phòng Hành chính Nhân sự (HCNS)** tại Công ty TungYang, được thiết kế theo phong cách **Modern Enterprise Dashboard** tối giản, trực quan và tối ưu cho doanh nghiệp sản xuất quy mô lớn.

---

## 1. Nguyên tắc kiến trúc dữ liệu

- **Không sử dụng ảnh chân dung nhân viên**: thay thế hoàn toàn bằng biểu tượng và avatar chữ cái viết tắt trên nền trung tính.
- **Không tải ảnh, không upload tài liệu, không đính kèm file**: không xây dựng kho lưu trữ tài liệu, không lưu dữ liệu nhị phân (ảnh, PDF, Word) trong Database và không tạo thư mục lưu file trên máy chủ.
- **Quản lý hồ sơ giấy bằng trạng thái dữ liệu**: theo dõi 8 đầu mục hồ sơ bản cứng (`Chưa nhận`, `Đã nhận`, `Cần bổ sung`, `Không áp dụng`, ngày nhận, người xác nhận, ghi chú) trực tiếp trong bảng cơ sở dữ liệu.
- **Nhập Excel an toàn trong bộ nhớ**: đọc file `.xlsx` trực tiếp trên RAM để kiểm tra hợp lệ và lưu bản ghi nhân viên vào CSDL, không lưu file tải lên trên ổ đĩa máy chủ.

---

## 2. Các chức năng chính

### 2.1. Tổng quan (Dashboard)
- Thống kê trực tiếp từ cơ sở dữ liệu: Tổng nhân sự, Đang làm việc, Thử việc, Nghỉ việc, Nhân viên mới trong tháng, Hợp đồng sắp hết hạn, Hồ sơ chưa hoàn thiện, Nhân sự sắp đến hạn đánh giá thử việc.
- Biểu đồ phân bổ theo Phòng ban, Giới tính, Trạng thái làm việc và Biến động nhân sự 6 tháng gần nhất.
- Danh sách cảnh báo hợp đồng sắp hết hạn (≤ 30 ngày) và nhân sự sắp hết hạn thử việc.

### 2.2. Quản lý hồ sơ nhân viên
- Tìm kiếm theo **Mã nhân viên, Họ và tên, Số điện thoại**.
- Lọc đa điều kiện theo **Phòng ban, Bộ phận, Trạng thái làm việc, Khoảng ngày vào làm**, sắp xếp cột và phân trang.
- **Thêm mới / Cập nhật / Lưu trữ mềm (Soft Delete)** hồ sơ nhân viên.
- **Thao tác hàng loạt**: đổi trạng thái làm việc hoặc điều chuyển phòng ban/bộ phận cho nhiều nhân viên cùng lúc.
- **Nhập Excel (`.xlsx`)**:
  - Tải file mẫu `TungYang_Mau_Nhap_NhanVien.xlsx` kèm sheet hướng dẫn và danh mục phòng ban/bộ phận/chức vụ đang hoạt động.
  - Kiểm tra hợp lệ từng dòng (trùng mã NV, định dạng ngày, khớp danh mục phòng ban – bộ phận – chức vụ) và xem trước kết quả trước khi ghi vào CSDL.
- **Xuất Excel (`.xlsx`)**: xuất danh sách nhân viên theo bộ lọc hiện tại (tự động ẩn bớt số CCCD theo chính sách bảo mật).

### 2.3. Chi tiết hồ sơ nhân viên (6 Tab)
1. **Thông tin cá nhân**: mã NV, họ tên, giới tính, ngày sinh, nơi sinh, quốc tịch, số CCCD (ẩn/hiện theo quyền), ngày/nơi cấp, địa chỉ thường trú/hiện nay, SĐT, email, tình trạng hôn nhân.
2. **Công việc & Quá trình công tác**: phòng ban, bộ phận, chức vụ, vị trí công việc, ngày vào làm, loại nhân viên, trạng thái làm việc, ngày kết thúc thử việc, thông tin nghỉ việc, **lịch sử điều chuyển/thay đổi công tác**, **lịch sử lương** (theo quyền nhạy cảm) và **ghi chú hồ sơ**.
3. **Hợp đồng lao động**: số hợp đồng, loại hợp đồng, ngày ký, ngày hiệu lực, ngày hết hạn, trạng thái và cảnh báo sắp hết hạn.
4. **Bảo hiểm xã hội**: mã số BHXH, ngày bắt đầu tham gia, trạng thái sổ BHXH, ghi chú.
5. **Người thân & Giảm trừ gia cảnh**: thông tin người thân, người phụ thuộc giảm trừ thuế TNCN (theo quyền dữ liệu nhạy cảm).
6. **Hồ sơ giấy**: checklist 8 loại giấy tờ bản cứng bắt buộc của mỗi nhân viên.

### 2.4. Danh mục tổ chức, Báo cáo & Quản trị RBAC
- **Danh mục**: Quản lý Phòng ban, Bộ phận/Tổ sản xuất (được khởi tạo sẵn 7 phòng ban, 20 bộ phận sản xuất/văn phòng, 9 chức vụ; chưa có dữ liệu nhân viên mẫu).
- **Báo cáo & Xuất Excel**: danh sách toàn bộ nhân viên, đang làm việc, thử việc, nghỉ việc, hợp đồng sắp hết hạn, thiếu hồ sơ giấy, biến động nhân sự theo tháng.
- **Phân quyền 4 vai trò**:
  - `admin`: Toàn quyền hệ thống, quản lý tài khoản & phân quyền, xem nhật ký thao tác (Audit Log), lưu trữ mềm hồ sơ.
  - `hcns`: Toàn quyền nghiệp vụ hồ sơ nhân sự, danh mục, nhập/xuất Excel và xem dữ liệu nhạy cảm.
  - `department_manager`: Xem danh sách và báo cáo nhân sự thuộc phòng ban được phân công.
  - `viewer`: Chỉ xem thông tin cơ bản (dữ liệu nhạy cảm như CCCD đầy đủ, lương, người phụ thuộc bị ẩn).

---

## 3. Công nghệ sử dụng

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Lucide Icons
- **Backend**: Node.js (>= 22), Express, TypeScript (`tsx` / `esbuild`)
- **Cơ sở dữ liệu**:
  - **Chính thức**: Microsoft SQL Server (`mssql` / Tedious)
  - **Dự phòng xem trước**: SQLite nội bộ (`node:sqlite`, tự động kích hoạt khi để trống `DB_SERVER`)
- **Excel**: `exceljs`

---

## 4. Hướng dẫn cài đặt và cấu hình

### Bước 1: Cài đặt thư viện
Yêu cầu máy đã cài **Node.js 22 trở lên**.

```bash
npm install
```

### Bước 2: Khởi tạo cơ sở dữ liệu Microsoft SQL Server
1. Mở **SQL Server Management Studio (SSMS)** và đăng nhập vào máy chủ SQL Server (ví dụ `SERVER_LAN`).
2. Tạo sẵn một Database (ví dụ `TungYang_HRM`) hoặc nhờ quản trị viên DB cấp quyền trên Database mục tiêu.
3. Chọn đúng Database mục tiêu trên thanh công cụ SSMS, mở file `sql/tungyang_hrm_sqlserver.sql` và nhấn **Execute**.
   - Script sẽ tạo 13 bảng dữ liệu (`departments`, `work_units`, `positions`, `users`, `employees`, `employee_contracts`, `employee_insurances`, `employee_dependents`, `employee_documents_checklist`, `employee_histories`, `employee_salary_histories`, `employee_notes`, `employee_audit_logs`) và nạp danh mục 7 phòng ban, 20 bộ phận, 9 chức vụ (không tạo nhân viên mẫu).

### Bước 3: Cấu hình file `.env`
Tạo file **`.env`** tại thư mục gốc dự án (tham khảo từ `.env.example`):

```env
PORT=3000
SESSION_SECRET="chuoi-bi-mat-toi-thieu-16-ky-tu"
ADMIN_PASSCODE=

# Cấu hình kết nối Microsoft SQL Server
# Để trống DB_SERVER nếu muốn chạy tạm bằng SQLite nội bộ (data/tungyang_hrm.db)
DB_SERVER=SERVER_LAN
DB_PORT=1433
DB_NAME=TungYang_HRM
DB_USER=antu
DB_PASSWORD="mat_khau_cua_ban"
DB_ENCRYPT=true
DB_TRUST_SERVER_CERTIFICATE=true
# Bật true nếu kết nối tới SQL Server cũ dùng TLS 1.0 / 1.1 trên mạng LAN
DB_ALLOW_LEGACY_TLS=false
```

> **Lưu ý**: File cấu hình chạy thực tế phải tên là **`.env`** (không phải `.env.example`). Nếu máy chủ SQL Server trong mạng LAN dùng giao thức TLS cũ và báo lỗi `unsupported protocol`, hệ thống tự hỗ trợ fallback khi `DB_TRUST_SERVER_CERTIFICATE=true` hoặc đặt `DB_ALLOW_LEGACY_TLS=true`.

### Bước 4: Chạy ứng dụng

**Môi trường phát triển (Development):**
```bash
npm run dev
```

**Môi trường triển khai (Production):**
```bash
npm run build
npm start
```

Mở trình duyệt tại `http://localhost:3000`. Khi database chưa có tài khoản nào, màn hình sẽ cho phép tạo **tài khoản Admin đầu tiên** trực tiếp trên giao diện.

---

## 5. Cấu trúc thư mục chính

```text
├── server.ts                        # Express API server & phục vụ Vite/SPA
├── sql/
│   └── tungyang_hrm_sqlserver.sql   # Script T-SQL tạo bảng và danh mục chuẩn cho SQL Server
├── src/
│   ├── App.tsx                      # Khung giao diện chính & điều hướng module
│   ├── lib/api.ts                   # Gọi API, tải/nhập file Excel kèm Bearer token
│   ├── types/hrm.ts                 # Định nghĩa kiểu TypeScript dùng chung
│   ├── components/                  # Các module giao diện (Dashboard, Nhân viên, Danh mục, Báo cáo, Quản trị)
│   └── server/
│       ├── db.ts                    # Kết nối SQL Server (mssql) & SQLite dự phòng
│       ├── repository.ts            # Truy vấn & xử lý nghiệp vụ nhân sự
│       ├── excelImport.ts           # Tạo file mẫu và đọc dữ liệu Excel trên RAM
│       └── security.ts              # Mã hóa mật khẩu (scrypt), token phiên & phân quyền RBAC
├── .env.example                     # Mẫu biến môi trường
└── package.json                     # Danh sách phụ thuộc và lệnh build/start
```
