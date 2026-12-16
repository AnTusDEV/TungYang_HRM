export type UserRole = 'admin' | 'hcns' | 'department_manager' | 'viewer';

export interface AuthUser {
  id: number;
  username: string;
  full_name: string;
  email: string;
  role: UserRole;
  department_id: number | null;
  department_name?: string | null;
  can_view_sensitive: boolean;
  is_active: boolean;
  created_at?: string;
}

export interface Department {
  id: number;
  code: string;
  name: string;
  description: string | null;
  is_active: boolean;
  employee_count?: number;
  created_at: string;
  updated_at: string;
}

export interface WorkUnit {
  id: number;
  department_id: number;
  department_name?: string;
  code: string;
  name: string;
  is_active: boolean;
  employee_count?: number;
  created_at: string;
  updated_at: string;
}

export interface Position {
  id: number;
  code: string;
  name: string;
  job_title: string;
  level: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export type Gender = 'Nam' | 'Nữ' | 'Khác';
export type WorkStatus = 'Đang làm việc' | 'Thử việc' | 'Tạm nghỉ' | 'Nghỉ việc';
export type DocumentStatus = 'Chưa nhận' | 'Đã nhận' | 'Cần bổ sung' | 'Không áp dụng';

export const PAPER_DOCUMENT_TYPES = [
  'CCCD bản sao',
  'Sơ yếu lý lịch',
  'Giấy khám sức khỏe',
  'Bằng cấp',
  'Chứng chỉ',
  'Đơn xin việc',
  'Giấy khai sinh',
  'Ảnh thẻ',
] as const;

export interface EmployeeListItem {
  id: number;
  employee_code: string;
  full_name: string;
  gender: Gender;
  date_of_birth: string;
  phone: string;
  id_card_masked: string;
  department_id: number;
  department_name: string;
  work_unit_id: number;
  work_unit_name: string;
  position_id: number;
  position_name: string;
  job_position: string | null;
  hire_date: string;
  tenure_label?: string;
  contract_type: string | null;
  work_status: WorkStatus;
  probation_end_date: string | null;
  missing_docs_count?: number;
  expiring_contract_days?: number | null;
}

export interface EmployeeDetail extends Omit<EmployeeListItem, 'id_card_masked'> {
  place_of_birth: string | null;
  nationality: string;
  ethnicity: string | null;
  hometown: string | null;
  education_level: string | null;
  professional_level: string | null;
  major: string | null;
  school_name: string | null;
  id_card_number: string;
  id_card_issue_date: string | null;
  id_card_issue_place: string | null;
  permanent_address: string | null;
  current_address: string | null;
  email: string | null;
  marital_status: string | null;
  direct_manager_id: number | null;
  direct_manager_name: string | null;
  employee_type: string;
  termination_date: string | null;
  termination_reason: string | null;
  created_at: string;
  updated_at: string;
  created_by: string | null;
  updated_by: string | null;
  sensitive_redacted?: boolean;
}

export interface EmployeeContract {
  id: number;
  employee_id: number;
  contract_number: string;
  contract_type: string;
  signed_date: string;
  start_date: string;
  end_date: string | null;
  status: 'Hiệu lực' | 'Sắp hết hạn' | 'Hết hạn' | 'Đã thanh lý';
  notes: string | null;
  days_remaining?: number | null;
  created_at: string;
  updated_at: string;
}

export interface EmployeeInsurance {
  id: number;
  employee_id: number;
  social_insurance_number: string;
  start_date: string | null;
  status: 'Đang tham gia' | 'Chưa tham gia' | 'Tạm dừng' | 'Đã chốt sổ';
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface EmployeeDependent {
  id: number;
  employee_id: number;
  full_name: string;
  relationship: string;
  date_of_birth: string | null;
  id_card_number: string | null;
  tax_code: string | null;
  phone: string | null;
  address: string | null;
  is_tax_dependent: boolean;
  tax_deduction_start: string | null;
  tax_deduction_end: string | null;
  document_status: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface EmployeeDocumentChecklist {
  id: number;
  employee_id: number;
  document_type: string;
  status: DocumentStatus;
  received_date: string | null;
  confirmed_by: string | null;
  notes: string | null;
  updated_at: string;
}

export interface EmployeeHistory {
  id: number;
  employee_id: number;
  effective_date: string;
  change_type: string;
  from_department: string | null;
  to_department: string | null;
  from_work_unit: string | null;
  to_work_unit: string | null;
  from_position: string | null;
  to_position: string | null;
  description: string | null;
  created_at: string;
  created_by: string | null;
}

export interface EmployeeSalaryHistory {
  id: number;
  employee_id: number;
  effective_date: string;
  base_salary: number;
  allowance_amount: number;
  currency: string;
  reason: string | null;
  notes: string | null;
  created_at: string;
  created_by: string | null;
}

export interface EmployeeNote {
  id: number;
  employee_id: number;
  title: string;
  content: string;
  note_type: string;
  created_at: string;
  updated_at: string;
  created_by: string | null;
}

export interface AuditLog {
  id: number;
  actor_user_id: number | null;
  actor_name: string;
  actor_role: string;
  action: string;
  entity_table: string;
  entity_id: number | null;
  employee_id: number | null;
  summary: string;
  changes_json: string | null;
  created_at: string;
}

export interface DashboardMetrics {
  kpis: {
    totalEmployees: number;
    activeEmployees: number;
    probationEmployees: number;
    resignedEmployees: number;
    newHiresThisMonth: number;
    expiringContractsCount: number;
    incompleteProfilesCount: number;
    probationDueCount: number;
  };
  byDepartment: { name: string; count: number }[];
  byGender: { gender: string; count: number }[];
  byStatus: { status: string; count: number }[];
  monthlyMovement: { month: string; hires: number; terminations: number }[];
  expiringContracts: {
    employee_id: number;
    employee_code: string;
    full_name: string;
    department_name: string;
    contract_number: string;
    contract_type: string;
    end_date: string;
    days_remaining: number;
  }[];
  probationDueList: {
    employee_id: number;
    employee_code: string;
    full_name: string;
    department_name: string;
    work_unit_name: string;
    hire_date: string;
    probation_end_date: string;
    days_remaining: number;
  }[];
}

export interface EmployeeImportRowPreview {
  rowNumber: number;
  employee_code: string;
  full_name: string;
  gender: string;
  date_of_birth: string;
  phone: string;
  department_name: string;
  work_unit_name: string;
  position_name: string;
  hire_date: string;
  tenure_label?: string;
  contract_type?: string | null;
  work_status: string;
  valid: boolean;
  error?: string;
}

export interface EmployeeImportResult {
  dryRun: boolean;
  totalRows: number;
  validCount: number;
  importedCount: number;
  errorCount: number;
  errors: {
    rowNumber: number;
    employeeCode: string;
    fullName: string;
    message: string;
  }[];
  previewRows: EmployeeImportRowPreview[];
}

export type ReportGroupKey =
  | 'hr'
  | 'contract'
  | 'dependent'
  | 'document'
  | 'insurance'
  | 'movement';

export type ReportColumnFormat = 'text' | 'date' | 'number';

export interface ReportColumnDef {
  key: string;
  label: string;
  group: string;
  defaultSelected?: boolean;
  sensitive?: boolean;
  format?: ReportColumnFormat;
}

export interface ReportFilterPayload {
  reportType: string;
  fromDate?: string;
  toDate?: string;
  departmentId?: number | null;
  workUnitId?: number | null;
  positionId?: number | null;
  workStatus?: string;
  gender?: string;
  minAge?: number | null;
  maxAge?: number | null;
  hireFromDate?: string;
  hireToDate?: string;
  contractType?: string;
  docStatus?: string;
  hasDependents?: '' | 'yes' | 'no';
  taxDependentStatus?: '' | 'active' | 'pending' | 'ended' | 'none';
}

export interface ReportPreviewResponse {
  reportType: string;
  reportTitle: string;
  groupKey: ReportGroupKey;
  totalCount: number;
  page: number;
  pageSize: number;
  columns: { key: string; label: string; format?: ReportColumnFormat }[];
  previewRows: Record<string, unknown>[];
  summaryTitle?: string;
  summaryColumns?: { key: string; label: string; format?: ReportColumnFormat }[];
  summaryRows?: Record<string, unknown>[];
  appliedFilters: string[];
  sensitiveRestricted: boolean;
}

