import type { ReportColumnDef, ReportGroupKey } from '../types/hrm.ts';

export type ReportFilterKey =
  | 'dateRange'
  | 'department'
  | 'workUnit'
  | 'position'
  | 'workStatus'
  | 'gender'
  | 'age'
  | 'hireDate'
  | 'contractType'
  | 'docStatus'
  | 'hasDependents'
  | 'taxDependentStatus';

export interface ReportTypeDefinition {
  key: string;
  group: ReportGroupKey;
  label: string;
  fileSlug: string;
  description: string;
  hasSummarySheet: boolean;
  dateRangeLabel?: string;
  relevantFilters: ReportFilterKey[];
}

export interface ReportGroupDefinition {
  key: ReportGroupKey;
  label: string;
  shortLabel: string;
}

export const REPORT_GROUPS: ReportGroupDefinition[] = [
  { key: 'hr', label: 'A. Báo cáo nhân sự', shortLabel: 'Nhân sự' },
  { key: 'contract', label: 'B. Báo cáo hợp đồng', shortLabel: 'Hợp đồng' },
  { key: 'dependent', label: 'C. Báo cáo người phụ thuộc', shortLabel: 'Người phụ thuộc' },
  { key: 'document', label: 'D. Báo cáo hồ sơ giấy', shortLabel: 'Hồ sơ giấy' },
  { key: 'insurance', label: 'E. Báo cáo bảo hiểm', shortLabel: 'Bảo hiểm' },
  { key: 'movement', label: 'F. Báo cáo biến động nhân sự', shortLabel: 'Biến động' },
];

const HR_FILTERS: ReportFilterKey[] = [
  'dateRange',
  'department',
  'workUnit',
  'position',
  'workStatus',
  'gender',
  'age',
  'hireDate',
  'contractType',
  'hasDependents',
  'taxDependentStatus',
];

const CONTRACT_FILTERS: ReportFilterKey[] = [
  'dateRange',
  'department',
  'workUnit',
  'position',
  'workStatus',
  'gender',
  'hireDate',
  'contractType',
];

const DEPENDENT_FILTERS: ReportFilterKey[] = [
  'dateRange',
  'department',
  'workUnit',
  'position',
  'workStatus',
  'gender',
  'hasDependents',
  'taxDependentStatus',
];

const DOC_FILTERS: ReportFilterKey[] = [
  'department',
  'workUnit',
  'position',
  'workStatus',
  'hireDate',
  'docStatus',
];

const INS_FILTERS: ReportFilterKey[] = [
  'dateRange',
  'department',
  'workUnit',
  'position',
  'workStatus',
  'gender',
  'hireDate',
];

const MOV_FILTERS: ReportFilterKey[] = [
  'dateRange',
  'department',
  'workUnit',
  'position',
  'gender',
  'workStatus',
];

export const REPORT_DEFINITIONS: ReportTypeDefinition[] = [
  // A. Báo cáo nhân sự
  {
    key: 'hr_all',
    group: 'hr',
    label: 'Toàn bộ nhân viên',
    fileSlug: 'ToanBoNhanVien',
    description: 'Danh sách toàn bộ hồ sơ nhân sự theo phạm vi quyền và bộ lọc đã chọn.',
    hasSummarySheet: true,
    dateRangeLabel: 'Ngày vào làm (Từ – Đến)',
    relevantFilters: HR_FILTERS,
  },
  {
    key: 'hr_active',
    group: 'hr',
    label: 'Nhân viên đang làm việc',
    fileSlug: 'NhanVienDangLamViec',
    description: 'Nhân viên có trạng thái Đang làm việc.',
    hasSummarySheet: true,
    dateRangeLabel: 'Ngày vào làm (Từ – Đến)',
    relevantFilters: HR_FILTERS,
  },
  {
    key: 'hr_probation',
    group: 'hr',
    label: 'Nhân viên thử việc',
    fileSlug: 'NhanVienThuViec',
    description: 'Nhân viên đang trong thời gian thử việc và ngày hết hạn thử việc.',
    hasSummarySheet: true,
    dateRangeLabel: 'Ngày vào làm (Từ – Đến)',
    relevantFilters: HR_FILTERS,
  },
  {
    key: 'hr_resigned',
    group: 'hr',
    label: 'Nhân viên nghỉ việc',
    fileSlug: 'NhanVienNghiViec',
    description: 'Nhân viên đã nghỉ việc kèm ngày nghỉ và lý do nghỉ việc.',
    hasSummarySheet: true,
    dateRangeLabel: 'Ngày nghỉ việc (Từ – Đến)',
    relevantFilters: HR_FILTERS,
  },
  {
    key: 'hr_by_department',
    group: 'hr',
    label: 'Nhân viên theo phòng ban',
    fileSlug: 'NhanVienTheoPhongBan',
    description: 'Sheet tổng hợp nhân sự theo từng phòng ban kèm danh sách chi tiết.',
    hasSummarySheet: true,
    dateRangeLabel: 'Ngày vào làm (Từ – Đến)',
    relevantFilters: HR_FILTERS,
  },
  {
    key: 'hr_by_work_unit',
    group: 'hr',
    label: 'Nhân viên theo bộ phận',
    fileSlug: 'NhanVienTheoBoPhan',
    description: 'Sheet tổng hợp nhân sự theo từng bộ phận sản xuất / văn phòng kèm chi tiết.',
    hasSummarySheet: true,
    dateRangeLabel: 'Ngày vào làm (Từ – Đến)',
    relevantFilters: HR_FILTERS,
  },
  {
    key: 'hr_by_gender',
    group: 'hr',
    label: 'Nhân viên theo giới tính',
    fileSlug: 'NhanVienTheoGioiTinh',
    description: 'Thống kê cơ cấu giới tính theo phòng ban và danh sách chi tiết.',
    hasSummarySheet: true,
    dateRangeLabel: 'Ngày vào làm (Từ – Đến)',
    relevantFilters: HR_FILTERS,
  },
  {
    key: 'hr_by_age',
    group: 'hr',
    label: 'Nhân viên theo độ tuổi',
    fileSlug: 'NhanVienTheoDoTuoi',
    description: 'Thống kê nhân sự theo nhóm tuổi (<25, 25-34, 35-44, 45+) và chi tiết tuổi từng người.',
    hasSummarySheet: true,
    dateRangeLabel: 'Ngày vào làm (Từ – Đến)',
    relevantFilters: HR_FILTERS,
  },
  {
    key: 'hr_new_hires',
    group: 'hr',
    label: 'Nhân viên mới theo thời gian',
    fileSlug: 'NhanVienMoiTheoThoiGian',
    description: 'Danh sách nhân viên mới tuyển trong khoảng thời gian thống kê kèm tổng hợp theo tháng.',
    hasSummarySheet: true,
    dateRangeLabel: 'Ngày vào làm (Từ – Đến)',
    relevantFilters: HR_FILTERS,
  },

  // B. Báo cáo hợp đồng
  {
    key: 'contract_all',
    group: 'contract',
    label: 'Danh sách hợp đồng',
    fileSlug: 'DanhSachHopDong',
    description: 'Toàn bộ hợp đồng lao động theo bộ lọc ngày ký / hiệu lực và loại hợp đồng.',
    hasSummarySheet: true,
    dateRangeLabel: 'Ngày hết hạn / Ngày ký (Từ – Đến)',
    relevantFilters: CONTRACT_FILTERS,
  },
  {
    key: 'contract_expiring',
    group: 'contract',
    label: 'Hợp đồng sắp hết hạn',
    fileSlug: 'HopDongSapHetHan',
    description: 'Hợp đồng còn hiệu lực nhưng sắp hết hạn trong vòng 45 ngày tới.',
    hasSummarySheet: true,
    dateRangeLabel: 'Ngày hết hạn (Từ – Đến)',
    relevantFilters: CONTRACT_FILTERS,
  },
  {
    key: 'contract_expired',
    group: 'contract',
    label: 'Hợp đồng đã hết hạn',
    fileSlug: 'HopDongDaHetHan',
    description: 'Hợp đồng đã quá ngày hết hạn hoặc đang ở trạng thái Hết hạn.',
    hasSummarySheet: true,
    dateRangeLabel: 'Ngày hết hạn (Từ – Đến)',
    relevantFilters: CONTRACT_FILTERS,
  },
  {
    key: 'contract_by_type',
    group: 'contract',
    label: 'Hợp đồng theo loại',
    fileSlug: 'HopDongTheoLoai',
    description: 'Tổng hợp số lượng hợp đồng theo từng loại hợp đồng kèm danh sách chi tiết.',
    hasSummarySheet: true,
    dateRangeLabel: 'Ngày ký / Ngày hết hạn (Từ – Đến)',
    relevantFilters: CONTRACT_FILTERS,
  },
  {
    key: 'contract_missing',
    group: 'contract',
    label: 'Nhân viên chưa có hợp đồng',
    fileSlug: 'NhanVienChuaCoHopDong',
    description: 'Nhân viên đang làm việc / thử việc chưa có bản ghi hợp đồng trên hệ thống.',
    hasSummarySheet: true,
    dateRangeLabel: 'Ngày vào làm (Từ – Đến)',
    relevantFilters: CONTRACT_FILTERS,
  },

  // C. Báo cáo người phụ thuộc
  {
    key: 'dependent_all',
    group: 'dependent',
    label: 'Toàn bộ người phụ thuộc',
    fileSlug: 'ToanBoNguoiPhuThuoc',
    description: 'Danh sách đầy đủ người phụ thuộc giảm trừ gia cảnh.',
    hasSummarySheet: true,
    dateRangeLabel: 'Thời gian giảm trừ (Từ – Đến)',
    relevantFilters: DEPENDENT_FILTERS,
  },
  {
    key: 'dependent_by_employee',
    group: 'dependent',
    label: 'Người phụ thuộc theo nhân viên',
    fileSlug: 'NguoiPhuThuocTheoNhanVien',
    description: 'Tổng hợp số lượng người phụ thuộc & người đang giảm trừ theo từng nhân viên kèm chi tiết.',
    hasSummarySheet: true,
    dateRangeLabel: 'Ngày vào làm (Từ – Đến)',
    relevantFilters: DEPENDENT_FILTERS,
  },
  {
    key: 'dependent_active_tax',
    group: 'dependent',
    label: 'Người đang đăng ký giảm trừ',
    fileSlug: 'NguoiDangGiamTru',
    description: 'Người phụ thuộc đã đăng ký tính thuế TNCN và đang còn hiệu lực giảm trừ.',
    hasSummarySheet: true,
    dateRangeLabel: 'Hiệu lực giảm trừ (Từ – Đến)',
    relevantFilters: DEPENDENT_FILTERS,
  },
  {
    key: 'dependent_pending_tax',
    group: 'dependent',
    label: 'Người chờ đăng ký',
    fileSlug: 'NguoiChoDangKyGiamTru',
    description: 'Người phụ thuộc chưa bật đăng ký giảm trừ hoặc có ngày bắt đầu giảm trừ trong tương lai.',
    hasSummarySheet: true,
    dateRangeLabel: 'Ngày dự kiến bắt đầu (Từ – Đến)',
    relevantFilters: DEPENDENT_FILTERS,
  },
  {
    key: 'dependent_ended_tax',
    group: 'dependent',
    label: 'Người đã kết thúc giảm trừ',
    fileSlug: 'NguoiKetThucGiamTru',
    description: 'Người phụ thuộc có ngày kết thúc giảm trừ gia cảnh đã qua.',
    hasSummarySheet: true,
    dateRangeLabel: 'Ngày kết thúc giảm trừ (Từ – Đến)',
    relevantFilters: DEPENDENT_FILTERS,
  },
  {
    key: 'dependent_by_department',
    group: 'dependent',
    label: 'Thống kê người phụ thuộc theo phòng ban',
    fileSlug: 'ThongKeNguoiPhuThuocPhongBan',
    description: 'Bảng tổng hợp số nhân viên có người phụ thuộc và tổng số người phụ thuộc đang giảm trừ theo phòng ban.',
    hasSummarySheet: true,
    dateRangeLabel: 'Hiệu lực giảm trừ (Từ – Đến)',
    relevantFilters: DEPENDENT_FILTERS,
  },

  // D. Báo cáo hồ sơ giấy
  {
    key: 'doc_received',
    group: 'document',
    label: 'Hồ sơ đã nhận',
    fileSlug: 'HoSoGiayDaNhan',
    description: 'Danh sách các đầu mục hồ sơ bản cứng đã tiếp nhận tại phòng HCNS.',
    hasSummarySheet: true,
    relevantFilters: DOC_FILTERS,
  },
  {
    key: 'doc_missing',
    group: 'document',
    label: 'Hồ sơ còn thiếu',
    fileSlug: 'HoSoGiayConThieu',
    description: 'Danh sách các giấy tờ đang ở trạng thái Chưa nhận.',
    hasSummarySheet: true,
    relevantFilters: DOC_FILTERS,
  },
  {
    key: 'doc_need_supplement',
    group: 'document',
    label: 'Hồ sơ cần bổ sung',
    fileSlug: 'HoSoGiayCanBoSung',
    description: 'Danh sách các giấy tờ bị đánh dấu Cần bổ sung thêm thông tin.',
    hasSummarySheet: true,
    relevantFilters: DOC_FILTERS,
  },
  {
    key: 'doc_incomplete_employees',
    group: 'document',
    label: 'Nhân viên chưa hoàn thiện hồ sơ',
    fileSlug: 'NhanVienChuaHoanThienHoSo',
    description: 'Danh sách nhân viên còn thiếu hoặc cần bổ sung ít nhất 1 đầu mục hồ sơ giấy.',
    hasSummarySheet: true,
    relevantFilters: DOC_FILTERS,
  },

  // E. Báo cáo bảo hiểm
  {
    key: 'ins_participating',
    group: 'insurance',
    label: 'Nhân viên tham gia BHXH',
    fileSlug: 'NhanVienThamGiaBHXH',
    description: 'Danh sách nhân viên đang tham gia Bảo hiểm xã hội.',
    hasSummarySheet: true,
    dateRangeLabel: 'Ngày bắt đầu tham gia BHXH (Từ – Đến)',
    relevantFilters: INS_FILTERS,
  },
  {
    key: 'ins_not_participating',
    group: 'insurance',
    label: 'Nhân viên chưa tham gia',
    fileSlug: 'NhanVienChuaThamGiaBHXH',
    description: 'Nhân viên chưa có mã số BHXH hoặc đang ở trạng thái Chưa tham gia.',
    hasSummarySheet: true,
    dateRangeLabel: 'Ngày vào làm (Từ – Đến)',
    relevantFilters: INS_FILTERS,
  },
  {
    key: 'ins_increase',
    group: 'insurance',
    label: 'Báo tăng',
    fileSlug: 'BaoTangBHXH',
    description: 'Nhân viên mới tham gia BHXH trong khoảng thời gian thống kê.',
    hasSummarySheet: true,
    dateRangeLabel: 'Ngày tăng BHXH (Từ – Đến)',
    relevantFilters: INS_FILTERS,
  },
  {
    key: 'ins_decrease',
    group: 'insurance',
    label: 'Báo giảm',
    fileSlug: 'BaoGiamBHXH',
    description: 'Nhân viên tạm dừng, đã chốt sổ hoặc nghỉ việc phát sinh giảm BHXH.',
    hasSummarySheet: true,
    dateRangeLabel: 'Ngày nghỉ việc / giảm BHXH (Từ – Đến)',
    relevantFilters: INS_FILTERS,
  },
  {
    key: 'ins_by_status',
    group: 'insurance',
    label: 'Thống kê theo trạng thái',
    fileSlug: 'ThongKeBHXHTheoTrangThai',
    description: 'Tổng hợp nhân sự theo từng trạng thái BHXH kèm danh sách chi tiết.',
    hasSummarySheet: true,
    dateRangeLabel: 'Ngày tham gia BHXH (Từ – Đến)',
    relevantFilters: INS_FILTERS,
  },

  // F. Báo cáo biến động nhân sự
  {
    key: 'mov_hires_monthly',
    group: 'movement',
    label: 'Nhân viên vào làm theo tháng',
    fileSlug: 'NhanVienVaoLamTheoThang',
    description: 'Tổng hợp số lượng tuyển mới theo tháng và danh sách nhân sự vào làm.',
    hasSummarySheet: true,
    dateRangeLabel: 'Ngày vào làm (Từ – Đến)',
    relevantFilters: MOV_FILTERS,
  },
  {
    key: 'mov_resigned_monthly',
    group: 'movement',
    label: 'Nhân viên nghỉ việc theo tháng',
    fileSlug: 'NhanVienNghiViecTheoThang',
    description: 'Tổng hợp số lượng nghỉ việc theo tháng và danh sách nhân sự nghỉ việc.',
    hasSummarySheet: true,
    dateRangeLabel: 'Ngày nghỉ việc (Từ – Đến)',
    relevantFilters: MOV_FILTERS,
  },
  {
    key: 'mov_by_department',
    group: 'movement',
    label: 'Biến động theo phòng ban',
    fileSlug: 'BienDongTheoPhongBan',
    description: 'Bảng tổng hợp tuyển mới, nghỉ việc và biến động ròng theo từng phòng ban.',
    hasSummarySheet: true,
    dateRangeLabel: 'Khoảng thời gian biến động (Từ – Đến)',
    relevantFilters: MOV_FILTERS,
  },
  {
    key: 'mov_yearly',
    group: 'movement',
    label: 'Thống kê theo năm',
    fileSlug: 'ThongKeBienDongTheoNam',
    description: 'Tổng hợp tuyển mới, nghỉ việc và biến động ròng theo từng năm.',
    hasSummarySheet: true,
    dateRangeLabel: 'Khoảng thời gian thống kê (Từ – Đến)',
    relevantFilters: MOV_FILTERS,
  },
];

export function getReportDefinition(reportType: string): ReportTypeDefinition {
  return REPORT_DEFINITIONS.find((r) => r.key === reportType) || REPORT_DEFINITIONS[0];
}

const HR_COLUMNS: ReportColumnDef[] = [
  { key: 'employee_code', label: 'Mã NV', group: 'Thông tin chung', defaultSelected: true },
  { key: 'full_name', label: 'Họ và tên', group: 'Thông tin chung', defaultSelected: true },
  { key: 'gender', label: 'Giới tính', group: 'Thông tin chung', defaultSelected: true },
  { key: 'date_of_birth', label: 'Ngày sinh', group: 'Thông tin chung', defaultSelected: true, format: 'date' },
  { key: 'age', label: 'Tuổi', group: 'Thông tin chung', defaultSelected: false, format: 'number' },
  { key: 'ethnicity', label: 'Dân tộc', group: 'Thông tin chung', defaultSelected: false },
  { key: 'marital_status', label: 'Tình trạng hôn nhân', group: 'Thông tin chung', defaultSelected: false },
  { key: 'education_level', label: 'Trình độ văn hóa', group: 'Học vấn & Chuyên môn', defaultSelected: false },
  { key: 'professional_level', label: 'Trình độ chuyên môn', group: 'Học vấn & Chuyên môn', defaultSelected: false },
  { key: 'major', label: 'Chuyên ngành', group: 'Học vấn & Chuyên môn', defaultSelected: false },
  { key: 'school_name', label: 'Tên trường', group: 'Học vấn & Chuyên môn', defaultSelected: false },
  { key: 'phone', label: 'Số điện thoại', group: 'Liên hệ & CCCD', defaultSelected: true },
  { key: 'email', label: 'Email', group: 'Liên hệ & CCCD', defaultSelected: false },
  { key: 'id_card_masked', label: 'Số CCCD (ẩn)', group: 'Liên hệ & CCCD', defaultSelected: true },
  { key: 'id_card_number', label: 'Số CCCD (đầy đủ)', group: 'Liên hệ & CCCD', defaultSelected: false, sensitive: true },
  { key: 'id_card_issue_date', label: 'Ngày cấp CCCD', group: 'Liên hệ & CCCD', defaultSelected: false, sensitive: true, format: 'date' },
  { key: 'id_card_issue_place', label: 'Nơi cấp CCCD', group: 'Liên hệ & CCCD', defaultSelected: false, sensitive: true },
  { key: 'hometown', label: 'Quê quán', group: 'Liên hệ & CCCD', defaultSelected: false },
  { key: 'permanent_address', label: 'Địa chỉ thường trú', group: 'Liên hệ & CCCD', defaultSelected: false, sensitive: true },
  { key: 'current_address', label: 'Địa chỉ hiện tại', group: 'Liên hệ & CCCD', defaultSelected: false, sensitive: true },
  { key: 'department_name', label: 'Phòng ban', group: 'Công việc & Thâm niên', defaultSelected: true },
  { key: 'work_unit_name', label: 'Bộ phận', group: 'Công việc & Thâm niên', defaultSelected: true },
  { key: 'position_name', label: 'Chức vụ', group: 'Công việc & Thâm niên', defaultSelected: true },
  { key: 'job_position', label: 'Vị trí công việc', group: 'Công việc & Thâm niên', defaultSelected: false },
  { key: 'hire_date', label: 'Ngày vào làm', group: 'Công việc & Thâm niên', defaultSelected: true, format: 'date' },
  { key: 'tenure_label', label: 'Thâm niên', group: 'Công việc & Thâm niên', defaultSelected: true },
  { key: 'work_status', label: 'Trạng thái làm việc', group: 'Công việc & Thâm niên', defaultSelected: true },
  { key: 'probation_end_date', label: 'Hết hạn thử việc', group: 'Công việc & Thâm niên', defaultSelected: false, format: 'date' },
  { key: 'termination_date', label: 'Ngày nghỉ việc', group: 'Công việc & Thâm niên', defaultSelected: false, format: 'date' },
  { key: 'termination_reason', label: 'Lý do nghỉ việc', group: 'Công việc & Thâm niên', defaultSelected: false },
  { key: 'contract_type', label: 'Loại hợp đồng hiện tại', group: 'Hợp đồng & Phúc lợi', defaultSelected: false },
  { key: 'contract_end_date', label: 'Ngày hết hạn HĐ', group: 'Hợp đồng & Phúc lợi', defaultSelected: false, format: 'date' },
  { key: 'insurance_status', label: 'Trạng thái BHXH', group: 'Hợp đồng & Phúc lợi', defaultSelected: false },
  { key: 'dependents_count', label: 'Số người phụ thuộc', group: 'Hợp đồng & Phúc lợi', defaultSelected: false, format: 'number' },
  { key: 'tax_dependents_count', label: 'Số người phụ thuộc giảm trừ', group: 'Hợp đồng & Phúc lợi', defaultSelected: false, format: 'number' },
  { key: 'missing_docs_count', label: 'Hồ sơ giấy thiếu', group: 'Hợp đồng & Phúc lợi', defaultSelected: true, format: 'number' },
];

const CONTRACT_COLUMNS: ReportColumnDef[] = [
  { key: 'employee_code', label: 'Mã NV', group: 'Nhân viên', defaultSelected: true },
  { key: 'full_name', label: 'Họ và tên', group: 'Nhân viên', defaultSelected: true },
  { key: 'department_name', label: 'Phòng ban', group: 'Nhân viên', defaultSelected: true },
  { key: 'work_unit_name', label: 'Bộ phận', group: 'Nhân viên', defaultSelected: true },
  { key: 'position_name', label: 'Chức vụ', group: 'Nhân viên', defaultSelected: false },
  { key: 'work_status', label: 'Trạng thái NV', group: 'Nhân viên', defaultSelected: true },
  { key: 'hire_date', label: 'Ngày vào làm', group: 'Nhân viên', defaultSelected: false, format: 'date' },
  { key: 'contract_number', label: 'Số hợp đồng', group: 'Hợp đồng', defaultSelected: true },
  { key: 'contract_type', label: 'Loại hợp đồng', group: 'Hợp đồng', defaultSelected: true },
  { key: 'signed_date', label: 'Ngày ký', group: 'Hợp đồng', defaultSelected: true, format: 'date' },
  { key: 'start_date', label: 'Ngày bắt đầu', group: 'Hợp đồng', defaultSelected: true, format: 'date' },
  { key: 'end_date', label: 'Ngày hết hạn', group: 'Hợp đồng', defaultSelected: true, format: 'date' },
  { key: 'days_remaining', label: 'Số ngày còn lại', group: 'Hợp đồng', defaultSelected: true, format: 'number' },
  { key: 'contract_status', label: 'Trạng thái hợp đồng', group: 'Hợp đồng', defaultSelected: true },
  { key: 'notes', label: 'Ghi chú hợp đồng', group: 'Hợp đồng', defaultSelected: false },
];

const DEPENDENT_COLUMNS: ReportColumnDef[] = [
  { key: 'stt', label: 'STT', group: 'Nhân viên', defaultSelected: true, format: 'number' },
  { key: 'employee_code', label: 'Mã NV', group: 'Nhân viên', defaultSelected: true },
  { key: 'employee_name', label: 'Họ và tên CNV', group: 'Nhân viên', defaultSelected: true },
  { key: 'work_status', label: 'Trạng thái làm việc', group: 'Nhân viên', defaultSelected: true },
  { key: 'department_name', label: 'Phòng ban', group: 'Nhân viên', defaultSelected: false },
  { key: 'work_unit_name', label: 'Bộ phận', group: 'Nhân viên', defaultSelected: false },
  { key: 'position_name', label: 'Chức vụ', group: 'Nhân viên', defaultSelected: false },
  { key: 'dependent_name', label: 'Họ và tên người phụ thuộc', group: 'Người phụ thuộc', defaultSelected: true },
  { key: 'dependent_dob', label: 'Ngày sinh người phụ thuộc', group: 'Người phụ thuộc', defaultSelected: true, sensitive: true, format: 'date' },
  { key: 'dependent_age', label: 'Tuổi hiện tại', group: 'Người phụ thuộc', defaultSelected: true, sensitive: true, format: 'number' },
  { key: 'relationship', label: 'Mối quan hệ', group: 'Người phụ thuộc', defaultSelected: true },
  { key: 'dependent_id_card', label: 'Số CCCD / Định danh người phụ thuộc', group: 'Người phụ thuộc', defaultSelected: true, sensitive: true },
  { key: 'dependent_tax_code', label: 'MST / Mã định danh người phụ thuộc', group: 'Người phụ thuộc', defaultSelected: true, sensitive: true },
  { key: 'dependent_phone', label: 'SĐT liên hệ người phụ thuộc', group: 'Người phụ thuộc', defaultSelected: false, sensitive: true },
  { key: 'dependent_address', label: 'Địa chỉ người phụ thuộc', group: 'Người phụ thuộc', defaultSelected: false, sensitive: true },
  { key: 'tax_deduction_start', label: 'Giảm trừ từ (Ngày)', group: 'Giảm trừ gia cảnh', defaultSelected: true, format: 'date' },
  { key: 'tax_deduction_end', label: 'Giảm trừ đến (Ngày)', group: 'Giảm trừ gia cảnh', defaultSelected: true, format: 'date' },
  { key: 'document_status', label: 'Tình trạng hồ sơ', group: 'Giảm trừ gia cảnh', defaultSelected: true },
  { key: 'tax_status_label', label: 'Hiệu lực giảm trừ', group: 'Giảm trừ gia cảnh', defaultSelected: true },
  { key: 'review_warning', label: 'Cảnh báo rà soát', group: 'Giảm trừ gia cảnh', defaultSelected: true },
  { key: 'is_tax_dependent_label', label: 'Đăng ký giảm trừ', group: 'Giảm trừ gia cảnh', defaultSelected: false },
  { key: 'notes', label: 'Ghi chú', group: 'Người phụ thuộc', defaultSelected: true },
];

const DOCUMENT_COLUMNS: ReportColumnDef[] = [
  { key: 'employee_code', label: 'Mã NV', group: 'Nhân viên', defaultSelected: true },
  { key: 'full_name', label: 'Họ và tên', group: 'Nhân viên', defaultSelected: true },
  { key: 'department_name', label: 'Phòng ban', group: 'Nhân viên', defaultSelected: true },
  { key: 'work_unit_name', label: 'Bộ phận', group: 'Nhân viên', defaultSelected: true },
  { key: 'position_name', label: 'Chức vụ', group: 'Nhân viên', defaultSelected: false },
  { key: 'hire_date', label: 'Ngày vào làm', group: 'Nhân viên', defaultSelected: false, format: 'date' },
  { key: 'work_status', label: 'Trạng thái NV', group: 'Nhân viên', defaultSelected: true },
  { key: 'document_type', label: 'Loại hồ sơ giấy', group: 'Hồ sơ giấy', defaultSelected: true },
  { key: 'doc_status', label: 'Tình trạng hồ sơ', group: 'Hồ sơ giấy', defaultSelected: true },
  { key: 'received_date', label: 'Ngày nhận', group: 'Hồ sơ giấy', defaultSelected: true, format: 'date' },
  { key: 'confirmed_by', label: 'Người xác nhận', group: 'Hồ sơ giấy', defaultSelected: true },
  { key: 'missing_docs_count', label: 'Tổng giấy tờ thiếu', group: 'Hồ sơ giấy', defaultSelected: false, format: 'number' },
  { key: 'missing_docs_list', label: 'Danh sách giấy tờ thiếu', group: 'Hồ sơ giấy', defaultSelected: false },
  { key: 'notes', label: 'Ghi chú', group: 'Hồ sơ giấy', defaultSelected: true },
];

const INSURANCE_COLUMNS: ReportColumnDef[] = [
  { key: 'employee_code', label: 'Mã NV', group: 'Nhân viên', defaultSelected: true },
  { key: 'full_name', label: 'Họ và tên', group: 'Nhân viên', defaultSelected: true },
  { key: 'department_name', label: 'Phòng ban', group: 'Nhân viên', defaultSelected: true },
  { key: 'work_unit_name', label: 'Bộ phận', group: 'Nhân viên', defaultSelected: true },
  { key: 'position_name', label: 'Chức vụ', group: 'Nhân viên', defaultSelected: false },
  { key: 'hire_date', label: 'Ngày vào làm', group: 'Nhân viên', defaultSelected: true, format: 'date' },
  { key: 'work_status', label: 'Trạng thái làm việc', group: 'Nhân viên', defaultSelected: true },
  { key: 'termination_date', label: 'Ngày nghỉ việc', group: 'Nhân viên', defaultSelected: false, format: 'date' },
  { key: 'social_insurance_masked', label: 'Mã số BHXH (ẩn)', group: 'Bảo hiểm xã hội', defaultSelected: true },
  { key: 'social_insurance_number', label: 'Mã số BHXH (đầy đủ)', group: 'Bảo hiểm xã hội', defaultSelected: false, sensitive: true },
  { key: 'ins_start_date', label: 'Ngày bắt đầu BHXH', group: 'Bảo hiểm xã hội', defaultSelected: true, format: 'date' },
  { key: 'ins_status', label: 'Trạng thái BHXH', group: 'Bảo hiểm xã hội', defaultSelected: true },
  { key: 'ins_notes', label: 'Ghi chú BHXH', group: 'Bảo hiểm xã hội', defaultSelected: true },
];

const MOVEMENT_COLUMNS: ReportColumnDef[] = [
  { key: 'employee_code', label: 'Mã NV', group: 'Nhân viên', defaultSelected: true },
  { key: 'full_name', label: 'Họ và tên', group: 'Nhân viên', defaultSelected: true },
  { key: 'gender', label: 'Giới tính', group: 'Nhân viên', defaultSelected: true },
  { key: 'department_name', label: 'Phòng ban', group: 'Công việc', defaultSelected: true },
  { key: 'work_unit_name', label: 'Bộ phận', group: 'Công việc', defaultSelected: true },
  { key: 'position_name', label: 'Chức vụ', group: 'Công việc', defaultSelected: true },
  { key: 'hire_date', label: 'Ngày vào làm', group: 'Biến động', defaultSelected: true, format: 'date' },
  { key: 'hire_month', label: 'Tháng vào làm', group: 'Biến động', defaultSelected: true },
  { key: 'termination_date', label: 'Ngày nghỉ việc', group: 'Biến động', defaultSelected: true, format: 'date' },
  { key: 'termination_month', label: 'Tháng nghỉ việc', group: 'Biến động', defaultSelected: false },
  { key: 'termination_reason', label: 'Lý do nghỉ việc', group: 'Biến động', defaultSelected: true },
  { key: 'work_status', label: 'Trạng thái hiện tại', group: 'Biến động', defaultSelected: true },
  { key: 'tenure_label', label: 'Thâm niên', group: 'Công việc', defaultSelected: true },
];

export function getColumnsForReport(reportType: string, allowSensitive: boolean): ReportColumnDef[] {
  const def = getReportDefinition(reportType);
  let base: ReportColumnDef[];
  switch (def.group) {
    case 'contract':
      base = CONTRACT_COLUMNS;
      break;
    case 'dependent':
      base = DEPENDENT_COLUMNS;
      break;
    case 'document':
      base = DOCUMENT_COLUMNS;
      break;
    case 'insurance':
      base = INSURANCE_COLUMNS;
      break;
    case 'movement':
      base = MOVEMENT_COLUMNS;
      break;
    case 'hr':
    default:
      base = HR_COLUMNS;
      break;
  }

  const allowed = base.filter((c) => allowSensitive || !c.sensitive);

  // Tweak default selected columns slightly for specific sub-reports so defaults feel tailored immediately
  return allowed.map((c) => {
    let defaultSelected = Boolean(c.defaultSelected);
    if (reportType === 'hr_by_age' && c.key === 'age') defaultSelected = true;
    if (reportType === 'hr_resigned' && (c.key === 'termination_date' || c.key === 'termination_reason')) {
      defaultSelected = true;
    }
    if (reportType === 'hr_probation' && c.key === 'probation_end_date') defaultSelected = true;
    if (reportType === 'contract_missing') {
      defaultSelected = ['employee_code', 'full_name', 'department_name', 'work_unit_name', 'position_name', 'hire_date', 'work_status'].includes(c.key);
    }
    if (reportType === 'doc_incomplete_employees') {
      defaultSelected = ['employee_code', 'full_name', 'department_name', 'work_unit_name', 'work_status', 'missing_docs_count', 'missing_docs_list'].includes(c.key);
    }
    if (reportType === 'dependent_by_employee' && c.key === 'dependent_name') defaultSelected = true;
    return { ...c, defaultSelected };
  });
}

export function getDefaultColumnKeys(reportType: string, allowSensitive: boolean): string[] {
  return getColumnsForReport(reportType, allowSensitive)
    .filter((c) => c.defaultSelected)
    .map((c) => c.key);
}
