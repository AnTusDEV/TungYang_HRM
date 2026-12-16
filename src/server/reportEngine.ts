import ExcelJS from 'exceljs';
import { dbQuery, getDbEngine } from './db.ts';
import { calculateTenureLabel } from './repository.ts';
import { maskIdCard } from './security.ts';
import {
  getColumnsForReport,
  getDefaultColumnKeys,
  getReportDefinition,
} from '../lib/reportCatalog.ts';
import type {
  ReportColumnDef,
  ReportColumnFormat,
  ReportFilterPayload,
  ReportGroupKey,
  ReportPreviewResponse,
} from '../types/hrm.ts';

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function daysBetweenToday(isoDate: string | null | undefined): number | null {
  if (!isoDate) return null;
  const target = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`).getTime();
  if (Number.isNaN(target)) return null;
  const now = new Date();
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((target - todayUtc) / (1000 * 60 * 60 * 24));
}

function calculateAge(dobIso: string | null | undefined): number | null {
  if (!dobIso) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dobIso);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const now = new Date();
  let age = now.getUTCFullYear() - y;
  const curM = now.getUTCMonth() + 1;
  const curD = now.getUTCDate();
  if (curM < mo || (curM === mo && curD < d)) {
    age -= 1;
  }
  return age >= 0 && age <= 120 ? age : null;
}

function getAgeBracket(age: number | null): string {
  if (age === null) return 'Chưa xác định';
  if (age < 25) return 'Dưới 25 tuổi';
  if (age <= 34) return '25 – 34 tuổi';
  if (age <= 44) return '35 – 44 tuổi';
  return 'Từ 45 tuổi trở lên';
}

function formatDateVN(val: unknown): string {
  if (val === null || val === undefined || val === '') return '—';
  const s = String(val).slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return String(val);
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function classifyTaxStatus(
  isTaxDependent: boolean,
  start: string | null,
  end: string | null,
  today: string,
): { code: 'active' | 'pending' | 'ended'; label: string } {
  if (!isTaxDependent) {
    return { code: 'pending', label: 'Chờ đăng ký' };
  }
  if (end && end < today) {
    return { code: 'ended', label: 'Đã kết thúc giảm trừ' };
  }
  if (start && start > today) {
    return { code: 'pending', label: 'Chờ đăng ký' };
  }
  return { code: 'active', label: 'Đang giảm trừ' };
}

function computeDependentReviewWarning(params: {
  workStatus: string;
  documentStatus: string | null | undefined;
  relationship: string;
  age: number | null;
  isTax: boolean;
  taxCode: 'active' | 'pending' | 'ended';
  taxEnd: string | null;
}): string {
  if (params.workStatus === 'Nghỉ việc') return 'CNV đã nghỉ việc';
  const doc = (params.documentStatus || '').trim();
  if (doc && doc !== 'Đủ hồ sơ') return doc;
  if (params.isTax) {
    if (params.taxCode === 'ended') return 'Hết hạn giảm trừ';
    if (params.taxEnd) {
      const days = daysBetweenToday(params.taxEnd);
      if (days !== null && days >= 0 && days <= 30) return 'Sắp hết hạn giảm trừ';
    }
  }
  const relLower = params.relationship.toLowerCase();
  if (relLower.includes('dưới 18') && params.age !== null && params.age >= 18) {
    return 'Đã đủ/quá 18 tuổi';
  }
  return 'Hợp lệ';
}

interface RawEmployeeRow {
  id: number;
  employee_code: string;
  full_name: string;
  gender: string;
  date_of_birth: string;
  ethnicity: string | null;
  marital_status: string | null;
  education_level: string | null;
  professional_level: string | null;
  major: string | null;
  school_name: string | null;
  phone: string;
  email: string | null;
  id_card_number: string;
  id_card_issue_date: string | null;
  id_card_issue_place: string | null;
  hometown: string | null;
  permanent_address: string | null;
  current_address: string | null;
  department_id: number;
  department_name: string;
  work_unit_id: number;
  work_unit_name: string;
  position_id: number;
  position_name: string;
  job_position: string | null;
  hire_date: string;
  work_status: string;
  probation_end_date: string | null;
  termination_date: string | null;
  termination_reason: string | null;
  contract_type: string | null;
  contract_end_date: string | null;
  insurance_status: string | null;
  dependents_count: number;
  tax_dependents_count: number;
  missing_docs_count: number;
}

interface RawContractRow {
  id: number;
  employee_id: number;
  employee_code: string;
  full_name: string;
  gender: string;
  date_of_birth: string;
  department_id: number;
  department_name: string;
  work_unit_id: number;
  work_unit_name: string;
  position_id: number;
  position_name: string;
  work_status: string;
  hire_date: string;
  contract_number: string;
  contract_type: string;
  signed_date: string;
  start_date: string;
  end_date: string | null;
  status: string;
  notes: string | null;
}

interface RawDependentRow {
  id: number;
  employee_id: number;
  employee_code: string;
  employee_name: string;
  gender: string;
  emp_dob: string;
  department_id: number;
  department_name: string;
  work_unit_id: number;
  work_unit_name: string;
  position_id: number;
  position_name: string;
  work_status: string;
  hire_date: string;
  full_name: string;
  relationship: string;
  date_of_birth: string | null;
  id_card_number?: string | null;
  tax_code?: string | null;
  phone: string | null;
  address: string | null;
  is_tax_dependent: boolean | number;
  tax_deduction_start: string | null;
  tax_deduction_end: string | null;
  document_status?: string | null;
  notes: string | null;
}

interface RawDocRow {
  id: number;
  employee_id: number;
  employee_code: string;
  full_name: string;
  gender: string;
  date_of_birth: string;
  department_id: number;
  department_name: string;
  work_unit_id: number;
  work_unit_name: string;
  position_id: number;
  position_name: string;
  hire_date: string;
  work_status: string;
  document_type: string;
  status: string;
  received_date: string | null;
  confirmed_by: string | null;
  notes: string | null;
}

interface RawInsuranceRow {
  employee_id: number;
  employee_code: string;
  full_name: string;
  gender: string;
  date_of_birth: string;
  department_id: number;
  department_name: string;
  work_unit_id: number;
  work_unit_name: string;
  position_id: number;
  position_name: string;
  hire_date: string;
  work_status: string;
  termination_date: string | null;
  social_insurance_number: string | null;
  ins_start_date: string | null;
  ins_status: string | null;
  ins_notes: string | null;
}

export async function getDistinctContractTypes(): Promise<string[]> {
  const engine = getDbEngine();
  const table = engine === 'mssql' ? 'dbo.employee_contracts' : 'employee_contracts';
  const res = await dbQuery<{ contract_type: string }>(
    `SELECT DISTINCT contract_type FROM ${table} WHERE contract_type IS NOT NULL AND contract_type != '' ORDER BY contract_type ASC;`,
  );
  const defaults = [
    'Hợp đồng thử việc',
    'Xác định thời hạn 12 tháng',
    'Xác định thời hạn 24 tháng',
    'Xác định thời hạn 36 tháng',
    'Không xác định thời hạn',
    'Vô thời hạn',
  ];
  const merged = new Set<string>(defaults);
  for (const r of res.rows) {
    if (r.contract_type?.trim()) merged.add(r.contract_type.trim());
  }
  return Array.from(merged);
}

export async function getUserReportPresets(userId: number): Promise<Record<string, string[]>> {
  const engine = getDbEngine();
  try {
    if (engine === 'mssql') {
      const res = await dbQuery<{ report_group: string; columns_json: string }>(
        `IF OBJECT_ID(N'dbo.user_report_presets', N'U') IS NOT NULL
           SELECT report_group, columns_json FROM dbo.user_report_presets WHERE user_id = @uid;`,
        [{ name: 'uid', value: userId }],
      );
      const out: Record<string, string[]> = {};
      for (const r of res.rows) {
        try {
          const parsed = JSON.parse(r.columns_json);
          if (Array.isArray(parsed)) out[r.report_group] = parsed.map(String);
        } catch {
          // ignore malformed json
        }
      }
      return out;
    }

    const res = await dbQuery<{ report_group: string; columns_json: string }>(
      `SELECT report_group, columns_json FROM user_report_presets WHERE user_id = @uid;`,
      [{ name: 'uid', value: userId }],
    );
    const out: Record<string, string[]> = {};
    for (const r of res.rows) {
      try {
        const parsed = JSON.parse(r.columns_json);
        if (Array.isArray(parsed)) out[r.report_group] = parsed.map(String);
      } catch {
        // ignore
      }
    }
    return out;
  } catch {
    return {};
  }
}

export async function saveUserReportPreset(
  userId: number,
  groupKey: ReportGroupKey,
  columns: string[],
): Promise<boolean> {
  const engine = getDbEngine();
  const payloadJson = JSON.stringify(columns);
  try {
    if (engine === 'mssql') {
      await dbQuery(
        `IF OBJECT_ID(N'dbo.user_report_presets', N'U') IS NOT NULL
         BEGIN
           IF EXISTS (SELECT 1 FROM dbo.user_report_presets WHERE user_id = @uid AND report_group = @grp)
             UPDATE dbo.user_report_presets SET columns_json = @json, updated_at = SYSUTCDATETIME() WHERE user_id = @uid AND report_group = @grp;
           ELSE
             INSERT INTO dbo.user_report_presets (user_id, report_group, columns_json) VALUES (@uid, @grp, @json);
         END`,
        [
          { name: 'uid', value: userId },
          { name: 'grp', value: groupKey },
          { name: 'json', value: payloadJson },
        ],
      );
      return true;
    }

    await dbQuery(
      `INSERT INTO user_report_presets (user_id, report_group, columns_json, updated_at)
       VALUES (@uid, @grp, @json, datetime('now'))
       ON CONFLICT(user_id, report_group) DO UPDATE SET columns_json = excluded.columns_json, updated_at = datetime('now');`,
      [
        { name: 'uid', value: userId },
        { name: 'grp', value: groupKey },
        { name: 'json', value: payloadJson },
      ],
    );
    return true;
  } catch {
    return false;
  }
}

interface BuiltReportData {
  reportType: string;
  reportTitle: string;
  fileSlug: string;
  groupKey: ReportGroupKey;
  columns: ReportColumnDef[];
  rows: Record<string, unknown>[];
  summaryTitle?: string;
  summaryColumns?: { key: string; label: string; format?: ReportColumnFormat }[];
  summaryRows?: Record<string, unknown>[];
  appliedFilters: string[];
  sensitiveRestricted: boolean;
}

function resolveSelectedColumns(
  reportType: string,
  requestedKeys: string[] | undefined,
  allowSensitive: boolean,
): ReportColumnDef[] {
  const catalog = getColumnsForReport(reportType, allowSensitive);
  if (!requestedKeys || requestedKeys.length === 0) {
    const defaults = new Set(getDefaultColumnKeys(reportType, allowSensitive));
    const filtered = catalog.filter((c) => defaults.has(c.key));
    return filtered.length > 0 ? filtered : catalog.slice(0, 6);
  }
  const allowedMap = new Map(catalog.map((c) => [c.key, c]));
  const picked: ReportColumnDef[] = [];
  for (const k of requestedKeys) {
    const def = allowedMap.get(k);
    if (def && !picked.some((p) => p.key === k)) {
      picked.push(def);
    }
  }
  if (picked.length === 0) {
    const defaults = new Set(getDefaultColumnKeys(reportType, allowSensitive));
    return catalog.filter((c) => defaults.has(c.key));
  }
  return picked;
}

function projectRows(
  rows: Record<string, unknown>[],
  columns: ReportColumnDef[],
): Record<string, unknown>[] {
  return rows.map((row) => {
    const out: Record<string, unknown> = {};
    for (const col of columns) {
      out[col.key] = row[col.key] ?? null;
    }
    return out;
  });
}

function buildEmployeeWhereSql(
  filters: ReportFilterPayload,
  scopeDepartmentId: number | null,
): { whereSql: string; params: { name: string; value: string | number | null }[] } {
  const effectiveDeptId = scopeDepartmentId ?? filters.departmentId ?? null;
  const clauses: string[] = ['e.is_deleted = 0'];
  const params: { name: string; value: string | number | null }[] = [];

  if (effectiveDeptId) {
    clauses.push('e.department_id = @deptId');
    params.push({ name: 'deptId', value: Number(effectiveDeptId) });
  }
  if (filters.workUnitId) {
    clauses.push('e.work_unit_id = @workUnitId');
    params.push({ name: 'workUnitId', value: Number(filters.workUnitId) });
  }
  if (filters.positionId) {
    clauses.push('e.position_id = @positionId');
    params.push({ name: 'positionId', value: Number(filters.positionId) });
  }
  if (filters.workStatus) {
    clauses.push('e.work_status = @workStatus');
    params.push({ name: 'workStatus', value: filters.workStatus });
  }
  if (filters.gender) {
    clauses.push('e.gender = @gender');
    params.push({ name: 'gender', value: filters.gender });
  }
  if (filters.hireFromDate) {
    clauses.push('e.hire_date >= @hireFrom');
    params.push({ name: 'hireFrom', value: filters.hireFromDate });
  }
  if (filters.hireToDate) {
    clauses.push('e.hire_date <= @hireTo');
    params.push({ name: 'hireTo', value: filters.hireToDate });
  }

  return { whereSql: clauses.join(' AND '), params };
}

async function describeAppliedFilters(
  filters: ReportFilterPayload,
  scopeDepartmentId: number | null,
): Promise<string[]> {
  const prefix = getDbEngine() === 'mssql' ? 'dbo.' : '';
  const items: string[] = [];

  const effectiveDeptId = scopeDepartmentId ?? filters.departmentId ?? null;
  if (effectiveDeptId) {
    const r = await dbQuery<{ name: string }>(
      `SELECT name FROM ${prefix}departments WHERE id = @id;`,
      [{ name: 'id', value: Number(effectiveDeptId) }],
    );
    items.push(`Phòng ban: ${r.rows[0]?.name || `#${effectiveDeptId}`}${scopeDepartmentId ? ' (phạm vi quản lý)' : ''}`);
  }
  if (filters.workUnitId) {
    const r = await dbQuery<{ name: string }>(
      `SELECT name FROM ${prefix}work_units WHERE id = @id;`,
      [{ name: 'id', value: Number(filters.workUnitId) }],
    );
    items.push(`Bộ phận: ${r.rows[0]?.name || `#${filters.workUnitId}`}`);
  }
  if (filters.positionId) {
    const r = await dbQuery<{ name: string }>(
      `SELECT name FROM ${prefix}positions WHERE id = @id;`,
      [{ name: 'id', value: Number(filters.positionId) }],
    );
    items.push(`Chức vụ: ${r.rows[0]?.name || `#${filters.positionId}`}`);
  }
  if (filters.fromDate || filters.toDate) {
    items.push(`Khoảng ngày: ${filters.fromDate ? formatDateVN(filters.fromDate) : '...'} → ${filters.toDate ? formatDateVN(filters.toDate) : '...'}`);
  }
  if (filters.hireFromDate || filters.hireToDate) {
    items.push(`Ngày vào làm: ${filters.hireFromDate ? formatDateVN(filters.hireFromDate) : '...'} → ${filters.hireToDate ? formatDateVN(filters.hireToDate) : '...'}`);
  }
  if (filters.workStatus) items.push(`Trạng thái: ${filters.workStatus}`);
  if (filters.gender) items.push(`Giới tính: ${filters.gender}`);
  if (filters.minAge !== null && filters.minAge !== undefined) {
    items.push(`Tuổi từ: ${filters.minAge}`);
  }
  if (filters.maxAge !== null && filters.maxAge !== undefined) {
    items.push(`Tuổi đến: ${filters.maxAge}`);
  }
  if (filters.contractType) items.push(`Loại HĐ: ${filters.contractType}`);
  if (filters.docStatus) items.push(`Tình trạng HS: ${filters.docStatus}`);
  if (filters.hasDependents === 'yes') items.push('Có người phụ thuộc');
  if (filters.hasDependents === 'no') items.push('Không có người phụ thuộc');
  if (filters.taxDependentStatus) {
    const map: Record<string, string> = {
      active: 'Đang giảm trừ',
      pending: 'Chờ đăng ký',
      ended: 'Đã kết thúc giảm trừ',
      none: 'Không đăng ký giảm trừ',
    };
    items.push(`Giảm trừ người phụ thuộc: ${map[filters.taxDependentStatus] || filters.taxDependentStatus}`);
  }
  return items;
}

export async function buildFullReportData(options: {
  filters: ReportFilterPayload;
  selectedColumns?: string[];
  scopeDepartmentId: number | null;
  allowSensitive: boolean;
}): Promise<BuiltReportData> {
  const { filters, scopeDepartmentId, allowSensitive } = options;
  const def = getReportDefinition(filters.reportType);
  const reportType = def.key;
  const engine = getDbEngine();
  const prefix = engine === 'mssql' ? 'dbo.' : '';
  const today = todayIso();

  const columns = resolveSelectedColumns(reportType, options.selectedColumns, allowSensitive);
  const appliedFilters = await describeAppliedFilters(filters, scopeDepartmentId);
  const { whereSql, params } = buildEmployeeWhereSql(filters, scopeDepartmentId);
  const sensitiveRestricted = !allowSensitive;

  // -------------------------------------------------------------------------
  // GROUP A: NHÂN SỰ (hr_*)
  // -------------------------------------------------------------------------
  if (def.group === 'hr') {
    const contractSubquery =
      engine === 'mssql'
        ? `(SELECT TOP 1 c.contract_type FROM dbo.employee_contracts c WHERE c.employee_id = e.id ORDER BY c.start_date DESC, c.id DESC)`
        : `(SELECT c.contract_type FROM employee_contracts c WHERE c.employee_id = e.id ORDER BY c.start_date DESC, c.id DESC LIMIT 1)`;
    const contractEndSubquery =
      engine === 'mssql'
        ? `(SELECT TOP 1 c.end_date FROM dbo.employee_contracts c WHERE c.employee_id = e.id ORDER BY c.start_date DESC, c.id DESC)`
        : `(SELECT c.end_date FROM employee_contracts c WHERE c.employee_id = e.id ORDER BY c.start_date DESC, c.id DESC LIMIT 1)`;
    const insSubquery =
      engine === 'mssql'
        ? `(SELECT TOP 1 i.status FROM dbo.employee_insurances i WHERE i.employee_id = e.id ORDER BY i.id DESC)`
        : `(SELECT i.status FROM employee_insurances i WHERE i.employee_id = e.id ORDER BY i.id DESC LIMIT 1)`;

    const sqlText = `
      SELECT e.id, e.employee_code, e.full_name, e.gender, e.date_of_birth,
             e.ethnicity, e.marital_status, e.education_level, e.professional_level, e.major, e.school_name,
             e.phone, e.email, e.id_card_number, e.id_card_issue_date, e.id_card_issue_place,
             e.hometown, e.permanent_address, e.current_address,
             e.department_id, d.name AS department_name,
             e.work_unit_id, w.name AS work_unit_name,
             e.position_id, p.name AS position_name, e.job_position,
             e.hire_date, e.work_status, e.probation_end_date, e.termination_date, e.termination_reason,
             ${contractSubquery} AS contract_type,
             ${contractEndSubquery} AS contract_end_date,
             ${insSubquery} AS insurance_status,
             (SELECT COUNT(1) FROM ${prefix}employee_dependents dep WHERE dep.employee_id = e.id) AS dependents_count,
             (SELECT COUNT(1) FROM ${prefix}employee_dependents dep
              WHERE dep.employee_id = e.id AND dep.is_tax_dependent = 1
                AND (dep.tax_deduction_end IS NULL OR dep.tax_deduction_end >= @today)) AS tax_dependents_count,
             (SELECT COUNT(1) FROM ${prefix}employee_documents_checklist dc
              WHERE dc.employee_id = e.id AND dc.status IN (N'Chưa nhận', N'Cần bổ sung')) AS missing_docs_count
      FROM ${prefix}employees e
      INNER JOIN ${prefix}departments d ON d.id = e.department_id
      INNER JOIN ${prefix}work_units w ON w.id = e.work_unit_id
      INNER JOIN ${prefix}positions p ON p.id = e.position_id
      WHERE ${whereSql}
      ORDER BY d.name ASC, w.name ASC, e.employee_code ASC;
    `;

    const res = await dbQuery<RawEmployeeRow>(sqlText, [...params, { name: 'today', value: today }]);
    let emps = res.rows;

    // Report type baseline filter
    if (reportType === 'hr_active') {
      emps = emps.filter((e) => e.work_status === 'Đang làm việc');
    } else if (reportType === 'hr_probation') {
      emps = emps.filter((e) => e.work_status === 'Thử việc');
    } else if (reportType === 'hr_resigned') {
      emps = emps.filter((e) => e.work_status === 'Nghỉ việc');
    }

    // Date range filter (termination_date for resigned, hire_date for others)
    if (filters.fromDate) {
      emps = emps.filter((e) =>
        reportType === 'hr_resigned'
          ? Boolean(e.termination_date) && e.termination_date! >= filters.fromDate!
          : Boolean(e.hire_date) && e.hire_date >= filters.fromDate!,
      );
    }
    if (filters.toDate) {
      emps = emps.filter((e) =>
        reportType === 'hr_resigned'
          ? Boolean(e.termination_date) && e.termination_date! <= filters.toDate!
          : Boolean(e.hire_date) && e.hire_date <= filters.toDate!,
      );
    }

    // Age filter
    if (filters.minAge !== null && filters.minAge !== undefined) {
      emps = emps.filter((e) => {
        const age = calculateAge(e.date_of_birth);
        return age !== null && age >= Number(filters.minAge);
      });
    }
    if (filters.maxAge !== null && filters.maxAge !== undefined) {
      emps = emps.filter((e) => {
        const age = calculateAge(e.date_of_birth);
        return age !== null && age <= Number(filters.maxAge);
      });
    }

    // Contract type filter
    if (filters.contractType) {
      emps = emps.filter((e) => (e.contract_type || '') === filters.contractType);
    }

    // Has dependents & tax status filter
    if (filters.hasDependents === 'yes') {
      emps = emps.filter((e) => Number(e.dependents_count) > 0);
    } else if (filters.hasDependents === 'no') {
      emps = emps.filter((e) => Number(e.dependents_count) === 0);
    }
    if (filters.taxDependentStatus === 'active') {
      emps = emps.filter((e) => Number(e.tax_dependents_count) > 0);
    } else if (filters.taxDependentStatus === 'none') {
      emps = emps.filter((e) => Number(e.tax_dependents_count) === 0);
    }

    // Build detail rows (strip sensitive fields when !allowSensitive)
    const mapped = emps.map((e) => ({
      employee_code: e.employee_code,
      full_name: e.full_name,
      gender: e.gender,
      date_of_birth: e.date_of_birth,
      age: calculateAge(e.date_of_birth),
      ethnicity: e.ethnicity || '',
      marital_status: e.marital_status || '',
      education_level: e.education_level || '',
      professional_level: e.professional_level || '',
      major: e.major || '',
      school_name: e.school_name || '',
      phone: e.phone,
      email: e.email || '',
      id_card_masked: maskIdCard(e.id_card_number),
      id_card_number: allowSensitive ? e.id_card_number : maskIdCard(e.id_card_number),
      id_card_issue_date: allowSensitive ? e.id_card_issue_date || '' : '',
      id_card_issue_place: allowSensitive ? e.id_card_issue_place || '' : '',
      hometown: e.hometown || '',
      permanent_address: allowSensitive ? e.permanent_address || '' : '',
      current_address: allowSensitive ? e.current_address || '' : '',
      department_name: e.department_name,
      work_unit_name: e.work_unit_name,
      position_name: e.position_name,
      job_position: e.job_position || '',
      hire_date: e.hire_date,
      tenure_label: calculateTenureLabel(e.hire_date),
      work_status: e.work_status,
      probation_end_date: e.probation_end_date || '',
      termination_date: e.termination_date || '',
      termination_reason: e.termination_reason || '',
      contract_type: e.contract_type || 'Chưa có hợp đồng',
      contract_end_date: e.contract_end_date || '',
      insurance_status: e.insurance_status || 'Chưa tham gia',
      dependents_count: Number(e.dependents_count || 0),
      tax_dependents_count: Number(e.tax_dependents_count || 0),
      missing_docs_count: Number(e.missing_docs_count || 0),
    }));

    // Build summary sheet tailored to reportType
    let summaryTitle = 'Tổng hợp theo phòng ban';
    let summaryColumns: { key: string; label: string; format?: ReportColumnFormat }[] = [
      { key: 'group_name', label: 'Phòng ban' },
      { key: 'total', label: 'Tổng nhân sự', format: 'number' },
      { key: 'active', label: 'Đang làm việc', format: 'number' },
      { key: 'probation', label: 'Thử việc', format: 'number' },
      { key: 'resigned', label: 'Nghỉ việc', format: 'number' },
    ];
    let summaryRows: Record<string, unknown>[] = [];

    if (reportType === 'hr_by_work_unit') {
      summaryTitle = 'Tổng hợp nhân sự theo bộ phận';
      summaryColumns = [
        { key: 'department_name', label: 'Phòng ban' },
        { key: 'work_unit_name', label: 'Bộ phận' },
        { key: 'total', label: 'Số lượng', format: 'number' },
        { key: 'active', label: 'Đang làm việc', format: 'number' },
        { key: 'probation', label: 'Thử việc', format: 'number' },
      ];
      const map = new Map<string, { department_name: string; work_unit_name: string; total: number; active: number; probation: number }>();
      for (const e of emps) {
        const key = `${e.department_name}::${e.work_unit_name}`;
        const cur = map.get(key) || { department_name: e.department_name, work_unit_name: e.work_unit_name, total: 0, active: 0, probation: 0 };
        cur.total += 1;
        if (e.work_status === 'Đang làm việc') cur.active += 1;
        if (e.work_status === 'Thử việc') cur.probation += 1;
        map.set(key, cur);
      }
      summaryRows = Array.from(map.values());
    } else if (reportType === 'hr_by_gender') {
      summaryTitle = 'Tổng hợp nhân sự theo giới tính';
      summaryColumns = [
        { key: 'gender', label: 'Giới tính' },
        { key: 'total', label: 'Số lượng', format: 'number' },
        { key: 'ratio', label: 'Tỷ lệ (%)' },
      ];
      const map = new Map<string, number>();
      for (const e of emps) map.set(e.gender, (map.get(e.gender) || 0) + 1);
      const totalAll = Math.max(1, emps.length);
      summaryRows = Array.from(map.entries()).map(([gender, total]) => ({
        gender,
        total,
        ratio: `${((total / totalAll) * 100).toFixed(1)}%`,
      }));
    } else if (reportType === 'hr_by_age') {
      summaryTitle = 'Tổng hợp nhân sự theo nhóm tuổi';
      summaryColumns = [
        { key: 'bracket', label: 'Nhóm độ tuổi' },
        { key: 'total', label: 'Số lượng', format: 'number' },
        { key: 'male', label: 'Nam', format: 'number' },
        { key: 'female', label: 'Nữ', format: 'number' },
      ];
      const order = ['Dưới 25 tuổi', '25 – 34 tuổi', '35 – 44 tuổi', 'Từ 45 tuổi trở lên', 'Chưa xác định'];
      const map = new Map<string, { bracket: string; total: number; male: number; female: number }>();
      for (const b of order) map.set(b, { bracket: b, total: 0, male: 0, female: 0 });
      for (const e of emps) {
        const b = getAgeBracket(calculateAge(e.date_of_birth));
        const cur = map.get(b)!;
        cur.total += 1;
        if (e.gender === 'Nam') cur.male += 1;
        if (e.gender === 'Nữ') cur.female += 1;
      }
      summaryRows = Array.from(map.values()).filter((r) => r.total > 0);
    } else if (reportType === 'hr_new_hires') {
      summaryTitle = 'Tổng hợp nhân viên mới theo tháng';
      summaryColumns = [
        { key: 'month', label: 'Tháng vào làm' },
        { key: 'total', label: 'Số nhân viên mới', format: 'number' },
      ];
      const map = new Map<string, number>();
      for (const e of emps) {
        if (e.hire_date) {
          const ym = e.hire_date.slice(0, 7);
          map.set(ym, (map.get(ym) || 0) + 1);
        }
      }
      summaryRows = Array.from(map.entries())
        .sort((a, b) => b[0].localeCompare(a[0]))
        .map(([month, total]) => ({ month, total }));
    } else {
      const map = new Map<string, { group_name: string; total: number; active: number; probation: number; resigned: number }>();
      for (const e of emps) {
        const cur = map.get(e.department_name) || {
          group_name: e.department_name,
          total: 0,
          active: 0,
          probation: 0,
          resigned: 0,
        };
        cur.total += 1;
        if (e.work_status === 'Đang làm việc') cur.active += 1;
        else if (e.work_status === 'Thử việc') cur.probation += 1;
        else if (e.work_status === 'Nghỉ việc') cur.resigned += 1;
        map.set(e.department_name, cur);
      }
      summaryRows = Array.from(map.values());
    }

    return {
      reportType,
      reportTitle: def.label,
      fileSlug: def.fileSlug,
      groupKey: def.group,
      columns,
      rows: projectRows(mapped, columns),
      summaryTitle,
      summaryColumns,
      summaryRows,
      appliedFilters,
      sensitiveRestricted,
    };
  }

  // -------------------------------------------------------------------------
  // GROUP B: HỢP ĐỒNG (contract_*)
  // -------------------------------------------------------------------------
  if (def.group === 'contract') {
    if (reportType === 'contract_missing') {
      const sqlText = `
        SELECT e.employee_code, e.full_name, e.gender, e.date_of_birth,
               d.name AS department_name, w.name AS work_unit_name, p.name AS position_name,
               e.hire_date, e.work_status
        FROM ${prefix}employees e
        INNER JOIN ${prefix}departments d ON d.id = e.department_id
        INNER JOIN ${prefix}work_units w ON w.id = e.work_unit_id
        INNER JOIN ${prefix}positions p ON p.id = e.position_id
        WHERE ${whereSql}
          AND e.work_status != N'Nghỉ việc'
          AND NOT EXISTS (SELECT 1 FROM ${prefix}employee_contracts c WHERE c.employee_id = e.id)
        ORDER BY d.name ASC, e.employee_code ASC;
      `;
      const res = await dbQuery<{
        employee_code: string;
        full_name: string;
        department_name: string;
        work_unit_name: string;
        position_name: string;
        hire_date: string;
        work_status: string;
      }>(sqlText, params);

      let rows = res.rows;
      if (filters.fromDate) rows = rows.filter((r) => r.hire_date >= filters.fromDate!);
      if (filters.toDate) rows = rows.filter((r) => r.hire_date <= filters.toDate!);

      const deptMap = new Map<string, number>();
      for (const r of rows) deptMap.set(r.department_name, (deptMap.get(r.department_name) || 0) + 1);

      const mapped = rows.map((r) => ({
        ...r,
        contract_number: 'Chưa có',
        contract_type: 'Chưa ký hợp đồng',
        signed_date: '',
        start_date: '',
        end_date: '',
        days_remaining: null,
        contract_status: 'Chưa có hợp đồng',
        notes: '',
      }));

      return {
        reportType,
        reportTitle: def.label,
        fileSlug: def.fileSlug,
        groupKey: def.group,
        columns,
        rows: projectRows(mapped, columns),
        summaryTitle: 'Tổng hợp nhân viên chưa có hợp đồng theo phòng ban',
        summaryColumns: [
          { key: 'department_name', label: 'Phòng ban' },
          { key: 'total', label: 'Số nhân viên chưa có HĐ', format: 'number' },
        ],
        summaryRows: Array.from(deptMap.entries()).map(([department_name, total]) => ({
          department_name,
          total,
        })),
        appliedFilters,
        sensitiveRestricted,
      };
    }

    const sqlText = `
      SELECT c.id, c.employee_id, e.employee_code, e.full_name, e.gender, e.date_of_birth,
             e.department_id, d.name AS department_name, e.work_unit_id, w.name AS work_unit_name,
             e.position_id, p.name AS position_name, e.work_status, e.hire_date,
             c.contract_number, c.contract_type, c.signed_date, c.start_date, c.end_date, c.status, c.notes
      FROM ${prefix}employee_contracts c
      INNER JOIN ${prefix}employees e ON e.id = c.employee_id
      INNER JOIN ${prefix}departments d ON d.id = e.department_id
      INNER JOIN ${prefix}work_units w ON w.id = e.work_unit_id
      INNER JOIN ${prefix}positions p ON p.id = e.position_id
      WHERE ${whereSql}
      ORDER BY CASE WHEN c.end_date IS NULL THEN 1 ELSE 0 END ASC, c.end_date ASC, e.employee_code ASC;
    `;
    const res = await dbQuery<RawContractRow>(sqlText, params);
    let contracts = res.rows.map((r) => ({
      ...r,
      days_remaining: daysBetweenToday(r.end_date),
    }));

    if (filters.contractType) {
      contracts = contracts.filter((c) => c.contract_type === filters.contractType);
    }

    if (reportType === 'contract_expiring') {
      contracts = contracts.filter(
        (c) =>
          c.work_status !== 'Nghỉ việc' &&
          c.end_date &&
          (c.status === 'Hiệu lực' || c.status === 'Sắp hết hạn') &&
          c.days_remaining !== null &&
          c.days_remaining >= 0 &&
          c.days_remaining <= 45,
      );
    } else if (reportType === 'contract_expired') {
      contracts = contracts.filter(
        (c) =>
          c.status === 'Hết hạn' ||
          (c.end_date !== null && c.days_remaining !== null && c.days_remaining < 0 && c.status !== 'Đã thanh lý'),
      );
    }

    if (filters.fromDate) {
      contracts = contracts.filter((c) => (c.end_date || c.signed_date) >= filters.fromDate!);
    }
    if (filters.toDate) {
      contracts = contracts.filter((c) => (c.end_date || c.signed_date) <= filters.toDate!);
    }

    const mapped = contracts.map((c) => ({
      employee_code: c.employee_code,
      full_name: c.full_name,
      department_name: c.department_name,
      work_unit_name: c.work_unit_name,
      position_name: c.position_name,
      work_status: c.work_status,
      hire_date: c.hire_date,
      contract_number: c.contract_number,
      contract_type: c.contract_type,
      signed_date: c.signed_date,
      start_date: c.start_date,
      end_date: c.end_date || 'Không thời hạn',
      days_remaining: c.days_remaining,
      contract_status: c.status,
      notes: c.notes || '',
    }));

    const byType = new Map<string, { contract_type: string; total: number; active: number; expired: number }>();
    for (const c of contracts) {
      const cur = byType.get(c.contract_type) || { contract_type: c.contract_type, total: 0, active: 0, expired: 0 };
      cur.total += 1;
      if (c.status === 'Hiệu lực' || c.status === 'Sắp hết hạn') cur.active += 1;
      if (c.status === 'Hết hạn' || (c.days_remaining !== null && c.days_remaining < 0)) cur.expired += 1;
      byType.set(c.contract_type, cur);
    }

    return {
      reportType,
      reportTitle: def.label,
      fileSlug: def.fileSlug,
      groupKey: def.group,
      columns,
      rows: projectRows(mapped, columns),
      summaryTitle: 'Tổng hợp hợp đồng theo loại hợp đồng',
      summaryColumns: [
        { key: 'contract_type', label: 'Loại hợp đồng' },
        { key: 'total', label: 'Tổng số hợp đồng', format: 'number' },
        { key: 'active', label: 'Đang hiệu lực', format: 'number' },
        { key: 'expired', label: 'Hết hạn / Quá hạn', format: 'number' },
      ],
      summaryRows: Array.from(byType.values()),
      appliedFilters,
      sensitiveRestricted,
    };
  }

  // -------------------------------------------------------------------------
  // GROUP C: NGƯỜI PHỤ THUỘC (dependent_*)
  // -------------------------------------------------------------------------
  if (def.group === 'dependent') {
    const depSql = `
      SELECT dep.*, e.employee_code, e.full_name AS employee_name, e.gender, e.date_of_birth AS emp_dob,
             e.department_id, d.name AS department_name, e.work_unit_id, w.name AS work_unit_name,
             e.position_id, p.name AS position_name, e.work_status, e.hire_date
      FROM ${prefix}employee_dependents dep
      INNER JOIN ${prefix}employees e ON e.id = dep.employee_id
      INNER JOIN ${prefix}departments d ON d.id = e.department_id
      INNER JOIN ${prefix}work_units w ON w.id = e.work_unit_id
      INNER JOIN ${prefix}positions p ON p.id = e.position_id
      WHERE ${whereSql}
      ORDER BY d.name ASC, e.employee_code ASC, dep.id ASC;
    `;
    const res = await dbQuery<RawDependentRow>(depSql, params);
    let deps = res.rows.map((r) => {
      const isTax = Boolean(r.is_tax_dependent);
      const tax = classifyTaxStatus(isTax, r.tax_deduction_start, r.tax_deduction_end, today);
      const depAge = calculateAge(r.date_of_birth);
      const docStatus = (r.document_status || '').trim() || 'Đủ hồ sơ';
      const reviewWarning = computeDependentReviewWarning({
        workStatus: r.work_status,
        documentStatus: docStatus,
        relationship: r.relationship,
        age: depAge,
        isTax,
        taxCode: tax.code,
        taxEnd: r.tax_deduction_end,
      });
      return {
        ...r,
        dependent_name: r.full_name,
        dependent_dob: r.date_of_birth,
        dependent_phone: r.phone,
        dependent_address: r.address,
        dependent_age: depAge,
        docStatus,
        reviewWarning,
        isTax,
        taxCode: tax.code,
        taxLabel: tax.label,
      };
    });

    // Report type narrowing
    if (reportType === 'dependent_active_tax') {
      deps = deps.filter((d) => d.taxCode === 'active');
    } else if (reportType === 'dependent_pending_tax') {
      deps = deps.filter((d) => d.taxCode === 'pending');
    } else if (reportType === 'dependent_ended_tax') {
      deps = deps.filter((d) => d.taxCode === 'ended');
    }

    // Filters
    if (filters.taxDependentStatus === 'active') {
      deps = deps.filter((d) => d.taxCode === 'active');
    } else if (filters.taxDependentStatus === 'pending') {
      deps = deps.filter((d) => d.taxCode === 'pending');
    } else if (filters.taxDependentStatus === 'ended') {
      deps = deps.filter((d) => d.taxCode === 'ended');
    } else if (filters.taxDependentStatus === 'none') {
      deps = deps.filter((d) => !d.isTax);
    }

    if (filters.hasDependents === 'no') {
      deps = [];
    }

    if (filters.fromDate) {
      deps = deps.filter((d) => {
        const refDate =
          reportType === 'dependent_ended_tax'
            ? d.tax_deduction_end || ''
            : d.tax_deduction_start || d.hire_date;
        return refDate >= filters.fromDate!;
      });
    }
    if (filters.toDate) {
      deps = deps.filter((d) => {
        const refDate =
          reportType === 'dependent_ended_tax'
            ? d.tax_deduction_end || ''
            : d.tax_deduction_start || d.hire_date;
        return refDate <= filters.toDate!;
      });
    }

    const mapped = deps.map((d, idx) => ({
      stt: idx + 1,
      employee_code: d.employee_code,
      employee_name: d.employee_name,
      department_name: d.department_name,
      work_unit_name: d.work_unit_name,
      position_name: d.position_name,
      work_status: d.work_status,
      dependent_name: d.dependent_name,
      relationship: d.relationship,
      dependent_dob: allowSensitive ? d.dependent_dob || '' : '',
      dependent_age: allowSensitive ? d.dependent_age : null,
      dependent_id_card: allowSensitive ? d.id_card_number || '' : '',
      dependent_tax_code: allowSensitive ? d.tax_code || '' : '',
      dependent_phone: allowSensitive ? d.dependent_phone || '' : '',
      dependent_address: allowSensitive ? d.dependent_address || '' : '',
      document_status: d.docStatus,
      review_warning: d.reviewWarning,
      is_tax_dependent_label: d.isTax ? 'Có' : 'Không',
      tax_status_label: d.taxLabel,
      tax_deduction_start: d.tax_deduction_start || '',
      tax_deduction_end: d.tax_deduction_end || '',
      notes: d.notes || '',
    }));

    let summaryTitle = 'Thống kê người phụ thuộc theo phòng ban';
    let summaryColumns: { key: string; label: string; format?: ReportColumnFormat }[] = [
      { key: 'department_name', label: 'Phòng ban' },
      { key: 'emp_count', label: 'Số NV có người phụ thuộc', format: 'number' },
      { key: 'total_deps', label: 'Tổng người phụ thuộc', format: 'number' },
      { key: 'active_tax', label: 'Đang giảm trừ', format: 'number' },
      { key: 'pending_tax', label: 'Chờ đăng ký', format: 'number' },
      { key: 'ended_tax', label: 'Đã kết thúc', format: 'number' },
    ];
    let summaryRows: Record<string, unknown>[] = [];

    if (reportType === 'dependent_by_employee') {
      summaryTitle = 'Tổng hợp người phụ thuộc theo nhân viên';
      summaryColumns = [
        { key: 'employee_code', label: 'Mã NV' },
        { key: 'employee_name', label: 'Họ tên nhân viên' },
        { key: 'department_name', label: 'Phòng ban' },
        { key: 'total_deps', label: 'Tổng người phụ thuộc', format: 'number' },
        { key: 'active_tax', label: 'Đang giảm trừ', format: 'number' },
        { key: 'pending_tax', label: 'Chờ đăng ký', format: 'number' },
      ];
      const map = new Map<string, { employee_code: string; employee_name: string; department_name: string; total_deps: number; active_tax: number; pending_tax: number }>();
      for (const d of deps) {
        const cur = map.get(d.employee_code) || {
          employee_code: d.employee_code,
          employee_name: d.employee_name,
          department_name: d.department_name,
          total_deps: 0,
          active_tax: 0,
          pending_tax: 0,
        };
        cur.total_deps += 1;
        if (d.taxCode === 'active') cur.active_tax += 1;
        if (d.taxCode === 'pending') cur.pending_tax += 1;
        map.set(d.employee_code, cur);
      }
      summaryRows = Array.from(map.values());
    } else {
      const map = new Map<string, { department_name: string; empIds: Set<number>; total_deps: number; active_tax: number; pending_tax: number; ended_tax: number }>();
      for (const d of deps) {
        const cur = map.get(d.department_name) || {
          department_name: d.department_name,
          empIds: new Set<number>(),
          total_deps: 0,
          active_tax: 0,
          pending_tax: 0,
          ended_tax: 0,
        };
        cur.empIds.add(d.employee_id);
        cur.total_deps += 1;
        if (d.taxCode === 'active') cur.active_tax += 1;
        else if (d.taxCode === 'pending') cur.pending_tax += 1;
        else if (d.taxCode === 'ended') cur.ended_tax += 1;
        map.set(d.department_name, cur);
      }
      summaryRows = Array.from(map.values()).map((r) => ({
        department_name: r.department_name,
        emp_count: r.empIds.size,
        total_deps: r.total_deps,
        active_tax: r.active_tax,
        pending_tax: r.pending_tax,
        ended_tax: r.ended_tax,
      }));
    }

    return {
      reportType,
      reportTitle: def.label,
      fileSlug: def.fileSlug,
      groupKey: def.group,
      columns,
      rows: projectRows(mapped, columns),
      summaryTitle,
      summaryColumns,
      summaryRows,
      appliedFilters,
      sensitiveRestricted,
    };
  }

  // -------------------------------------------------------------------------
  // GROUP D: HỒ SƠ GIẤY (document_*)
  // -------------------------------------------------------------------------
  if (def.group === 'document') {
    const docSql = `
      SELECT dc.id, dc.employee_id, e.employee_code, e.full_name, e.gender, e.date_of_birth,
             e.department_id, d.name AS department_name, e.work_unit_id, w.name AS work_unit_name,
             e.position_id, p.name AS position_name, e.hire_date, e.work_status,
             dc.document_type, dc.status, dc.received_date, dc.confirmed_by, dc.notes
      FROM ${prefix}employee_documents_checklist dc
      INNER JOIN ${prefix}employees e ON e.id = dc.employee_id
      INNER JOIN ${prefix}departments d ON d.id = e.department_id
      INNER JOIN ${prefix}work_units w ON w.id = e.work_unit_id
      INNER JOIN ${prefix}positions p ON p.id = e.position_id
      WHERE ${whereSql}
      ORDER BY d.name ASC, e.employee_code ASC, dc.id ASC;
    `;
    const res = await dbQuery<RawDocRow>(docSql, params);
    let docs = res.rows;

    if (filters.docStatus) {
      docs = docs.filter((r) => r.status === filters.docStatus);
    }

    if (reportType === 'doc_incomplete_employees') {
      const incompleteDocs = docs.filter((d) => d.status === 'Chưa nhận' || d.status === 'Cần bổ sung');
      const byEmp = new Map<
        number,
        {
          employee_code: string;
          full_name: string;
          department_name: string;
          work_unit_name: string;
          position_name: string;
          hire_date: string;
          work_status: string;
          missingTypes: string[];
        }
      >();
      for (const d of incompleteDocs) {
        const cur = byEmp.get(d.employee_id) || {
          employee_code: d.employee_code,
          full_name: d.full_name,
          department_name: d.department_name,
          work_unit_name: d.work_unit_name,
          position_name: d.position_name,
          hire_date: d.hire_date,
          work_status: d.work_status,
          missingTypes: [],
        };
        cur.missingTypes.push(`${d.document_type} (${d.status})`);
        byEmp.set(d.employee_id, cur);
      }

      const empRows = Array.from(byEmp.values()).map((r) => ({
        employee_code: r.employee_code,
        full_name: r.full_name,
        department_name: r.department_name,
        work_unit_name: r.work_unit_name,
        position_name: r.position_name,
        hire_date: r.hire_date,
        work_status: r.work_status,
        document_type: `${r.missingTypes.length} loại chưa hoàn thiện`,
        doc_status: 'Chưa hoàn thiện',
        received_date: '',
        confirmed_by: '',
        missing_docs_count: r.missingTypes.length,
        missing_docs_list: r.missingTypes.join('; '),
        notes: '',
      }));

      const byDept = new Map<string, { department_name: string; empCount: number; docCount: number }>();
      for (const r of byEmp.values()) {
        const cur = byDept.get(r.department_name) || { department_name: r.department_name, empCount: 0, docCount: 0 };
        cur.empCount += 1;
        cur.docCount += r.missingTypes.length;
        byDept.set(r.department_name, cur);
      }

      return {
        reportType,
        reportTitle: def.label,
        fileSlug: def.fileSlug,
        groupKey: def.group,
        columns,
        rows: projectRows(empRows, columns),
        summaryTitle: 'Tổng hợp nhân viên chưa hoàn thiện hồ sơ theo phòng ban',
        summaryColumns: [
          { key: 'department_name', label: 'Phòng ban' },
          { key: 'empCount', label: 'Số NV chưa hoàn thiện', format: 'number' },
          { key: 'docCount', label: 'Tổng giấy tờ thiếu/bổ sung', format: 'number' },
        ],
        summaryRows: Array.from(byDept.values()),
        appliedFilters,
        sensitiveRestricted,
      };
    }

    if (reportType === 'doc_received') {
      docs = docs.filter((d) => d.status === 'Đã nhận');
    } else if (reportType === 'doc_missing') {
      docs = docs.filter((d) => d.status === 'Chưa nhận');
    } else if (reportType === 'doc_need_supplement') {
      docs = docs.filter((d) => d.status === 'Cần bổ sung');
    }

    const mapped = docs.map((d) => ({
      employee_code: d.employee_code,
      full_name: d.full_name,
      department_name: d.department_name,
      work_unit_name: d.work_unit_name,
      position_name: d.position_name,
      hire_date: d.hire_date,
      work_status: d.work_status,
      document_type: d.document_type,
      doc_status: d.status,
      received_date: d.received_date || '',
      confirmed_by: d.confirmed_by || '',
      missing_docs_count: d.status === 'Chưa nhận' || d.status === 'Cần bổ sung' ? 1 : 0,
      missing_docs_list: d.status === 'Chưa nhận' || d.status === 'Cần bổ sung' ? d.document_type : '',
      notes: d.notes || '',
    }));

    const byType = new Map<string, number>();
    for (const d of docs) byType.set(d.document_type, (byType.get(d.document_type) || 0) + 1);

    return {
      reportType,
      reportTitle: def.label,
      fileSlug: def.fileSlug,
      groupKey: def.group,
      columns,
      rows: projectRows(mapped, columns),
      summaryTitle: 'Thống kê theo loại hồ sơ giấy',
      summaryColumns: [
        { key: 'document_type', label: 'Loại hồ sơ giấy' },
        { key: 'total', label: 'Số lượng', format: 'number' },
      ],
      summaryRows: Array.from(byType.entries()).map(([document_type, total]) => ({
        document_type,
        total,
      })),
      appliedFilters,
      sensitiveRestricted,
    };
  }

  // -------------------------------------------------------------------------
  // GROUP E: BẢO HIỂM (insurance_*)
  // -------------------------------------------------------------------------
  if (def.group === 'insurance') {
    const insJoinSql =
      engine === 'mssql'
        ? `OUTER APPLY (SELECT TOP 1 i.social_insurance_number, i.start_date AS ins_start_date, i.status AS ins_status, i.notes AS ins_notes
                        FROM dbo.employee_insurances i WHERE i.employee_id = e.id ORDER BY i.id DESC) ins`
        : `LEFT JOIN employee_insurances ins ON ins.id = (
             SELECT i.id FROM employee_insurances i WHERE i.employee_id = e.id ORDER BY i.id DESC LIMIT 1
           )`;
    const insCols =
      engine === 'mssql'
        ? `ins.social_insurance_number, ins.ins_start_date, ins.ins_status, ins.ins_notes`
        : `ins.social_insurance_number, ins.start_date AS ins_start_date, ins.status AS ins_status, ins.notes AS ins_notes`;

    const sqlText = `
      SELECT e.id AS employee_id, e.employee_code, e.full_name, e.gender, e.date_of_birth,
             e.department_id, d.name AS department_name, e.work_unit_id, w.name AS work_unit_name,
             e.position_id, p.name AS position_name, e.hire_date, e.work_status, e.termination_date,
             ${insCols}
      FROM ${prefix}employees e
      INNER JOIN ${prefix}departments d ON d.id = e.department_id
      INNER JOIN ${prefix}work_units w ON w.id = e.work_unit_id
      INNER JOIN ${prefix}positions p ON p.id = e.position_id
      ${insJoinSql}
      WHERE ${whereSql}
      ORDER BY d.name ASC, e.employee_code ASC;
    `;
    const res = await dbQuery<RawInsuranceRow>(sqlText, params);
    let rows = res.rows.map((r) => ({
      ...r,
      effectiveInsStatus: r.ins_status || 'Chưa tham gia',
    }));

    if (reportType === 'ins_participating') {
      rows = rows.filter((r) => r.effectiveInsStatus === 'Đang tham gia');
    } else if (reportType === 'ins_not_participating') {
      rows = rows.filter((r) => r.effectiveInsStatus === 'Chưa tham gia');
    } else if (reportType === 'ins_increase') {
      rows = rows.filter((r) => r.effectiveInsStatus === 'Đang tham gia');
      if (filters.fromDate) rows = rows.filter((r) => (r.ins_start_date || r.hire_date) >= filters.fromDate!);
      if (filters.toDate) rows = rows.filter((r) => (r.ins_start_date || r.hire_date) <= filters.toDate!);
    } else if (reportType === 'ins_decrease') {
      rows = rows.filter(
        (r) =>
          r.effectiveInsStatus === 'Đã chốt sổ' ||
          r.effectiveInsStatus === 'Tạm dừng' ||
          (r.work_status === 'Nghỉ việc' && Boolean(r.social_insurance_number)),
      );
      if (filters.fromDate) rows = rows.filter((r) => (r.termination_date || r.ins_start_date || '') >= filters.fromDate!);
      if (filters.toDate) rows = rows.filter((r) => (r.termination_date || r.ins_start_date || '') <= filters.toDate!);
    }

    if (
      (reportType === 'ins_participating' || reportType === 'ins_not_participating' || reportType === 'ins_by_status') &&
      (filters.fromDate || filters.toDate)
    ) {
      if (filters.fromDate) {
        rows = rows.filter((r) => (r.ins_start_date || r.hire_date) >= filters.fromDate!);
      }
      if (filters.toDate) {
        rows = rows.filter((r) => (r.ins_start_date || r.hire_date) <= filters.toDate!);
      }
    }

    const mapped = rows.map((r) => ({
      employee_code: r.employee_code,
      full_name: r.full_name,
      department_name: r.department_name,
      work_unit_name: r.work_unit_name,
      position_name: r.position_name,
      hire_date: r.hire_date,
      work_status: r.work_status,
      termination_date: r.termination_date || '',
      social_insurance_masked: r.social_insurance_number ? maskIdCard(r.social_insurance_number) : 'Chưa có',
      social_insurance_number: allowSensitive ? r.social_insurance_number || 'Chưa có' : maskIdCard(r.social_insurance_number),
      ins_start_date: r.ins_start_date || '',
      ins_status: r.effectiveInsStatus,
      ins_notes: r.ins_notes || '',
    }));

    const byStatus = new Map<string, number>();
    for (const r of rows) {
      byStatus.set(r.effectiveInsStatus, (byStatus.get(r.effectiveInsStatus) || 0) + 1);
    }

    return {
      reportType,
      reportTitle: def.label,
      fileSlug: def.fileSlug,
      groupKey: def.group,
      columns,
      rows: projectRows(mapped, columns),
      summaryTitle: 'Thống kê BHXH theo trạng thái',
      summaryColumns: [
        { key: 'ins_status', label: 'Trạng thái BHXH' },
        { key: 'total', label: 'Số lượng nhân viên', format: 'number' },
      ],
      summaryRows: Array.from(byStatus.entries()).map(([ins_status, total]) => ({
        ins_status,
        total,
      })),
      appliedFilters,
      sensitiveRestricted,
    };
  }

  // -------------------------------------------------------------------------
  // GROUP F: BIẾN ĐỘNG NHÂN SỰ (movement_*)
  // -------------------------------------------------------------------------
  const movSql = `
    SELECT e.id, e.employee_code, e.full_name, e.gender, e.date_of_birth,
           e.department_id, d.name AS department_name, e.work_unit_id, w.name AS work_unit_name,
           e.position_id, p.name AS position_name, e.hire_date, e.work_status,
           e.termination_date, e.termination_reason
    FROM ${prefix}employees e
    INNER JOIN ${prefix}departments d ON d.id = e.department_id
    INNER JOIN ${prefix}work_units w ON w.id = e.work_unit_id
    INNER JOIN ${prefix}positions p ON p.id = e.position_id
    WHERE ${whereSql}
    ORDER BY e.hire_date DESC, e.employee_code ASC;
  `;
  const movRes = await dbQuery<{
    id: number;
    employee_code: string;
    full_name: string;
    gender: string;
    date_of_birth: string;
    department_id: number;
    department_name: string;
    work_unit_id: number;
    work_unit_name: string;
    position_id: number;
    position_name: string;
    hire_date: string;
    work_status: string;
    termination_date: string | null;
    termination_reason: string | null;
  }>(movSql, params);

  let movEmps = movRes.rows;
  let summaryTitle = 'Tổng hợp biến động nhân sự';
  let summaryColumns: { key: string; label: string; format?: ReportColumnFormat }[] = [];
  let summaryRows: Record<string, unknown>[] = [];

  if (reportType === 'mov_hires_monthly') {
    if (filters.fromDate) movEmps = movEmps.filter((e) => e.hire_date >= filters.fromDate!);
    if (filters.toDate) movEmps = movEmps.filter((e) => e.hire_date <= filters.toDate!);

    const map = new Map<string, number>();
    for (const e of movEmps) {
      const ym = e.hire_date.slice(0, 7);
      map.set(ym, (map.get(ym) || 0) + 1);
    }
    summaryTitle = 'Thống kê nhân viên vào làm theo tháng';
    summaryColumns = [
      { key: 'month', label: 'Tháng' },
      { key: 'hires', label: 'Số nhân viên vào làm', format: 'number' },
    ];
    summaryRows = Array.from(map.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([month, hires]) => ({ month, hires }));
  } else if (reportType === 'mov_resigned_monthly') {
    movEmps = movEmps.filter((e) => e.work_status === 'Nghỉ việc' || Boolean(e.termination_date));
    if (filters.fromDate) movEmps = movEmps.filter((e) => (e.termination_date || '') >= filters.fromDate!);
    if (filters.toDate) movEmps = movEmps.filter((e) => (e.termination_date || '') <= filters.toDate!);

    const map = new Map<string, number>();
    for (const e of movEmps) {
      const ym = (e.termination_date || '').slice(0, 7) || 'Chưa ghi nhận tháng';
      map.set(ym, (map.get(ym) || 0) + 1);
    }
    summaryTitle = 'Thống kê nhân viên nghỉ việc theo tháng';
    summaryColumns = [
      { key: 'month', label: 'Tháng' },
      { key: 'terminations', label: 'Số nhân viên nghỉ việc', format: 'number' },
    ];
    summaryRows = Array.from(map.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([month, terminations]) => ({ month, terminations }));
  } else if (reportType === 'mov_by_department') {
    const map = new Map<string, { department_name: string; hires: number; terminations: number; net: number; current_active: number }>();
    const filteredEvents: typeof movEmps = [];
    for (const e of movEmps) {
      const cur = map.get(e.department_name) || {
        department_name: e.department_name,
        hires: 0,
        terminations: 0,
        net: 0,
        current_active: 0,
      };
      const hireInRange =
        Boolean(e.hire_date) &&
        (!filters.fromDate || e.hire_date >= filters.fromDate) &&
        (!filters.toDate || e.hire_date <= filters.toDate);
      const termInRange =
        Boolean(e.termination_date) &&
        (!filters.fromDate || e.termination_date! >= filters.fromDate) &&
        (!filters.toDate || e.termination_date! <= filters.toDate);

      if (hireInRange) {
        cur.hires += 1;
        cur.net += 1;
      }
      if (termInRange) {
        cur.terminations += 1;
        cur.net -= 1;
      }
      if (e.work_status !== 'Nghỉ việc') cur.current_active += 1;
      map.set(e.department_name, cur);
      if (hireInRange || termInRange || (!filters.fromDate && !filters.toDate)) {
        filteredEvents.push(e);
      }
    }
    movEmps = filteredEvents;
    summaryTitle = 'Tổng hợp biến động nhân sự theo phòng ban';
    summaryColumns = [
      { key: 'department_name', label: 'Phòng ban' },
      { key: 'hires', label: 'Vào làm', format: 'number' },
      { key: 'terminations', label: 'Nghỉ việc', format: 'number' },
      { key: 'net', label: 'Biến động ròng', format: 'number' },
      { key: 'current_active', label: 'Nhân sự hiện có', format: 'number' },
    ];
    summaryRows = Array.from(map.values());
  } else {
    // mov_yearly
    const map = new Map<string, { year: string; hires: number; terminations: number; net: number }>();
    const filteredEvents: typeof movEmps = [];
    for (const e of movEmps) {
      let matched = false;
      if (
        e.hire_date &&
        (!filters.fromDate || e.hire_date >= filters.fromDate) &&
        (!filters.toDate || e.hire_date <= filters.toDate)
      ) {
        const y = e.hire_date.slice(0, 4);
        const cur = map.get(y) || { year: y, hires: 0, terminations: 0, net: 0 };
        cur.hires += 1;
        cur.net += 1;
        map.set(y, cur);
        matched = true;
      }
      if (
        e.termination_date &&
        (!filters.fromDate || e.termination_date >= filters.fromDate) &&
        (!filters.toDate || e.termination_date <= filters.toDate)
      ) {
        const y = e.termination_date.slice(0, 4);
        const cur = map.get(y) || { year: y, hires: 0, terminations: 0, net: 0 };
        cur.terminations += 1;
        cur.net -= 1;
        map.set(y, cur);
        matched = true;
      }
      if (matched) filteredEvents.push(e);
    }
    movEmps = filteredEvents;
    summaryTitle = 'Thống kê biến động nhân sự theo năm';
    summaryColumns = [
      { key: 'year', label: 'Năm' },
      { key: 'hires', label: 'Tuyển mới', format: 'number' },
      { key: 'terminations', label: 'Nghỉ việc', format: 'number' },
      { key: 'net', label: 'Biến động ròng', format: 'number' },
    ];
    summaryRows = Array.from(map.values()).sort((a, b) => b.year.localeCompare(a.year));
  }

  const mappedMov = movEmps.map((e) => ({
    employee_code: e.employee_code,
    full_name: e.full_name,
    gender: e.gender,
    department_name: e.department_name,
    work_unit_name: e.work_unit_name,
    position_name: e.position_name,
    hire_date: e.hire_date,
    hire_month: e.hire_date ? e.hire_date.slice(0, 7) : '',
    termination_date: e.termination_date || '',
    termination_month: e.termination_date ? e.termination_date.slice(0, 7) : '',
    termination_reason: e.termination_reason || '',
    work_status: e.work_status,
    tenure_label: calculateTenureLabel(e.hire_date),
  }));

  return {
    reportType,
    reportTitle: def.label,
    fileSlug: def.fileSlug,
    groupKey: def.group,
    columns,
    rows: projectRows(mappedMov, columns),
    summaryTitle,
    summaryColumns,
    summaryRows,
    appliedFilters,
    sensitiveRestricted,
  };
}

export async function getReportPreview(options: {
  filters: ReportFilterPayload;
  selectedColumns?: string[];
  page?: number;
  pageSize?: number;
  scopeDepartmentId: number | null;
  allowSensitive: boolean;
}): Promise<ReportPreviewResponse> {
  const full = await buildFullReportData({
    filters: options.filters,
    selectedColumns: options.selectedColumns,
    scopeDepartmentId: options.scopeDepartmentId,
    allowSensitive: options.allowSensitive,
  });

  const pageSize = Math.min(50, Math.max(10, Number(options.pageSize || 25)));
  const page = Math.max(1, Number(options.page || 1));
  const startIdx = (page - 1) * pageSize;
  const previewRows = full.rows.slice(startIdx, startIdx + pageSize);

  return {
    reportType: full.reportType,
    reportTitle: full.reportTitle,
    groupKey: full.groupKey,
    totalCount: full.rows.length,
    page,
    pageSize,
    columns: full.columns.map((c) => ({ key: c.key, label: c.label, format: c.format })),
    previewRows,
    summaryTitle: full.summaryTitle,
    summaryColumns: full.summaryColumns,
    summaryRows: full.summaryRows,
    appliedFilters: full.appliedFilters,
    sensitiveRestricted: full.sensitiveRestricted,
  };
}

function populateStyledWorksheet(
  ws: ExcelJS.Worksheet,
  options: {
    reportTitle: string;
    sheetHeading: string;
    periodLabel: string;
    filtersLabel: string;
    totalCount: number;
    generatedBy: string;
    columns: { key: string; label: string; format?: ReportColumnFormat }[];
    rows: Record<string, unknown>[];
  },
) {
  const colCount = Math.max(1, options.columns.length);
  const lastColLetter = ws.getColumn(colCount).letter;

  // Row 1: Company Title
  ws.getCell('A1').value = 'CÔNG TY TUNGYANG — HỆ THỐNG QUẢN LÝ NHÂN SỰ (HRM)';
  ws.mergeCells(`A1:${lastColLetter}1`);
  ws.getRow(1).height = 24;
  ws.getCell('A1').font = { name: 'Times New Roman', bold: true, size: 12, color: { argb: 'FF1E3A8A' } };
  ws.getCell('A1').alignment = { vertical: 'middle', horizontal: 'left' };

  // Row 2: Report Title
  ws.getCell('A2').value = `${options.reportTitle.toUpperCase()} — ${options.sheetHeading}`;
  ws.mergeCells(`A2:${lastColLetter}2`);
  ws.getRow(2).height = 24;
  ws.getCell('A2').font = { name: 'Times New Roman', bold: true, size: 14, color: { argb: 'FF0F172A' } };
  ws.getCell('A2').alignment = { vertical: 'middle', horizontal: 'left' };

  // Row 3: Metadata (date, period, total records)
  const nowStr = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
  ws.getCell('A3').value =
    `Ngày lập báo cáo: ${nowStr}   |   Người lập: ${options.generatedBy}   |   Khoảng thời gian: ${options.periodLabel}   |   Tổng số bản ghi: ${options.totalCount}`;
  ws.mergeCells(`A3:${lastColLetter}3`);
  ws.getRow(3).height = 18;
  ws.getCell('A3').font = { name: 'Times New Roman', italic: true, size: 10, color: { argb: 'FF475569' } };

  // Row 4: Applied Filters
  ws.getCell('A4').value = `Điều kiện lọc: ${options.filtersLabel}`;
  ws.mergeCells(`A4:${lastColLetter}4`);
  ws.getRow(4).height = 18;
  ws.getCell('A4').font = { name: 'Times New Roman', size: 10, color: { argb: 'FF334155' } };

  // Row 5: Blank spacer
  ws.getRow(5).height = 8;

  // Row 6: Header row
  const headerRow = ws.getRow(6);
  headerRow.height = 26;
  options.columns.forEach((col, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = col.label;
    cell.font = { name: 'Times New Roman', bold: true, size: 10.5, color: { argb: 'FF0F172A' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDBEAFE' } };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF94A3B8' } },
      bottom: { style: 'thin', color: { argb: 'FF64748B' } },
      left: { style: 'thin', color: { argb: 'FF94A3B8' } },
      right: { style: 'thin', color: { argb: 'FF94A3B8' } },
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal: col.format === 'number' ? 'right' : 'center',
      wrapText: true,
    };
  });

  // Track max text width per column for auto-fit
  const maxWidths = options.columns.map((c) => c.label.length + 4);

  // Data rows starting at Row 7
  options.rows.forEach((r, rowIdx) => {
    const excelRow = ws.getRow(7 + rowIdx);
    excelRow.height = 20;
    options.columns.forEach((col, colIdx) => {
      const rawVal = r[col.key];
      const cell = excelRow.getCell(colIdx + 1);

      if (col.format === 'number' && rawVal !== null && rawVal !== undefined && rawVal !== '') {
        const num = Number(rawVal);
        if (Number.isFinite(num)) {
          cell.value = num;
          cell.numFmt = '#,##0';
          cell.alignment = { vertical: 'middle', horizontal: 'right' };
          maxWidths[colIdx] = Math.max(maxWidths[colIdx], String(num).length + 3);
        } else {
          cell.value = String(rawVal);
        }
      } else if (col.format === 'date' && rawVal && /^\d{4}-\d{2}-\d{2}/.test(String(rawVal))) {
        const formatted = formatDateVN(rawVal);
        cell.value = formatted;
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        maxWidths[colIdx] = Math.max(maxWidths[colIdx], formatted.length + 3);
      } else {
        const txt = rawVal !== null && rawVal !== undefined && rawVal !== '' ? String(rawVal) : '—';
        cell.value = txt;
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
        maxWidths[colIdx] = Math.max(maxWidths[colIdx], txt.length + 3);
      }

      cell.font = { name: 'Times New Roman', size: 10, color: { argb: 'FF1E293B' } };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };
    });
  });

  // Auto-fit column widths
  options.columns.forEach((_, idx) => {
    ws.getColumn(idx + 1).width = Math.min(48, Math.max(12, maxWidths[idx]));
  });

  // Freeze header row (row 6) & AutoFilter on header row
  ws.views = [{ state: 'frozen', ySplit: 6 }];
  ws.autoFilter = `A6:${lastColLetter}6`;
}

export async function buildReportExcelBuffer(options: {
  filters: ReportFilterPayload;
  selectedColumns?: string[];
  scopeDepartmentId: number | null;
  allowSensitive: boolean;
  generatedBy: string;
}): Promise<{
  buffer: Buffer;
  filename: string;
  reportTitle: string;
  totalCount: number;
  columnCount: number;
  appliedFilters: string[];
}> {
  const full = await buildFullReportData({
    filters: options.filters,
    selectedColumns: options.selectedColumns,
    scopeDepartmentId: options.scopeDepartmentId,
    allowSensitive: options.allowSensitive,
  });

  const periodLabel =
    options.filters.fromDate || options.filters.toDate
      ? `${options.filters.fromDate ? formatDateVN(options.filters.fromDate) : '...'} → ${options.filters.toDate ? formatDateVN(options.filters.toDate) : '...'}`
      : options.filters.hireFromDate || options.filters.hireToDate
        ? `Ngày vào ${options.filters.hireFromDate ? formatDateVN(options.filters.hireFromDate) : '...'} → ${options.filters.hireToDate ? formatDateVN(options.filters.hireToDate) : '...'}`
        : 'Toàn thời gian';

  const filtersLabel =
    full.appliedFilters.length > 0 ? full.appliedFilters.join(' · ') : 'Không áp dụng bộ lọc bổ sung';

  const wb = new ExcelJS.Workbook();
  wb.creator = 'TungYang HRM';
  wb.created = new Date();

  if (full.summaryColumns && full.summaryRows && full.summaryRows.length > 0) {
    const wsSummary = wb.addWorksheet('TongHop');
    populateStyledWorksheet(wsSummary, {
      reportTitle: full.reportTitle,
      sheetHeading: full.summaryTitle || 'BẢNG TỔNG HỢP',
      periodLabel,
      filtersLabel,
      totalCount: full.rows.length,
      generatedBy: options.generatedBy,
      columns: full.summaryColumns,
      rows: full.summaryRows,
    });
  }

  const wsDetail = wb.addWorksheet('ChiTiet');
  populateStyledWorksheet(wsDetail, {
    reportTitle: full.reportTitle,
    sheetHeading: 'DANH SÁCH CHI TIẾT',
    periodLabel,
    filtersLabel,
    totalCount: full.rows.length,
    generatedBy: options.generatedBy,
    columns: full.columns.map((c) => ({ key: c.key, label: c.label, format: c.format })),
    rows: full.rows,
  });

  const out = await wb.xlsx.writeBuffer();
  const dateTag = todayIso();
  const filename = `TungYang_BaoCao_${full.fileSlug}_${dateTag}.xlsx`;

  return {
    buffer: Buffer.from(out),
    filename,
    reportTitle: full.reportTitle,
    totalCount: full.rows.length,
    columnCount: full.columns.length,
    appliedFilters: full.appliedFilters,
  };
}
