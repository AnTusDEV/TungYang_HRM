import ExcelJS from 'exceljs';
import { dbQuery, getDbEngine } from './db.ts';
import { createEmployeeRecord, getCatalogs } from './repository.ts';
import type { EmployeeImportResult, EmployeeImportRowPreview } from '../types/hrm.ts';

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

function cellToString(val: ExcelJS.CellValue): string {
  if (val === null || val === undefined) return '';
  if (val instanceof Date) {
    const y = val.getUTCFullYear();
    const m = String(val.getUTCMonth() + 1).padStart(2, '0');
    const d = String(val.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  if (typeof val === 'string') return val.trim();
  if (typeof val === 'number' || typeof val === 'boolean') return String(val).trim();
  if (typeof val === 'object') {
    if ('richText' in val && Array.isArray(val.richText)) {
      return val.richText.map((r) => r.text ?? '').join('').trim();
    }
    if ('text' in val && typeof val.text === 'string') {
      return val.text.trim();
    }
    if ('result' in val && val.result !== undefined && val.result !== null) {
      return cellToString(val.result as ExcelJS.CellValue);
    }
  }
  return '';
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
    // Excel epoch starts 1899-12-30 in UTC
    const utcMs = Date.UTC(1899, 11, 30) + Math.round(val) * 86400000;
    const d = new Date(utcMs);
    if (!Number.isNaN(d.getTime())) {
      const y = d.getUTCFullYear();
      const m = String(d.getUTCMonth() + 1).padStart(2, '0');
      const day = String(d.getUTCDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    }
  }

  const str = cellToString(val);
  if (!str) return null;

  // YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(str);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    return validateCalendarDate(y, m, day);
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(str);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const m = Number(dmyMatch[2]);
    const y = Number(dmyMatch[3]);
    return validateCalendarDate(y, m, day);
  }

  return null;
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
  if (k === 'nghi viec') return 'Nghỉ việc';
  return null;
}

type FieldKey =
  | 'employee_code'
  | 'full_name'
  | 'gender'
  | 'date_of_birth'
  | 'id_card_number'
  | 'phone'
  | 'email'
  | 'department'
  | 'work_unit'
  | 'position'
  | 'job_position'
  | 'hire_date'
  | 'employee_type'
  | 'work_status'
  | 'probation_end_date'
  | 'place_of_birth'
  | 'nationality'
  | 'id_card_issue_date'
  | 'id_card_issue_place'
  | 'permanent_address'
  | 'current_address'
  | 'marital_status'
  | 'direct_manager_name';

const HEADER_ALIASES: Record<string, FieldKey> = {
  'ma nhan vien': 'employee_code',
  'ma nv': 'employee_code',
  'employee code': 'employee_code',
  'employee_code': 'employee_code',
  'ho va ten': 'full_name',
  'ho ten': 'full_name',
  'full name': 'full_name',
  'full_name': 'full_name',
  'gioi tinh': 'gender',
  'gender': 'gender',
  'ngay sinh': 'date_of_birth',
  'date of birth': 'date_of_birth',
  'date_of_birth': 'date_of_birth',
  'so cccd': 'id_card_number',
  'cccd': 'id_card_number',
  'cmnd cccd': 'id_card_number',
  'id card number': 'id_card_number',
  'id_card_number': 'id_card_number',
  'so dien thoai': 'phone',
  'dien thoai': 'phone',
  'sdt': 'phone',
  'phone': 'phone',
  'email': 'email',
  'phong ban': 'department',
  'ma phong ban': 'department',
  'department': 'department',
  'bo phan': 'work_unit',
  'ma bo phan': 'work_unit',
  'work unit': 'work_unit',
  'work_unit': 'work_unit',
  'chuc vu': 'position',
  'position': 'position',
  'vi tri cong viec': 'job_position',
  'job position': 'job_position',
  'job_position': 'job_position',
  'ngay vao lam': 'hire_date',
  'hire date': 'hire_date',
  'hire_date': 'hire_date',
  'loai nhan vien': 'employee_type',
  'employee type': 'employee_type',
  'employee_type': 'employee_type',
  'trang thai lam viec': 'work_status',
  'trang thai': 'work_status',
  'work status': 'work_status',
  'work_status': 'work_status',
  'ngay ket thuc thu viec': 'probation_end_date',
  'probation end date': 'probation_end_date',
  'probation_end_date': 'probation_end_date',
  'noi sinh': 'place_of_birth',
  'place of birth': 'place_of_birth',
  'quoc tich': 'nationality',
  'nationality': 'nationality',
  'ngay cap cccd': 'id_card_issue_date',
  'noi cap cccd': 'id_card_issue_place',
  'dia chi thuong tru': 'permanent_address',
  'thuong tru': 'permanent_address',
  'cho o hien nay': 'current_address',
  'dia chi hien nay': 'current_address',
  'tinh trang hon nhan': 'marital_status',
  'hon nhan': 'marital_status',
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

  const templateCols: { header: string; key: FieldKey; width: number; isText?: boolean }[] = [
    { header: 'Mã nhân viên (*)', key: 'employee_code', width: 18, isText: true },
    { header: 'Họ và tên (*)', key: 'full_name', width: 26 },
    { header: 'Giới tính (*)', key: 'gender', width: 14 },
    { header: 'Ngày sinh (*)', key: 'date_of_birth', width: 16, isText: true },
    { header: 'Số CCCD (*)', key: 'id_card_number', width: 18, isText: true },
    { header: 'Số điện thoại (*)', key: 'phone', width: 16, isText: true },
    { header: 'Email', key: 'email', width: 24 },
    { header: 'Phòng ban (*)', key: 'department', width: 26 },
    { header: 'Bộ phận (*)', key: 'work_unit', width: 20 },
    { header: 'Chức vụ (*)', key: 'position', width: 20 },
    { header: 'Vị trí công việc', key: 'job_position', width: 22 },
    { header: 'Ngày vào làm (*)', key: 'hire_date', width: 16, isText: true },
    { header: 'Loại nhân viên', key: 'employee_type', width: 16 },
    { header: 'Trạng thái làm việc (*)', key: 'work_status', width: 22 },
    { header: 'Ngày kết thúc thử việc', key: 'probation_end_date', width: 22, isText: true },
    { header: 'Nơi sinh', key: 'place_of_birth', width: 18 },
    { header: 'Quốc tịch', key: 'nationality', width: 14 },
    { header: 'Ngày cấp CCCD', key: 'id_card_issue_date', width: 16, isText: true },
    { header: 'Nơi cấp CCCD', key: 'id_card_issue_place', width: 24 },
    { header: 'Địa chỉ thường trú', key: 'permanent_address', width: 30 },
    { header: 'Chỗ ở hiện nay', key: 'current_address', width: 30 },
    { header: 'Tình trạng hôn nhân', key: 'marital_status', width: 18 },
    { header: 'Quản lý trực tiếp', key: 'direct_manager_name', width: 22 },
  ];

  ws.columns = templateCols.map((c) => ({
    header: c.header,
    key: c.key,
    width: c.width,
  }));

  const headerRow = ws.getRow(1);
  headerRow.height = 28;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF1E3A8A' },
    };
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
  });

  // Preserve leading zeroes for CCCD, phone, code, and date text columns
  templateCols.forEach((col, index) => {
    if (col.isText) {
      ws.getColumn(index + 1).numFmt = '@';
    }
  });

  // Reference & Instructions Sheet
  const guide = wb.addWorksheet('HuongDan_DanhMuc');
  guide.columns = [
    { header: 'Hướng dẫn nhập liệu', key: 'col1', width: 36 },
    { header: 'Giá trị hợp lệ / Lưu ý', key: 'col2', width: 52 },
  ];
  guide.getRow(1).font = { bold: true };

  const instructions: [string, string][] = [
    ['1. Cột bắt buộc (*)', 'Mã nhân viên, Họ và tên, Giới tính, Ngày sinh, Số CCCD, Số điện thoại, Phòng ban, Bộ phận, Chức vụ, Ngày vào làm, Trạng thái làm việc.'],
    ['2. Định dạng ngày', 'Nhập dạng YYYY-MM-DD (vd: 1995-08-20) hoặc DD/MM/YYYY (vd: 20/08/1995) hoặc ô Date của Excel.'],
    ['3. Số CCCD & Số điện thoại', 'Các cột đã được định dạng Text để không mất số 0 ở đầu.'],
    ['4. Phòng ban / Bộ phận / Chức vụ', 'Có thể nhập Tên hoặc Mã theo đúng danh mục bên dưới.'],
    ['5. Giới tính hợp lệ', 'Nam | Nữ | Khác'],
    ['6. Trạng thái làm việc hợp lệ', 'Đang làm việc | Thử việc | Tạm nghỉ | Nghỉ việc'],
    ['7. Loại nhân viên', 'Chính thức | Thử việc | Thời vụ'],
    ['', ''],
    ['--- DANH MỤC PHÒNG BAN ---', 'Mã phòng ban | Tên phòng ban'],
    ...activeDepts.map((d): [string, string] => [d.code, d.name]),
    ['', ''],
    ['--- DANH MỤC BỘ PHẬN ---', 'Mã bộ phận | Tên bộ phận (Phòng ban)'],
    ...activeUnits.map((u): [string, string] => [
      u.code,
      `${u.name} (${u.department_name || ''})`,
    ]),
    ['', ''],
    ['--- DANH MỤC CHỨC VỤ ---', 'Mã chức vụ | Tên chức vụ'],
    ...activePositions.map((p): [string, string] => [p.code, p.name]),
  ];

  instructions.forEach(([c1, c2]) => guide.addRow({ col1: c1, col2: c2 }));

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

  // Read header row (row 1)
  const headerRow = ws.getRow(1);
  const colToField = new Map<number, FieldKey>();
  headerRow.eachCell((cell, colNumber) => {
    const normalized = normalizeKey(cellToString(cell.value));
    const matched = HEADER_ALIASES[normalized];
    if (matched) {
      colToField.set(colNumber, matched);
    }
  });

  if (!Array.from(colToField.values()).includes('employee_code')) {
    throw new Error(
      'Không nhận diện được cột tiêu đề hợp lệ (thiếu cột "Mã nhân viên"). Vui lòng dùng file mẫu của hệ thống.',
    );
  }

  const catalogs = await getCatalogs();
  const activeDepts = catalogs.departments.filter((d) => d.is_active);
  const activeUnits = catalogs.workUnits.filter((w) => w.is_active);
  const activePositions = catalogs.positions.filter((p) => p.is_active);

  const engine = getDbEngine();
  const prefix = engine === 'mssql' ? 'dbo.' : '';
  const existingRes = await dbQuery<{ code: string }>(
    `SELECT UPPER(employee_code) AS code FROM ${prefix}employees;`,
  );
  const existingCodes = new Set(existingRes.rows.map((r) => r.code.trim().toUpperCase()));
  const seenCodesInFile = new Set<string>();

  const deptByCode = new Map(activeDepts.map((d) => [d.code.trim().toUpperCase(), d]));
  const deptByName = new Map(activeDepts.map((d) => [normalizeKey(d.name), d]));
  const unitByCode = new Map(activeUnits.map((u) => [u.code.trim().toUpperCase(), u]));
  const posByCode = new Map(activePositions.map((p) => [p.code.trim().toUpperCase(), p]));
  const posByName = new Map(activePositions.map((p) => [normalizeKey(p.name), p]));

  interface ParsedValidPayload {
    rowNumber: number;
    employee_code: string;
    full_name: string;
    gender: 'Nam' | 'Nữ' | 'Khác';
    date_of_birth: string;
    place_of_birth: string | null;
    nationality: string;
    id_card_number: string;
    id_card_issue_date: string | null;
    id_card_issue_place: string | null;
    permanent_address: string | null;
    current_address: string | null;
    phone: string;
    email: string | null;
    marital_status: string | null;
    hire_date: string;
    department_id: number;
    work_unit_id: number;
    position_id: number;
    job_position: string | null;
    direct_manager_name: string | null;
    employee_type: string;
    work_status: 'Đang làm việc' | 'Thử việc' | 'Tạm nghỉ' | 'Nghỉ việc';
    probation_end_date: string | null;
  }

  const previewRows: EmployeeImportRowPreview[] = [];
  const errors: EmployeeImportResult['errors'] = [];
  const validPayloads: ParsedValidPayload[] = [];

  const maxRow = Math.min(ws.rowCount, 1001);
  if (ws.rowCount > 1001) {
    throw new Error('File Excel vượt quá giới hạn tối đa 1.000 dòng mỗi lần nhập.');
  }

  for (let rowNum = 2; rowNum <= maxRow; rowNum++) {
    const row = ws.getRow(rowNum);
    const rawValues: Partial<Record<FieldKey, ExcelJS.CellValue>> = {};
    let hasAnyContent = false;

    for (const [colNumber, field] of colToField.entries()) {
      const val = row.getCell(colNumber).value;
      rawValues[field] = val;
      if (cellToString(val) !== '') {
        hasAnyContent = true;
      }
    }

    if (!hasAnyContent) continue;

    const str = (k: FieldKey) => cellToString(rawValues[k]);

    const employeeCode = str('employee_code').toUpperCase();
    const fullName = str('full_name');
    const genderRaw = str('gender');
    const dobParsed = parseExcelDate(rawValues.date_of_birth);
    const idCard = str('id_card_number');
    const phone = str('phone');
    const email = str('email') || null;
    const deptRaw = str('department');
    const unitRaw = str('work_unit');
    const posRaw = str('position');
    const jobPos = str('job_position') || null;
    const hireParsed = parseExcelDate(rawValues.hire_date);
    const statusRaw = str('work_status');
    const empTypeRaw = str('employee_type');
    const probEndParsed = parseExcelDate(rawValues.probation_end_date);
    const issueDateParsed = parseExcelDate(rawValues.id_card_issue_date);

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
    if (!idCard) rowErrors.push('Thiếu Số CCCD');
    if (!phone) rowErrors.push('Thiếu Số điện thoại');
    if (!hireParsed) rowErrors.push('Ngày vào làm không hợp lệ hoặc bị trống');

    const workStatus = normalizeWorkStatus(statusRaw);
    if (!workStatus) rowErrors.push(`Trạng thái làm việc không hợp lệ ("${statusRaw}")`);

    // Resolve Department & Work Unit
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

    if (!matchedDept && matchedUnit) {
      matchedDept = activeDepts.find((d) => d.id === matchedUnit!.department_id) || null;
    }

    if (!matchedDept) {
      rowErrors.push(`Không tìm thấy Phòng ban "${deptRaw || 'trống'}"`);
    }
    if (!matchedUnit) {
      rowErrors.push(`Không tìm thấy Bộ phận "${unitRaw || 'trống'}"`);
    } else if (matchedDept && matchedUnit.department_id !== matchedDept.id) {
      rowErrors.push(`Bộ phận "${matchedUnit.name}" không thuộc phòng ban "${matchedDept.name}"`);
    }

    const matchedPos =
      posByCode.get(posRaw.toUpperCase()) || posByName.get(normalizeKey(posRaw)) || null;
    if (!matchedPos) {
      rowErrors.push(`Không tìm thấy Chức vụ "${posRaw || 'trống'}"`);
    }

    if (employeeCode) {
      seenCodesInFile.add(employeeCode);
    }

    const isValid = rowErrors.length === 0;
    const errorMsg = rowErrors.join('; ');

    previewRows.push({
      rowNumber: rowNum,
      employee_code: employeeCode || '—',
      full_name: fullName || '—',
      gender: gender || genderRaw || '—',
      date_of_birth: dobParsed || str('date_of_birth') || '—',
      phone: phone || '—',
      department_name: matchedDept?.name || deptRaw || '—',
      work_unit_name: matchedUnit?.name || unitRaw || '—',
      position_name: matchedPos?.name || posRaw || '—',
      hire_date: hireParsed || str('hire_date') || '—',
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
      validPayloads.push({
        rowNumber: rowNum,
        employee_code: employeeCode,
        full_name: fullName,
        gender: gender!,
        date_of_birth: dobParsed!,
        place_of_birth: str('place_of_birth') || null,
        nationality: str('nationality') || 'Việt Nam',
        id_card_number: idCard,
        id_card_issue_date: issueDateParsed,
        id_card_issue_place: str('id_card_issue_place') || null,
        permanent_address: str('permanent_address') || null,
        current_address: str('current_address') || null,
        phone,
        email,
        marital_status: str('marital_status') || null,
        hire_date: hireParsed!,
        department_id: matchedDept!.id,
        work_unit_id: matchedUnit!.id,
        position_id: matchedPos!.id,
        job_position: jobPos,
        direct_manager_name: str('direct_manager_name') || null,
        employee_type: effectiveType,
        work_status: workStatus!,
        probation_end_date: probEndParsed,
      });
    }
  }

  let importedCount = 0;
  if (!dryRun) {
    for (const payload of validPayloads) {
      try {
        await createEmployeeRecord(payload, actorName);
        importedCount += 1;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Lỗi ghi dữ liệu vào CSDL';
        errors.push({
          rowNumber: payload.rowNumber,
          employeeCode: payload.employee_code,
          fullName: payload.full_name,
          message: msg,
        });
        const preview = previewRows.find((r) => r.rowNumber === payload.rowNumber);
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
    validCount: validPayloads.length,
    importedCount,
    errorCount: errors.length,
    errors,
    previewRows,
  };
}
