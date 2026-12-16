import ExcelJS from 'exceljs';
import { dbInsert, dbQuery, getDbEngine } from './db.ts';
import { calculateTenureLabel, createEmployeeRecord, getCatalogs } from './repository.ts';
import type {
  Department,
  EmployeeImportResult,
  EmployeeImportRowPreview,
  Position,
  WorkUnit,
} from '../types/hrm.ts';

function normalizeKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\(\*\)/g, '')
    .replace(/\*/g, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function makeCodePrefix(prefix: string, name: string, existingCodes: Set<string>): string {
  const slug = normalizeKey(name)
    .toUpperCase()
    .replace(/\s+/g, '')
    .slice(0, 12) || 'AUTO';
  let candidate = `${prefix}-${slug}`;
  let idx = 2;
  while (existingCodes.has(candidate)) {
    candidate = `${prefix}-${slug.slice(0, 9)}${idx}`;
    idx += 1;
  }
  existingCodes.add(candidate);
  return candidate;
}

function cellToString(val: ExcelJS.CellValue, numFmt?: string): string {
  if (val === null || val === undefined) return '';
  if (val instanceof Date) {
    const y = val.getUTCFullYear();
    const m = String(val.getUTCMonth() + 1).padStart(2, '0');
    const d = String(val.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  if (typeof val === 'string') return val.trim();
  if (typeof val === 'number') {
    if (Number.isInteger(val) && numFmt && /^0+$/.test(numFmt.trim())) {
      return String(val).padStart(numFmt.trim().length, '0');
    }
    return String(val).trim();
  }
  if (typeof val === 'boolean') return String(val).trim();
  if (typeof val === 'object') {
    if ('richText' in val && Array.isArray(val.richText)) {
      return val.richText.map((r) => r.text ?? '').join('').trim();
    }
    if ('text' in val && typeof val.text === 'string') {
      return val.text.trim();
    }
    if ('result' in val && val.result !== undefined && val.result !== null) {
      return cellToString(val.result as ExcelJS.CellValue, numFmt);
    }
  }
  return '';
}

function validateCalendarDate(year: number, month: number, day: number): string | null {
  if (year < 1940 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function parseExcelDate(val: ExcelJS.CellValue): string | null {
  if (val === null || val === undefined || val === '') return null;

  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getUTCFullYear();
    const m = String(val.getUTCMonth() + 1).padStart(2, '0');
    const d = String(val.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  if (typeof val === 'number' && Number.isFinite(val) && val > 1000 && val < 100000) {
    const utcMs = Date.UTC(1899, 11, 30) + Math.round(val) * 86400000;
    const d = new Date(utcMs);
    if (!Number.isNaN(d.getTime())) {
      const y = d.getUTCFullYear();
      const m = String(d.getUTCMonth() + 1).padStart(2, '0');
      const day = String(d.getUTCDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    }
  }

  if (typeof val === 'object' && val !== null && 'result' in val && val.result !== undefined) {
    return parseExcelDate(val.result as ExcelJS.CellValue);
  }

  const str = cellToString(val);
  if (!str) return null;

  const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(str);
  if (isoMatch) {
    return validateCalendarDate(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]));
  }

  const dmyMatch = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(str);
  if (dmyMatch) {
    return validateCalendarDate(Number(dmyMatch[3]), Number(dmyMatch[2]), Number(dmyMatch[1]));
  }

  return null;
}

function buildDateFromParts(
  dayVal: ExcelJS.CellValue,
  monthVal: ExcelJS.CellValue,
  yearVal: ExcelJS.CellValue,
): string | null {
  const d = Number(cellToString(dayVal));
  const m = Number(cellToString(monthVal));
  const y = Number(cellToString(yearVal));
  if (!Number.isInteger(d) || !Number.isInteger(m) || !Number.isInteger(y)) return null;
  return validateCalendarDate(y, m, d);
}

function normalizeGender(raw: string): 'Nam' | 'Nữ' | 'Khác' | null {
  const k = normalizeKey(raw);
  if (k === 'nam' || k === 'male' || k === 'm') return 'Nam';
  if (k === 'nu' || k === 'female' || k === 'f') return 'Nữ';
  if (k === 'khac' || k === 'other') return 'Khác';
  return null;
}

function normalizeWorkStatus(
  raw: string,
): 'Đang làm việc' | 'Thử việc' | 'Tạm nghỉ' | 'Nghỉ việc' | null {
  const k = normalizeKey(raw);
  if (!k || k === 'dang lam viec' || k === 'chinh thuc') return 'Đang làm việc';
  if (k === 'thu viec') return 'Thử việc';
  if (k === 'tam nghi') return 'Tạm nghỉ';
  if (k === 'nghi viec' || k === 'da nghi viec') return 'Nghỉ việc';
  return null;
}

function formatGradePair(a: number, b: number): string {
  // Vietnamese general education grades (e.g. 9/12, 10/12, 11/12, 12/12, 10/10)
  // always have grade <= system denominator (10 or 12), which avoids dd/mm vs mm/dd locale ambiguity.
  if (a >= 1 && b >= 1 && a <= 12 && b <= 12) {
    const low = Math.min(a, b);
    const high = Math.max(a, b);
    return `${low}/${high}`;
  }
  return `${a}/${b}`;
}

function parseEducationLevel(cell?: ExcelJS.Cell): string | null {
  if (!cell || cell.value === null || cell.value === undefined) return null;

  const unwrap = (val: ExcelJS.CellValue): string | null => {
    if (val === null || val === undefined) return null;
    if (val instanceof Date && !Number.isNaN(val.getTime())) {
      const m = val.getUTCMonth() + 1;
      const d = val.getUTCDate();
      return formatGradePair(d, m);
    }
    if (typeof val === 'number' && Number.isFinite(val) && val > 1000 && val < 100000) {
      const dt = new Date(Date.UTC(1899, 11, 30) + Math.round(val) * 86400000);
      if (!Number.isNaN(dt.getTime())) {
        return formatGradePair(dt.getUTCDate(), dt.getUTCMonth() + 1);
      }
    }
    if (typeof val === 'object' && 'result' in val && val.result !== undefined && val.result !== null) {
      return unwrap(val.result as ExcelJS.CellValue);
    }
    const s = cellToString(val, cell.numFmt);
    if (!s) return null;
    const isoDate = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
    if (isoDate) {
      return formatGradePair(Number(isoDate[3]), Number(isoDate[2]));
    }
    const dmyDate = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(s);
    if (dmyDate) {
      return formatGradePair(Number(dmyDate[1]), Number(dmyDate[2]));
    }
    return s;
  };

  return unwrap(cell.value);
}

type FieldKey =
  | 'stt'
  | 'employee_code'
  | 'full_name'
  | 'department'
  | 'work_unit'
  | 'position'
  | 'job_position'
  | 'gender'
  | 'marital_status'
  | 'date_of_birth'
  | 'ethnicity'
  | 'id_card_number'
  | 'id_card_issue_date'
  | 'id_card_issue_place'
  | 'hometown'
  | 'education_level'
  | 'professional_level'
  | 'major'
  | 'school_name'
  | 'phone'
  | 'email'
  | 'hire_day'
  | 'hire_month'
  | 'hire_year'
  | 'hire_date'
  | 'term_day'
  | 'term_month'
  | 'term_year'
  | 'termination_date'
  | 'tenure_ignored'
  | 'work_status'
  | 'termination_reason'
  | 'contract_type'
  | 'contract_end_date'
  | 'contract_days_ignored'
  | 'employee_type'
  | 'probation_end_date'
  | 'place_of_birth'
  | 'nationality'
  | 'permanent_address'
  | 'current_address'
  | 'direct_manager_name';

const HEADER_ALIASES: Record<string, FieldKey> = {
  stt: 'stt',
  'ma nhan vien': 'employee_code',
  'ma nv': 'employee_code',
  employee_code: 'employee_code',
  'employee code': 'employee_code',
  'ho va ten': 'full_name',
  'ho ten': 'full_name',
  full_name: 'full_name',
  'full name': 'full_name',
  phong: 'department',
  'phong ban': 'department',
  'ma phong ban': 'department',
  department: 'department',
  'bo phan': 'work_unit',
  'ma bo phan': 'work_unit',
  work_unit: 'work_unit',
  'work unit': 'work_unit',
  'chuc vu': 'position',
  position: 'position',
  'vi tri cong viec': 'job_position',
  job_position: 'job_position',
  'job position': 'job_position',
  'gioi tinh': 'gender',
  gender: 'gender',
  'tinh trang hon nhan': 'marital_status',
  'hon nhan': 'marital_status',
  'ngay sinh': 'date_of_birth',
  date_of_birth: 'date_of_birth',
  'date of birth': 'date_of_birth',
  'dan toc': 'ethnicity',
  ethnicity: 'ethnicity',
  'so cmtnd': 'id_card_number',
  cmtnd: 'id_card_number',
  'so cmnd': 'id_card_number',
  'so cccd': 'id_card_number',
  cccd: 'id_card_number',
  'cmnd cccd': 'id_card_number',
  id_card_number: 'id_card_number',
  'id card number': 'id_card_number',
  'ngay cap': 'id_card_issue_date',
  'ngay cap cccd': 'id_card_issue_date',
  'ngay cap cmtnd': 'id_card_issue_date',
  'noi cap': 'id_card_issue_place',
  'noi cap cccd': 'id_card_issue_place',
  'noi cap cmtnd': 'id_card_issue_place',
  'que quan': 'hometown',
  hometown: 'hometown',
  'trinh do van hoa': 'education_level',
  education_level: 'education_level',
  'trinh do chuyen mon': 'professional_level',
  professional_level: 'professional_level',
  'chuyen nganh': 'major',
  major: 'major',
  'ten truong': 'school_name',
  school_name: 'school_name',
  'so dien thoai': 'phone',
  'dien thoai': 'phone',
  sdt: 'phone',
  phone: 'phone',
  email: 'email',
  'ngay vao': 'hire_day',
  'thang vao': 'hire_month',
  'nam vao': 'hire_year',
  'thoi gian vao': 'hire_date',
  'ngay vao lam': 'hire_date',
  hire_date: 'hire_date',
  'hire date': 'hire_date',
  'ngay nghi': 'term_day',
  'thang nghi': 'term_month',
  'nam nghi': 'term_year',
  'ngay nghi viec': 'termination_date',
  'tham nien': 'tenure_ignored',
  'trang thai lam viec': 'work_status',
  'trang thai': 'work_status',
  work_status: 'work_status',
  'work status': 'work_status',
  'ly do nghi viec': 'termination_reason',
  'loai hop dong': 'contract_type',
  'ngay het han hop dong': 'contract_end_date',
  'dem so ngay het han': 'contract_days_ignored',
  'loai nhan vien': 'employee_type',
  'ngay ket thuc thu viec': 'probation_end_date',
  'noi sinh': 'place_of_birth',
  'quoc tich': 'nationality',
  'dia chi thuong tru': 'permanent_address',
  'thuong tru': 'permanent_address',
  'cho o hien nay': 'current_address',
  'dia chi hien nay': 'current_address',
  'quan ly truc tiep': 'direct_manager_name',
};

export async function buildEmployeeImportTemplateBuffer(): Promise<Buffer> {
  const catalogs = await getCatalogs();
  const activeDepts = catalogs.departments.filter((d) => d.is_active);
  const activeUnits = catalogs.workUnits.filter((w) => w.is_active);
  const activePositions = catalogs.positions.filter((p) => p.is_active);

  const wb = new ExcelJS.Workbook();
  wb.creator = 'TungYang HRM';
  wb.created = new Date();

  const ws = wb.addWorksheet('NhapNhanVien', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  const templateCols: { header: string; key: string; width: number; isText?: boolean }[] = [
    { header: 'STT', key: 'stt', width: 7 },
    { header: 'MÃ NV', key: 'employee_code', width: 14, isText: true },
    { header: 'Họ tên', key: 'full_name', width: 24 },
    { header: 'Phòng', key: 'department', width: 22 },
    { header: 'Vị trí công việc', key: 'job_position', width: 20 },
    { header: 'Giới tính', key: 'gender', width: 11 },
    { header: 'Tình trạng hôn nhân', key: 'marital_status', width: 18 },
    { header: 'Ngày sinh', key: 'date_of_birth', width: 14, isText: true },
    { header: 'Dân tộc', key: 'ethnicity', width: 12 },
    { header: 'Số CMTND', key: 'id_card_number', width: 16, isText: true },
    { header: 'Ngày cấp', key: 'id_card_issue_date', width: 14, isText: true },
    { header: 'Nơi cấp', key: 'id_card_issue_place', width: 32 },
    { header: 'Quê Quán', key: 'hometown', width: 30 },
    { header: 'Trình độ văn hóa', key: 'education_level', width: 16, isText: true },
    { header: 'Trình độ chuyên môn', key: 'professional_level', width: 18 },
    { header: 'Chuyên Ngành', key: 'major', width: 18 },
    { header: 'Tên trường', key: 'school_name', width: 24 },
    { header: 'Số điện thoại', key: 'phone', width: 15, isText: true },
    { header: 'Ngày vào', key: 'hire_day', width: 10 },
    { header: 'Tháng vào', key: 'hire_month', width: 11 },
    { header: 'Năm vào', key: 'hire_year', width: 10 },
    { header: 'Thời gian vào', key: 'hire_date', width: 15, isText: true },
    { header: 'Ngày nghỉ', key: 'term_day', width: 10 },
    { header: 'Tháng nghỉ', key: 'term_month', width: 11 },
    { header: 'Năm nghỉ', key: 'term_year', width: 10 },
    { header: 'Ngày nghỉ việc', key: 'termination_date', width: 15, isText: true },
    { header: 'Thâm niên', key: 'tenure', width: 16 },
    { header: 'Trạng thái làm việc', key: 'work_status', width: 18 },
    { header: 'Lý do nghỉ việc', key: 'termination_reason', width: 22 },
    { header: 'Loại hợp đồng', key: 'contract_type', width: 18 },
    { header: 'Ngày hết hạn hợp đồng', key: 'contract_end_date', width: 20, isText: true },
    { header: 'Đếm số ngày hết hạn', key: 'contract_days', width: 18 },
  ];

  ws.columns = templateCols.map((c) => ({
    header: c.header,
    key: c.key,
    width: c.width,
  }));

  const headerRow = ws.getRow(1);
  headerRow.height = 30;
  headerRow.eachCell((cell) => {
    cell.font = { name: 'Times New Roman', bold: true, color: { argb: 'FF0F172A' }, size: 11 };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFDBEAFE' },
    };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF94A3B8' } },
      bottom: { style: 'thin', color: { argb: 'FF94A3B8' } },
      left: { style: 'thin', color: { argb: 'FF94A3B8' } },
      right: { style: 'thin', color: { argb: 'FF94A3B8' } },
    };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  });

  templateCols.forEach((col, index) => {
    const column = ws.getColumn(index + 1);
    column.font = { name: 'Times New Roman', size: 11 };
    if (col.isText) {
      column.numFmt = '@';
    }
  });
  headerRow.eachCell((cell) => {
    cell.font = { name: 'Times New Roman', bold: true, color: { argb: 'FF0F172A' }, size: 11 };
  });

  const guide = wb.addWorksheet('HuongDan_DanhMuc');
  guide.columns = [
    { header: 'Mục hướng dẫn', key: 'col1', width: 34 },
    { header: 'Quy ước & Danh mục hệ thống', key: 'col2', width: 58 },
  ];
  guide.getRow(1).font = { name: 'Times New Roman', bold: true, size: 11 };

  const instructions: [string, string][] = [
    ['1. Cột bắt buộc', 'MÃ NV, Họ tên, Phòng, Giới tính, Ngày sinh, Số CMTND, Số điện thoại, Thời gian vào (hoặc Ngày/Tháng/Năm vào).'],
    ['2. Thâm niên & Số ngày hết hạn', 'Cột "Thâm niên" và "Đếm số ngày hết hạn" có thể để trống: hệ thống tự động tính từ Thời gian vào / Ngày hết hạn hợp đồng tới ngày hiện tại.'],
    ['3. Định dạng ngày', 'Hỗ trợ DD/MM/YYYY (vd: 01/07/2015), YYYY-MM-DD hoặc ô Date của Excel.'],
    ['4. Phòng ban & Bộ phận', 'Nếu tên Phòng chưa có trong danh mục hiện tại (vd: "Văn Phòng"), hệ thống sẽ tự động tạo phòng ban/bộ phận tương ứng khi nhập.'],
    ['5. Trạng thái làm việc', 'Đang làm việc | Thử việc | Tạm nghỉ | Nghỉ việc (không phân biệt chữ hoa/thường).'],
    ['', ''],
    ['--- PHÒNG BAN HIỆN CÓ ---', 'Mã | Tên phòng ban'],
    ...activeDepts.map((d): [string, string] => [d.code, d.name]),
    ['', ''],
    ['--- BỘ PHẬN HIỆN CÓ ---', 'Mã | Tên bộ phận (Phòng ban)'],
    ...activeUnits.map((u): [string, string] => [u.code, `${u.name} (${u.department_name || ''})`]),
    ['', ''],
    ['--- CHỨC VỤ HIỆN CÓ ---', 'Mã | Tên chức vụ'],
    ...activePositions.map((p): [string, string] => [p.code, p.name]),
  ];

  instructions.forEach(([c1, c2]) => {
    const row = guide.addRow({ col1: c1, col2: c2 });
    row.font = { name: 'Times New Roman', size: 11 };
  });

  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out);
}

export async function importEmployeesFromExcelBuffer(
  buffer: Buffer,
  actorName: string,
  dryRun: boolean,
): Promise<EmployeeImportResult> {
  const wb = new ExcelJS.Workbook();
  const arrayBuffer = buffer.buffer.slice(
    buffer.byteOffset,
    buffer.byteOffset + buffer.byteLength,
  ) as ArrayBuffer;
  await wb.xlsx.load(arrayBuffer);

  const ws =
    wb.getWorksheet('NhapNhanVien') ||
    wb.worksheets.find((s) => s.name !== 'HuongDan_DanhMuc') ||
    wb.worksheets[0];

  if (!ws) {
    throw new Error('Không tìm thấy sheet dữ liệu trong file Excel.');
  }

  // Locate header row within rows 1..5
  let headerRowNumber = 1;
  const colToField = new Map<number, FieldKey>();
  for (let candidateRow = 1; candidateRow <= Math.min(5, ws.rowCount); candidateRow++) {
    const row = ws.getRow(candidateRow);
    const candidateMap = new Map<number, FieldKey>();
    row.eachCell((cell, colNumber) => {
      const normalized = normalizeKey(cellToString(cell.value));
      const matched = HEADER_ALIASES[normalized];
      if (matched) {
        candidateMap.set(colNumber, matched);
      }
    });
    const fields = new Set(candidateMap.values());
    if (fields.has('employee_code') && fields.has('full_name')) {
      headerRowNumber = candidateRow;
      for (const [k, v] of candidateMap.entries()) {
        colToField.set(k, v);
      }
      break;
    }
  }

  if (!Array.from(colToField.values()).includes('employee_code')) {
    throw new Error(
      'Không nhận diện được dòng tiêu đề hợp lệ (cần có cột "MÃ NV" / "Mã nhân viên" và "Họ tên").',
    );
  }

  const catalogs = await getCatalogs();
  const activeDepts: Department[] = [...catalogs.departments.filter((d) => d.is_active)];
  const activeUnits: WorkUnit[] = [...catalogs.workUnits.filter((w) => w.is_active)];
  const activePositions: Position[] = [...catalogs.positions.filter((p) => p.is_active)];

  const engine = getDbEngine();
  const prefix = engine === 'mssql' ? 'dbo.' : '';
  const existingRes = await dbQuery<{ code: string }>(
    `SELECT UPPER(employee_code) AS code FROM ${prefix}employees;`,
  );
  const existingCodes = new Set(existingRes.rows.map((r) => r.code.trim().toUpperCase()));
  const seenCodesInFile = new Set<string>();

  const existingDeptCodes = new Set(catalogs.departments.map((d) => d.code.trim().toUpperCase()));
  const existingUnitCodes = new Set(catalogs.workUnits.map((w) => w.code.trim().toUpperCase()));
  const existingPosCodes = new Set(catalogs.positions.map((p) => p.code.trim().toUpperCase()));

  const deptByCode = new Map(activeDepts.map((d) => [d.code.trim().toUpperCase(), d]));
  const deptByName = new Map(activeDepts.map((d) => [normalizeKey(d.name), d]));
  const unitByCode = new Map(activeUnits.map((u) => [u.code.trim().toUpperCase(), u]));
  const posByCode = new Map(activePositions.map((p) => [p.code.trim().toUpperCase(), p]));
  const posByName = new Map(activePositions.map((p) => [normalizeKey(p.name), p]));

  const defaultPosition =
    activePositions.find((p) => normalizeKey(p.name) === 'nhan vien') ||
    activePositions[activePositions.length - 1] ||
    null;

  interface ParsedRowCandidate {
    rowNumber: number;
    employee_code: string;
    full_name: string;
    gender: 'Nam' | 'Nữ' | 'Khác';
    date_of_birth: string;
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
    phone: string;
    email: string | null;
    marital_status: string | null;
    hire_date: string;
    deptRaw: string;
    unitRaw: string;
    posRaw: string;
    matchedDept: Department | null;
    matchedUnit: WorkUnit | null;
    matchedPos: Position | null;
    job_position: string | null;
    direct_manager_name: string | null;
    employee_type: string;
    work_status: 'Đang làm việc' | 'Thử việc' | 'Tạm nghỉ' | 'Nghỉ việc';
    probation_end_date: string | null;
    termination_date: string | null;
    termination_reason: string | null;
    contract_type: string | null;
    contract_end_date: string | null;
  }

  const previewRows: EmployeeImportRowPreview[] = [];
  const errors: EmployeeImportResult['errors'] = [];
  const validCandidates: ParsedRowCandidate[] = [];

  const maxRow = Math.min(ws.rowCount, headerRowNumber + 1000);
  if (ws.rowCount - headerRowNumber > 1000) {
    throw new Error('File Excel vượt quá giới hạn tối đa 1.000 dòng mỗi lần nhập.');
  }

  for (let rowNum = headerRowNumber + 1; rowNum <= maxRow; rowNum++) {
    const row = ws.getRow(rowNum);
    const rawCells: Partial<Record<FieldKey, ExcelJS.Cell>> = {};
    let hasAnyDataCell = false;

    for (const [colNumber, field] of colToField.entries()) {
      const cell = row.getCell(colNumber);
      rawCells[field] = cell;
      if (field !== 'stt' && cellToString(cell.value, cell.numFmt) !== '') {
        hasAnyDataCell = true;
      }
    }

    if (!hasAnyDataCell) continue;

    const str = (k: FieldKey) => {
      const cell = rawCells[k];
      return cell ? cellToString(cell.value, cell.numFmt) : '';
    };
    const cellVal = (k: FieldKey): ExcelJS.CellValue => rawCells[k]?.value ?? null;

    const employeeCode = str('employee_code').toUpperCase();
    const fullName = str('full_name');
    const genderRaw = str('gender');
    const dobParsed = parseExcelDate(cellVal('date_of_birth'));
    const idCard = str('id_card_number');
    const phone = str('phone');
    const email = str('email') || null;
    const deptRaw = str('department');
    const unitRaw = str('work_unit');
    const posRaw = str('position');
    const jobPos = str('job_position') || null;

    const hireParsed =
      parseExcelDate(cellVal('hire_date')) ||
      buildDateFromParts(cellVal('hire_day'), cellVal('hire_month'), cellVal('hire_year'));

    const terminationParsed =
      parseExcelDate(cellVal('termination_date')) ||
      buildDateFromParts(cellVal('term_day'), cellVal('term_month'), cellVal('term_year'));

    const statusRaw = str('work_status');
    const empTypeRaw = str('employee_type');
    const probEndParsed = parseExcelDate(cellVal('probation_end_date'));
    const issueDateParsed = parseExcelDate(cellVal('id_card_issue_date'));
    const contractType = str('contract_type') || null;
    const contractEndParsed = parseExcelDate(cellVal('contract_end_date'));

    const rowErrors: string[] = [];

    if (!employeeCode) {
      rowErrors.push('Thiếu Mã nhân viên');
    } else if (existingCodes.has(employeeCode)) {
      rowErrors.push(`Mã nhân viên "${employeeCode}" đã tồn tại trong CSDL`);
    } else if (seenCodesInFile.has(employeeCode)) {
      rowErrors.push(`Mã nhân viên "${employeeCode}" bị trùng trong file Excel`);
    }

    if (!fullName) rowErrors.push('Thiếu Họ và tên');

    const gender = normalizeGender(genderRaw);
    if (!gender) rowErrors.push(`Giới tính không hợp lệ ("${genderRaw || 'trống'}")`);

    if (!dobParsed) rowErrors.push('Ngày sinh không hợp lệ hoặc bị trống');
    if (!idCard) rowErrors.push('Thiếu Số CMTND/CCCD');
    if (!phone) rowErrors.push('Thiếu Số điện thoại');
    if (!hireParsed) rowErrors.push('Thời gian vào làm không hợp lệ hoặc bị trống');

    let workStatus = normalizeWorkStatus(statusRaw);
    if (!workStatus) rowErrors.push(`Trạng thái làm việc không hợp lệ ("${statusRaw}")`);
    if (terminationParsed && workStatus && workStatus !== 'Nghỉ việc') {
      workStatus = 'Nghỉ việc';
    }

    // Resolve Department & Work Unit flexibly
    let matchedDept =
      deptByCode.get(deptRaw.toUpperCase()) || deptByName.get(normalizeKey(deptRaw)) || null;
    let matchedUnit = unitByCode.get(unitRaw.toUpperCase()) || null;

    if (!matchedUnit && unitRaw) {
      const unitKey = normalizeKey(unitRaw);
      const candidates = activeUnits.filter((u) => normalizeKey(u.name) === unitKey);
      if (matchedDept) {
        matchedUnit = candidates.find((u) => u.department_id === matchedDept!.id) || null;
      } else if (candidates.length === 1) {
        matchedUnit = candidates[0];
      }
    }

    // If Phòng value actually matches a work unit (e.g. "Kế toán", "Lò luyện"), resolve both
    if (!matchedDept && deptRaw) {
      const unitMatches = activeUnits.filter(
        (u) => normalizeKey(u.name) === normalizeKey(deptRaw),
      );
      if (unitMatches.length === 1) {
        matchedUnit = matchedUnit || unitMatches[0];
        matchedDept =
          activeDepts.find((d) => d.id === unitMatches[0].department_id) || null;
      }
    }

    if (!matchedDept && matchedUnit) {
      matchedDept = activeDepts.find((d) => d.id === matchedUnit!.department_id) || null;
    }

    if (!deptRaw && !matchedDept) {
      rowErrors.push('Thiếu tên Phòng / Phòng ban');
    }

    if (matchedDept && !matchedUnit && !unitRaw) {
      // Pick unit matching job position if any, else first active unit in the department
      const deptUnits = activeUnits.filter((u) => u.department_id === matchedDept!.id);
      if (jobPos) {
        const jobKey = normalizeKey(jobPos);
        matchedUnit = deptUnits.find((u) => normalizeKey(u.name) === jobKey) || null;
      }
      if (!matchedUnit) {
        matchedUnit = deptUnits[0] || null;
      }
    }

    if (matchedDept && matchedUnit && matchedUnit.department_id !== matchedDept.id) {
      rowErrors.push(`Bộ phận "${matchedUnit.name}" không thuộc phòng "${matchedDept.name}"`);
    }

    // Resolve Position: explicit Chức vụ column -> match Vị trí công việc -> default position
    let matchedPos: Position | null = null;
    if (posRaw) {
      matchedPos =
        posByCode.get(posRaw.toUpperCase()) || posByName.get(normalizeKey(posRaw)) || null;
      if (!matchedPos) {
        rowErrors.push(`Không tìm thấy Chức vụ "${posRaw}"`);
      }
    } else if (jobPos) {
      const jpKey = normalizeKey(jobPos);
      matchedPos =
        posByName.get(jpKey) ||
        activePositions.find((p) => jpKey.includes(normalizeKey(p.name))) ||
        defaultPosition;
    } else {
      matchedPos = defaultPosition;
    }

    if (employeeCode) {
      seenCodesInFile.add(employeeCode);
    }

    const isValid = rowErrors.length === 0;
    const errorMsg = rowErrors.join('; ');
    const tenureLabel = hireParsed ? calculateTenureLabel(hireParsed) : '—';

    previewRows.push({
      rowNumber: rowNum,
      employee_code: employeeCode || '—',
      full_name: fullName || '—',
      gender: gender || genderRaw || '—',
      date_of_birth: dobParsed || str('date_of_birth') || '—',
      phone: phone || '—',
      department_name: matchedDept?.name || deptRaw || '—',
      work_unit_name: matchedUnit?.name || unitRaw || deptRaw || '—',
      position_name: matchedPos?.name || jobPos || posRaw || '—',
      hire_date: hireParsed || str('hire_date') || '—',
      tenure_label: tenureLabel,
      contract_type: contractType,
      work_status: workStatus || statusRaw || '—',
      valid: isValid,
      error: isValid ? undefined : errorMsg,
    });

    if (!isValid) {
      errors.push({
        rowNumber: rowNum,
        employeeCode: employeeCode || '—',
        fullName: fullName || '—',
        message: errorMsg,
      });
    } else {
      const effectiveType =
        empTypeRaw || (workStatus === 'Thử việc' ? 'Thử việc' : 'Chính thức');
      validCandidates.push({
        rowNumber: rowNum,
        employee_code: employeeCode,
        full_name: fullName,
        gender: gender!,
        date_of_birth: dobParsed!,
        place_of_birth: str('place_of_birth') || null,
        nationality: str('nationality') || 'Việt Nam',
        ethnicity: str('ethnicity') || null,
        hometown: str('hometown') || null,
        education_level: parseEducationLevel(rawCells['education_level']),
        professional_level: str('professional_level') || null,
        major: str('major') || null,
        school_name: str('school_name') || null,
        id_card_number: idCard,
        id_card_issue_date: issueDateParsed,
        id_card_issue_place: str('id_card_issue_place') || null,
        permanent_address: str('permanent_address') || str('hometown') || null,
        current_address: str('current_address') || null,
        phone,
        email,
        marital_status: str('marital_status') || null,
        hire_date: hireParsed!,
        deptRaw,
        unitRaw,
        posRaw,
        matchedDept,
        matchedUnit,
        matchedPos,
        job_position: jobPos,
        direct_manager_name: str('direct_manager_name') || null,
        employee_type: effectiveType,
        work_status: workStatus!,
        probation_end_date: probEndParsed,
        termination_date: terminationParsed,
        termination_reason: str('termination_reason') || null,
        contract_type: contractType,
        contract_end_date: contractEndParsed,
      });
    }
  }

  let importedCount = 0;
  if (!dryRun) {
    for (const c of validCandidates) {
      try {
        // Ensure Department exists if Excel introduced a new room/department (e.g. "Văn Phòng")
        let dept =
          c.matchedDept ||
          deptByName.get(normalizeKey(c.deptRaw)) ||
          null;

        if (!dept) {
          const code = makeCodePrefix('PB', c.deptRaw, existingDeptCodes);
          const deptId = await dbInsert(
            'departments',
            ['code', 'name', 'description', 'is_active', 'created_by', 'updated_by'],
            [
              { name: 'code', value: code },
              { name: 'name', value: c.deptRaw.trim() },
              { name: 'description', value: 'Tạo tự động khi nhập danh sách Excel' },
              { name: 'is_active', value: true },
              { name: 'created_by', value: actorName },
              { name: 'updated_by', value: actorName },
            ],
          );
          dept = {
            id: deptId,
            code,
            name: c.deptRaw.trim(),
            description: 'Tạo tự động khi nhập danh sách Excel',
            is_active: true,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          };
          activeDepts.push(dept);
          deptByName.set(normalizeKey(dept.name), dept);
          deptByCode.set(dept.code, dept);
        }

        // Ensure Work Unit exists inside the department
        let unit =
          c.matchedUnit ||
          activeUnits.find(
            (u) =>
              u.department_id === dept!.id &&
              (!c.unitRaw || normalizeKey(u.name) === normalizeKey(c.unitRaw)),
          ) ||
          activeUnits.find((u) => u.department_id === dept!.id) ||
          null;

        if (!unit) {
          const unitName = (c.unitRaw || dept.name).trim();
          const unitCode = makeCodePrefix('BP', unitName, existingUnitCodes);
          const unitId = await dbInsert(
            'work_units',
            ['department_id', 'code', 'name', 'is_active', 'created_by', 'updated_by'],
            [
              { name: 'department_id', value: dept.id },
              { name: 'code', value: unitCode },
              { name: 'name', value: unitName },
              { name: 'is_active', value: true },
              { name: 'created_by', value: actorName },
              { name: 'updated_by', value: actorName },
            ],
          );
          unit = {
            id: unitId,
            department_id: dept.id,
            department_name: dept.name,
            code: unitCode,
            name: unitName,
            is_active: true,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          };
          activeUnits.push(unit);
          unitByCode.set(unit.code, unit);
        }

        // Ensure Position exists
        let pos = c.matchedPos || activePositions[0] || null;
        if (!pos) {
          const posName = (c.posRaw || c.job_position || 'Nhân viên').trim();
          const posCode = makeCodePrefix('CV', posName, existingPosCodes);
          const posId = await dbInsert(
            'positions',
            ['code', 'name', 'job_title', 'level', 'is_active', 'created_by', 'updated_by'],
            [
              { name: 'code', value: posCode },
              { name: 'name', value: posName },
              { name: 'job_title', value: posName },
              { name: 'level', value: 1 },
              { name: 'is_active', value: true },
              { name: 'created_by', value: actorName },
              { name: 'updated_by', value: actorName },
            ],
          );
          pos = {
            id: posId,
            code: posCode,
            name: posName,
            job_title: posName,
            level: 1,
            is_active: true,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          };
          activePositions.push(pos);
          posByName.set(normalizeKey(pos.name), pos);
          posByCode.set(pos.code, pos);
        }

        await createEmployeeRecord(
          {
            employee_code: c.employee_code,
            full_name: c.full_name,
            gender: c.gender,
            date_of_birth: c.date_of_birth,
            place_of_birth: c.place_of_birth,
            nationality: c.nationality,
            ethnicity: c.ethnicity,
            hometown: c.hometown,
            education_level: c.education_level,
            professional_level: c.professional_level,
            major: c.major,
            school_name: c.school_name,
            id_card_number: c.id_card_number,
            id_card_issue_date: c.id_card_issue_date,
            id_card_issue_place: c.id_card_issue_place,
            permanent_address: c.permanent_address,
            current_address: c.current_address,
            phone: c.phone,
            email: c.email,
            marital_status: c.marital_status,
            hire_date: c.hire_date,
            department_id: dept.id,
            work_unit_id: unit.id,
            position_id: pos.id,
            job_position: c.job_position,
            direct_manager_name: c.direct_manager_name,
            employee_type: c.employee_type,
            work_status: c.work_status,
            probation_end_date: c.probation_end_date,
            termination_date: c.termination_date,
            termination_reason: c.termination_reason,
            contract:
              c.contract_type || c.contract_end_date
                ? {
                    contract_type: c.contract_type || 'Hợp đồng lao động',
                    end_date: c.contract_end_date,
                  }
                : null,
          },
          actorName,
        );
        importedCount += 1;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Lỗi ghi dữ liệu vào CSDL';
        errors.push({
          rowNumber: c.rowNumber,
          employeeCode: c.employee_code,
          fullName: c.full_name,
          message: msg,
        });
        const preview = previewRows.find((r) => r.rowNumber === c.rowNumber);
        if (preview) {
          preview.valid = false;
          preview.error = msg;
        }
      }
    }
  }

  return {
    dryRun,
    totalRows: previewRows.length,
    validCount: validCandidates.length,
    importedCount,
    errorCount: errors.length,
    errors,
    previewRows,
  };
}
