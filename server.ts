import 'dotenv/config';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import ExcelJS from 'exceljs';
import { dbInsert, dbQuery, getDbConnectionInfo, getDbEngine } from './src/server/db.ts';
import {
  buildEmployeeImportTemplateBuffer,
  importEmployeesFromExcelBuffer,
} from './src/server/excelImport.ts';
import {
  buildReportExcelBuffer,
  getDistinctContractTypes,
  getReportPreview,
  getUserReportPresets,
  saveUserReportPreset,
} from './src/server/reportEngine.ts';
import {
  createEmployeeRecord,
  createUserAccount,
  findUserForLogin,
  generateReportRows,
  getCatalogs,
  getDashboardMetrics,
  getEmployeeDetail,
  getEmployeeSubResources,
  getUserById,
  listAuditLogs,
  listUsers,
  queryEmployees,
  updateEmployeeRecord,
  updateUserAccount,
  writeAuditLog,
} from './src/server/repository.ts';
import {
  canExportReports,
  canManageCatalogs,
  canManageUsers,
  canViewAuditLogs,
  canViewSensitive,
  canWriteEmployees,
  isValidEmail,
  signSessionToken,
  verifyAdminPasscode,
  verifyPassword,
  verifySessionToken,
} from './src/server/security.ts';
import type { AuthUser, ReportFilterPayload, ReportGroupKey, UserRole } from './src/types/hrm.ts';

interface AuthRequest extends Request {
  authUser?: AuthUser;
}

const app = express();
app.use(express.json({ limit: '1mb' }));

async function requireAuth(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.' });
    return;
  }

  try {
    const user = await getUserById(payload.uid);
    if (!user || !user.is_active) {
      res.status(401).json({ error: 'Tài khoản không tồn tại hoặc đã bị vô hiệu hóa.' });
      return;
    }
    req.authUser = user;
    next();
  } catch (err) {
    console.error('Auth lookup error:', err);
    res.status(500).json({ error: 'Lỗi xác thực máy chủ.' });
  }
}

function getScopeDeptId(user: AuthUser): number | null {
  return user.role === 'department_manager' ? (user.department_id ?? -1) : null;
}

// ---------------------------------------------------------------------------
// AUTH ROUTES
// ---------------------------------------------------------------------------
app.get('/api/auth/status', async (_req, res) => {
  try {
    const adminPasscodeEnabled = Boolean(process.env['ADMIN_PASSCODE']?.trim());
    res.json({
      adminPasscodeEnabled,
      dbInfo: getDbConnectionInfo(),
    });
  } catch (err) {
    console.error('Auth status check failed:', err);
    res.status(500).json({ error: 'Không thể kiểm tra trạng thái hệ thống.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { username, password, passcode } = req.body as {
      username?: string;
      password?: string;
      passcode?: string;
    };

    if (passcode && typeof passcode === 'string') {
      if (!verifyAdminPasscode(passcode)) {
        res.status(401).json({ error: 'Mã truy cập quản trị không chính xác.' });
        return;
      }
      const adminList = (await listUsers()).filter((u) => u.role === 'admin' && u.is_active);
      let adminUser = adminList[0];
      if (!adminUser) {
        res.status(400).json({ error: 'Chưa có tài khoản Admin trong cơ sở dữ liệu.' });
        return;
      }
      const token = signSessionToken(adminUser.id, adminUser.role);
      res.json({ token, user: adminUser });
      return;
    }

    if (!username || !password) {
      res.status(400).json({ error: 'Vui lòng nhập tên đăng nhập và mật khẩu.' });
      return;
    }

    const found = await findUserForLogin(username);
    if (!found || !found.is_active || !verifyPassword(password, found.password_hash)) {
      res.status(401).json({ error: 'Tên đăng nhập hoặc mật khẩu không đúng.' });
      return;
    }

    const { password_hash: _omit, ...safeUser } = found;
    const token = signSessionToken(safeUser.id, safeUser.role);
    res.json({ token, user: safeUser });
  } catch (err) {
    console.error('Login failed:', err);
    res.status(500).json({ error: 'Lỗi đăng nhập hệ thống.' });
  }
});

app.get('/api/auth/me', requireAuth, (req: AuthRequest, res) => {
  res.json({ user: req.authUser });
});

// ---------------------------------------------------------------------------
// DASHBOARD
// ---------------------------------------------------------------------------
app.get('/api/dashboard', requireAuth, async (req: AuthRequest, res) => {
  try {
    const data = await getDashboardMetrics(getScopeDeptId(req.authUser!));
    res.json(data);
  } catch (err) {
    console.error('Dashboard error:', err);
    res.status(500).json({ error: 'Không thể tải dữ liệu tổng quan.' });
  }
});

// ---------------------------------------------------------------------------
// CATALOGS (DEPARTMENTS, WORK UNITS, POSITIONS)
// ---------------------------------------------------------------------------
app.get('/api/catalogs', requireAuth, async (_req, res) => {
  try {
    const catalogs = await getCatalogs();
    res.json(catalogs);
  } catch (err) {
    console.error('Catalogs error:', err);
    res.status(500).json({ error: 'Không thể tải danh mục phòng ban và bộ phận.' });
  }
});

app.post('/api/departments', requireAuth, async (req: AuthRequest, res) => {
  const user = req.authUser!;
  if (!canManageCatalogs(user)) {
    res.status(403).json({ error: 'Bạn không có quyền quản lý phòng ban.' });
    return;
  }
  try {
    const { code, name, description } = req.body as {
      code?: string;
      name?: string;
      description?: string;
    };
    if (!code?.trim() || !name?.trim()) {
      res.status(400).json({ error: 'Mã và tên phòng ban là bắt buộc.' });
      return;
    }
    const id = await dbInsert(
      'departments',
      ['code', 'name', 'description', 'is_active', 'created_by', 'updated_by'],
      [
        { name: 'code', value: code.trim().toUpperCase() },
        { name: 'name', value: name.trim() },
        { name: 'description', value: description?.trim() || null },
        { name: 'is_active', value: true },
        { name: 'created_by', value: user.full_name },
        { name: 'updated_by', value: user.full_name },
      ],
    );
    await writeAuditLog({
      actor_user_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      action: 'CREATE',
      entity_table: 'departments',
      entity_id: id,
      summary: `Thêm phòng ban mới: ${name.trim()} (${code.trim().toUpperCase()})`,
    });
    res.status(201).json({ id });
  } catch (err) {
    console.error('Create department error:', err);
    res.status(400).json({ error: 'Không thể tạo phòng ban (có thể mã đã tồn tại).' });
  }
});

app.put('/api/departments/:id', requireAuth, async (req: AuthRequest, res) => {
  const user = req.authUser!;
  if (!canManageCatalogs(user)) {
    res.status(403).json({ error: 'Bạn không có quyền cập nhật phòng ban.' });
    return;
  }
  try {
    const id = Number(req.params['id']);
    const { name, description, is_active } = req.body as {
      name?: string;
      description?: string;
      is_active?: boolean;
    };
    if (!name?.trim()) {
      res.status(400).json({ error: 'Tên phòng ban là bắt buộc.' });
      return;
    }
    const engine = getDbEngine();
    const table = engine === 'mssql' ? 'dbo.departments' : 'departments';
    const nowExpr = engine === 'mssql' ? 'SYSUTCDATETIME()' : "datetime('now')";
    await dbQuery(
      `UPDATE ${table} SET name = @name, description = @description, is_active = @is_active, updated_by = @updated_by, updated_at = ${nowExpr} WHERE id = @id;`,
      [
        { name: 'id', value: id },
        { name: 'name', value: name.trim() },
        { name: 'description', value: description?.trim() || null },
        { name: 'is_active', value: Boolean(is_active) },
        { name: 'updated_by', value: user.full_name },
      ],
    );
    await writeAuditLog({
      actor_user_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      action: 'UPDATE',
      entity_table: 'departments',
      entity_id: id,
      summary: `Cập nhật phòng ban #${id}: ${name.trim()} (${is_active ? 'Hoạt động' : 'Ngừng sử dụng'})`,
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('Update department error:', err);
    res.status(500).json({ error: 'Không thể cập nhật phòng ban.' });
  }
});

app.post('/api/work-units', requireAuth, async (req: AuthRequest, res) => {
  const user = req.authUser!;
  if (!canManageCatalogs(user)) {
    res.status(403).json({ error: 'Bạn không có quyền quản lý bộ phận.' });
    return;
  }
  try {
    const { department_id, code, name } = req.body as {
      department_id?: number;
      code?: string;
      name?: string;
    };
    if (!department_id || !code?.trim() || !name?.trim()) {
      res.status(400).json({ error: 'Phòng ban, mã và tên bộ phận là bắt buộc.' });
      return;
    }
    const id = await dbInsert(
      'work_units',
      ['department_id', 'code', 'name', 'is_active', 'created_by', 'updated_by'],
      [
        { name: 'department_id', value: Number(department_id) },
        { name: 'code', value: code.trim().toUpperCase() },
        { name: 'name', value: name.trim() },
        { name: 'is_active', value: true },
        { name: 'created_by', value: user.full_name },
        { name: 'updated_by', value: user.full_name },
      ],
    );
    await writeAuditLog({
      actor_user_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      action: 'CREATE',
      entity_table: 'work_units',
      entity_id: id,
      summary: `Thêm bộ phận mới: ${name.trim()} (${code.trim().toUpperCase()})`,
    });
    res.status(201).json({ id });
  } catch (err) {
    console.error('Create work unit error:', err);
    res.status(400).json({ error: 'Không thể tạo bộ phận.' });
  }
});

app.put('/api/work-units/:id', requireAuth, async (req: AuthRequest, res) => {
  const user = req.authUser!;
  if (!canManageCatalogs(user)) {
    res.status(403).json({ error: 'Bạn không có quyền cập nhật bộ phận.' });
    return;
  }
  try {
    const id = Number(req.params['id']);
    const { department_id, name, is_active } = req.body as {
      department_id?: number;
      name?: string;
      is_active?: boolean;
    };
    if (!department_id || !name?.trim()) {
      res.status(400).json({ error: 'Phòng ban và tên bộ phận là bắt buộc.' });
      return;
    }
    const engine = getDbEngine();
    const table = engine === 'mssql' ? 'dbo.work_units' : 'work_units';
    const nowExpr = engine === 'mssql' ? 'SYSUTCDATETIME()' : "datetime('now')";
    await dbQuery(
      `UPDATE ${table} SET department_id = @department_id, name = @name, is_active = @is_active, updated_by = @updated_by, updated_at = ${nowExpr} WHERE id = @id;`,
      [
        { name: 'id', value: id },
        { name: 'department_id', value: Number(department_id) },
        { name: 'name', value: name.trim() },
        { name: 'is_active', value: Boolean(is_active) },
        { name: 'updated_by', value: user.full_name },
      ],
    );
    await writeAuditLog({
      actor_user_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      action: 'UPDATE',
      entity_table: 'work_units',
      entity_id: id,
      summary: `Cập nhật bộ phận #${id}: ${name.trim()}`,
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('Update work unit error:', err);
    res.status(500).json({ error: 'Không thể cập nhật bộ phận.' });
  }
});

app.post('/api/positions', requireAuth, async (req: AuthRequest, res) => {
  const user = req.authUser!;
  if (!canManageCatalogs(user)) {
    res.status(403).json({ error: 'Bạn không có quyền quản lý chức vụ.' });
    return;
  }
  try {
    const { code, name, job_title, level } = req.body as {
      code?: string;
      name?: string;
      job_title?: string;
      level?: number;
    };
    if (!code?.trim() || !name?.trim() || !job_title?.trim()) {
      res.status(400).json({ error: 'Mã, chức vụ và vị trí công việc là bắt buộc.' });
      return;
    }
    const id = await dbInsert(
      'positions',
      ['code', 'name', 'job_title', 'level', 'is_active', 'created_by', 'updated_by'],
      [
        { name: 'code', value: code.trim().toUpperCase() },
        { name: 'name', value: name.trim() },
        { name: 'job_title', value: job_title.trim() },
        { name: 'level', value: Number(level || 1) },
        { name: 'is_active', value: true },
        { name: 'created_by', value: user.full_name },
        { name: 'updated_by', value: user.full_name },
      ],
    );
    await writeAuditLog({
      actor_user_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      action: 'CREATE',
      entity_table: 'positions',
      entity_id: id,
      summary: `Thêm chức vụ mới: ${name.trim()} - ${job_title.trim()}`,
    });
    res.status(201).json({ id });
  } catch (err) {
    console.error('Create position error:', err);
    res.status(400).json({ error: 'Không thể tạo chức vụ.' });
  }
});

app.put('/api/positions/:id', requireAuth, async (req: AuthRequest, res) => {
  const user = req.authUser!;
  if (!canManageCatalogs(user)) {
    res.status(403).json({ error: 'Bạn không có quyền cập nhật chức vụ.' });
    return;
  }
  try {
    const id = Number(req.params['id']);
    const { name, job_title, level, is_active } = req.body as {
      name?: string;
      job_title?: string;
      level?: number;
      is_active?: boolean;
    };
    if (!name?.trim() || !job_title?.trim()) {
      res.status(400).json({ error: 'Tên chức vụ và vị trí công việc là bắt buộc.' });
      return;
    }
    const engine = getDbEngine();
    const table = engine === 'mssql' ? 'dbo.positions' : 'positions';
    const nowExpr = engine === 'mssql' ? 'SYSUTCDATETIME()' : "datetime('now')";
    await dbQuery(
      `UPDATE ${table} SET name = @name, job_title = @job_title, level = @level, is_active = @is_active, updated_by = @updated_by, updated_at = ${nowExpr} WHERE id = @id;`,
      [
        { name: 'id', value: id },
        { name: 'name', value: name.trim() },
        { name: 'job_title', value: job_title.trim() },
        { name: 'level', value: Number(level || 1) },
        { name: 'is_active', value: Boolean(is_active) },
        { name: 'updated_by', value: user.full_name },
      ],
    );
    await writeAuditLog({
      actor_user_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      action: 'UPDATE',
      entity_table: 'positions',
      entity_id: id,
      summary: `Cập nhật chức vụ #${id}: ${name.trim()}`,
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('Update position error:', err);
    res.status(500).json({ error: 'Không thể cập nhật chức vụ.' });
  }
});

// ---------------------------------------------------------------------------
// EMPLOYEES CRUD, BULK ACTIONS & DETAIL SUB-RESOURCES
// ---------------------------------------------------------------------------
app.get('/api/employees', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const q = req.query;
    const result = await queryEmployees({
      search: typeof q['search'] === 'string' ? q['search'] : undefined,
      departmentId: q['departmentId'] ? Number(q['departmentId']) : null,
      workUnitId: q['workUnitId'] ? Number(q['workUnitId']) : null,
      status: typeof q['status'] === 'string' && q['status'] ? q['status'] : undefined,
      hireFrom: typeof q['hireFrom'] === 'string' && q['hireFrom'] ? q['hireFrom'] : undefined,
      hireTo: typeof q['hireTo'] === 'string' && q['hireTo'] ? q['hireTo'] : undefined,
      sortBy: typeof q['sortBy'] === 'string' ? q['sortBy'] : 'employee_code',
      sortDir: q['sortDir'] === 'desc' ? 'desc' : 'asc',
      page: q['page'] ? Number(q['page']) : 1,
      pageSize: q['pageSize'] ? Number(q['pageSize']) : 15,
      scopeDepartmentId: getScopeDeptId(user),
    });
    res.json(result);
  } catch (err) {
    console.error('List employees error:', err);
    res.status(500).json({ error: 'Không thể tải danh sách nhân viên.' });
  }
});

app.get('/api/employees/export', requireAuth, async (req: AuthRequest, res) => {
  const user = req.authUser!;
  if (!canExportReports(user)) {
    res.status(403).json({ error: 'Bạn không có quyền xuất Excel.' });
    return;
  }
  try {
    const q = req.query;
    const result = await queryEmployees({
      search: typeof q['search'] === 'string' ? q['search'] : undefined,
      departmentId: q['departmentId'] ? Number(q['departmentId']) : null,
      workUnitId: q['workUnitId'] ? Number(q['workUnitId']) : null,
      status: typeof q['status'] === 'string' && q['status'] ? q['status'] : undefined,
      hireFrom: typeof q['hireFrom'] === 'string' && q['hireFrom'] ? q['hireFrom'] : undefined,
      hireTo: typeof q['hireTo'] === 'string' && q['hireTo'] ? q['hireTo'] : undefined,
      sortBy: typeof q['sortBy'] === 'string' ? q['sortBy'] : 'employee_code',
      sortDir: q['sortDir'] === 'desc' ? 'desc' : 'asc',
      page: 1,
      pageSize: 200,
      scopeDepartmentId: getScopeDeptId(user),
    });

    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Danh sách nhân viên');
    ws.columns = [
      { header: 'Mã NV', key: 'employee_code', width: 14 },
      { header: 'Họ và tên', key: 'full_name', width: 26 },
      { header: 'Giới tính', key: 'gender', width: 10 },
      { header: 'Ngày sinh', key: 'date_of_birth', width: 14 },
      { header: 'Số điện thoại', key: 'phone', width: 15 },
      { header: 'Số CCCD (Ẩn)', key: 'id_card_masked', width: 16 },
      { header: 'Phòng ban', key: 'department_name', width: 26 },
      { header: 'Bộ phận', key: 'work_unit_name', width: 18 },
      { header: 'Chức vụ', key: 'position_name', width: 18 },
      { header: 'Ngày vào làm', key: 'hire_date', width: 14 },
      { header: 'Thâm niên', key: 'tenure_label', width: 18 },
      { header: 'Loại hợp đồng', key: 'contract_type', width: 24 },
      { header: 'Trạng thái', key: 'work_status', width: 16 },
    ];
    ws.getRow(1).font = { name: 'Times New Roman', bold: true, size: 11 };
    result.items.forEach((item) => {
      const row = ws.addRow(item);
      row.font = { name: 'Times New Roman', size: 11 };
    });

    const buffer = await wb.xlsx.writeBuffer();
    await writeAuditLog({
      actor_user_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      action: 'EXPORT_EXCEL',
      entity_table: 'employees',
      summary: `Xuất danh sách nhân viên (${result.items.length} hồ sơ)`,
    });

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', 'attachment; filename="TungYang_NhanVien.xlsx"');
    res.send(Buffer.from(buffer));
  } catch (err) {
    console.error('Export employees error:', err);
    res.status(500).json({ error: 'Không thể xuất file Excel.' });
  }
});

app.get('/api/employees/import-template', requireAuth, async (req: AuthRequest, res) => {
  const user = req.authUser!;
  if (!canWriteEmployees(user)) {
    res.status(403).json({ error: 'Bạn không có quyền tải file mẫu nhập nhân viên.' });
    return;
  }
  try {
    const buffer = await buildEmployeeImportTemplateBuffer();
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="TungYang_Mau_Nhap_NhanVien.xlsx"',
    );
    res.send(buffer);
  } catch (err) {
    console.error('Import template error:', err);
    res.status(500).json({ error: 'Không thể tạo file mẫu Excel.' });
  }
});

app.post(
  '/api/employees/import',
  requireAuth,
  express.raw({
    type: [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/octet-stream',
    ],
    limit: '5mb',
  }),
  async (req: AuthRequest, res) => {
    const user = req.authUser!;
    if (!canWriteEmployees(user)) {
      res.status(403).json({ error: 'Bạn không có quyền nhập nhân viên từ Excel.' });
      return;
    }
    try {
      const buf = req.body;
      if (!Buffer.isBuffer(buf) || buf.length < 4) {
        res.status(400).json({ error: 'Vui lòng chọn file Excel (.xlsx) hợp lệ.' });
        return;
      }
      // Verify .xlsx (ZIP PK header)
      if (buf[0] !== 0x50 || buf[1] !== 0x4b) {
        res.status(400).json({ error: 'Định dạng file không hợp lệ. Chỉ hỗ trợ file Excel (.xlsx).' });
        return;
      }

      const dryRun = req.query['dryRun'] === 'true';
      const rawFileName = typeof req.query['fileName'] === 'string' ? req.query['fileName'] : 'import.xlsx';
      const result = await importEmployeesFromExcelBuffer(buf, user.full_name, dryRun);

      if (!dryRun && result.importedCount > 0) {
        await writeAuditLog({
          actor_user_id: user.id,
          actor_name: user.full_name,
          actor_role: user.role,
          action: 'IMPORT_EXCEL',
          entity_table: 'employees',
          summary: `Nhập ${result.importedCount} hồ sơ nhân viên từ file Excel (${rawFileName})`,
          changes_json: {
            fileName: rawFileName,
            totalRows: result.totalRows,
            importedCount: result.importedCount,
            errorCount: result.errorCount,
          },
        });
      }

      res.json(result);
    } catch (err) {
      console.error('Import employees error:', err);
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Không thể đọc dữ liệu từ file Excel.',
      });
    }
  },
);

app.post('/api/employees', requireAuth, async (req: AuthRequest, res) => {
  const user = req.authUser!;
  if (!canWriteEmployees(user)) {
    res.status(403).json({ error: 'Bạn không có quyền thêm nhân viên.' });
    return;
  }
  try {
    const body = req.body as Record<string, unknown>;
    const requiredFields = [
      'employee_code',
      'full_name',
      'gender',
      'date_of_birth',
      'id_card_number',
      'phone',
      'hire_date',
      'department_id',
      'work_unit_id',
      'position_id',
      'work_status',
    ];
    for (const f of requiredFields) {
      if (!body[f]) {
        res.status(400).json({ error: `Thiếu thông tin bắt buộc: ${f}` });
        return;
      }
    }

    const empId = await createEmployeeRecord(
      {
        employee_code: String(body['employee_code']),
        full_name: String(body['full_name']),
        gender: String(body['gender']),
        date_of_birth: String(body['date_of_birth']),
        place_of_birth: body['place_of_birth'] ? String(body['place_of_birth']) : null,
        nationality: body['nationality'] ? String(body['nationality']) : 'Việt Nam',
        ethnicity: body['ethnicity'] ? String(body['ethnicity']) : null,
        hometown: body['hometown'] ? String(body['hometown']) : null,
        education_level: body['education_level'] ? String(body['education_level']) : null,
        professional_level: body['professional_level'] ? String(body['professional_level']) : null,
        major: body['major'] ? String(body['major']) : null,
        school_name: body['school_name'] ? String(body['school_name']) : null,
        id_card_number: String(body['id_card_number']),
        id_card_issue_date: body['id_card_issue_date'] ? String(body['id_card_issue_date']) : null,
        id_card_issue_place: body['id_card_issue_place'] ? String(body['id_card_issue_place']) : null,
        permanent_address: body['permanent_address'] ? String(body['permanent_address']) : null,
        current_address: body['current_address'] ? String(body['current_address']) : null,
        phone: String(body['phone']),
        email: body['email'] ? String(body['email']) : null,
        marital_status: body['marital_status'] ? String(body['marital_status']) : null,
        hire_date: String(body['hire_date']),
        department_id: Number(body['department_id']),
        work_unit_id: Number(body['work_unit_id']),
        position_id: Number(body['position_id']),
        job_position: body['job_position'] ? String(body['job_position']) : null,
        direct_manager_name: body['direct_manager_name'] ? String(body['direct_manager_name']) : null,
        employee_type: body['employee_type'] ? String(body['employee_type']) : 'Chính thức',
        work_status: String(body['work_status']),
        probation_end_date: body['probation_end_date'] ? String(body['probation_end_date']) : null,
      },
      user.full_name,
    );

    await writeAuditLog({
      actor_user_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      action: 'CREATE',
      entity_table: 'employees',
      entity_id: empId,
      employee_id: empId,
      summary: `Thêm hồ sơ nhân viên ${String(body['employee_code']).toUpperCase()} - ${String(body['full_name'])}`,
    });

    res.status(201).json({ id: empId });
  } catch (err) {
    console.error('Create employee error:', err);
    res.status(400).json({ error: 'Không thể tạo nhân viên (kiểm tra mã nhân viên không bị trùng).' });
  }
});

app.post('/api/employees/bulk', requireAuth, async (req: AuthRequest, res) => {
  const user = req.authUser!;
  if (!canWriteEmployees(user)) {
    res.status(403).json({ error: 'Bạn không có quyền thực hiện thao tác hàng loạt.' });
    return;
  }
  try {
    const { employeeIds, action, work_status, department_id, work_unit_id } = req.body as {
      employeeIds?: number[];
      action?: 'status_change' | 'transfer';
      work_status?: string;
      department_id?: number;
      work_unit_id?: number;
    };

    if (!Array.isArray(employeeIds) || employeeIds.length === 0) {
      res.status(400).json({ error: 'Vui lòng chọn ít nhất một nhân viên.' });
      return;
    }

    for (const empId of employeeIds) {
      if (action === 'status_change' && work_status) {
        await updateEmployeeRecord(Number(empId), { work_status }, user.full_name);
      } else if (action === 'transfer' && department_id && work_unit_id) {
        await updateEmployeeRecord(
          Number(empId),
          { department_id: Number(department_id), work_unit_id: Number(work_unit_id) },
          user.full_name,
        );
      }
    }

    await writeAuditLog({
      actor_user_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      action: 'BULK_UPDATE',
      entity_table: 'employees',
      summary: `Thao tác hàng loạt (${action}) cho ${employeeIds.length} nhân viên`,
      changes_json: { employeeIds, action, work_status, department_id, work_unit_id },
    });

    res.json({ ok: true, count: employeeIds.length });
  } catch (err) {
    console.error('Bulk update error:', err);
    res.status(500).json({ error: 'Không thể thực hiện thao tác hàng loạt.' });
  }
});

app.get('/api/employees/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const id = Number(req.params['id']);
    const allowSensitive = canViewSensitive(user);
    const detail = await getEmployeeDetail(id, allowSensitive);
    if (!detail) {
      res.status(404).json({ error: 'Không tìm thấy hồ sơ nhân viên.' });
      return;
    }
    if (user.role === 'department_manager' && detail.department_id !== user.department_id) {
      res.status(403).json({ error: 'Bạn chỉ được xem nhân viên thuộc phòng ban của mình.' });
      return;
    }

    const sub = await getEmployeeSubResources(id, allowSensitive);
    res.json({
      employee: detail,
      ...sub,
      permissions: {
        canEdit: canWriteEmployees(user),
        canViewSensitive: allowSensitive,
        canSoftDelete: user.role === 'admin',
      },
    });
  } catch (err) {
    console.error('Employee detail error:', err);
    res.status(500).json({ error: 'Không thể tải chi tiết hồ sơ nhân viên.' });
  }
});

app.put('/api/employees/:id', requireAuth, async (req: AuthRequest, res) => {
  const user = req.authUser!;
  if (!canWriteEmployees(user)) {
    res.status(403).json({ error: 'Bạn không có quyền chỉnh sửa hồ sơ nhân viên.' });
    return;
  }
  try {
    const id = Number(req.params['id']);
    await updateEmployeeRecord(id, req.body, user.full_name);
    await writeAuditLog({
      actor_user_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      action: 'UPDATE',
      entity_table: 'employees',
      entity_id: id,
      employee_id: id,
      summary: `Cập nhật hồ sơ nhân viên #${id}`,
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('Update employee error:', err);
    res.status(500).json({ error: 'Không thể cập nhật hồ sơ nhân viên.' });
  }
});

app.delete('/api/employees/:id', requireAuth, async (req: AuthRequest, res) => {
  const user = req.authUser!;
  if (user.role !== 'admin') {
    res.status(403).json({ error: 'Chỉ Admin mới có quyền lưu trữ/ẩn hồ sơ nhân viên.' });
    return;
  }
  try {
    const id = Number(req.params['id']);
    const engine = getDbEngine();
    const table = engine === 'mssql' ? 'dbo.employees' : 'employees';
    const nowExpr = engine === 'mssql' ? 'SYSUTCDATETIME()' : "datetime('now')";
    await dbQuery(
      `UPDATE ${table} SET is_deleted = 1, updated_by = @actor, updated_at = ${nowExpr} WHERE id = @id;`,
      [
        { name: 'id', value: id },
        { name: 'actor', value: user.full_name },
      ],
    );
    await writeAuditLog({
      actor_user_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      action: 'SOFT_DELETE',
      entity_table: 'employees',
      entity_id: id,
      employee_id: id,
      summary: `Đưa hồ sơ nhân viên #${id} vào trạng thái lưu trữ (không xóa cứng)`,
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('Soft delete error:', err);
    res.status(500).json({ error: 'Không thể lưu trữ hồ sơ nhân viên.' });
  }
});

// Contracts
app.post('/api/employees/:id/contracts', requireAuth, async (req: AuthRequest, res) => {
  const user = req.authUser!;
  if (!canWriteEmployees(user)) {
    res.status(403).json({ error: 'Không có quyền quản lý hợp đồng.' });
    return;
  }
  try {
    const empId = Number(req.params['id']);
    const { contract_number, contract_type, signed_date, start_date, end_date, status, notes } =
      req.body as Record<string, string>;
    if (!contract_number || !contract_type || !signed_date || !start_date || !status) {
      res.status(400).json({ error: 'Thiếu thông tin hợp đồng bắt buộc.' });
      return;
    }
    const id = await dbInsert(
      'employee_contracts',
      [
        'employee_id',
        'contract_number',
        'contract_type',
        'signed_date',
        'start_date',
        'end_date',
        'status',
        'notes',
        'created_by',
        'updated_by',
      ],
      [
        { name: 'employee_id', value: empId },
        { name: 'contract_number', value: contract_number.trim() },
        { name: 'contract_type', value: contract_type },
        { name: 'signed_date', value: signed_date },
        { name: 'start_date', value: start_date },
        { name: 'end_date', value: end_date || null },
        { name: 'status', value: status },
        { name: 'notes', value: notes || null },
        { name: 'created_by', value: user.full_name },
        { name: 'updated_by', value: user.full_name },
      ],
    );
    await writeAuditLog({
      actor_user_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      action: 'CREATE',
      entity_table: 'employee_contracts',
      entity_id: id,
      employee_id: empId,
      summary: `Thêm hợp đồng ${contract_number} cho nhân viên #${empId}`,
    });
    res.status(201).json({ id });
  } catch (err) {
    console.error('Create contract error:', err);
    res.status(400).json({ error: 'Không thể tạo hợp đồng (kiểm tra số hợp đồng không trùng).' });
  }
});

app.put('/api/contracts/:contractId', requireAuth, async (req: AuthRequest, res) => {
  const user = req.authUser!;
  if (!canWriteEmployees(user)) {
    res.status(403).json({ error: 'Không có quyền cập nhật hợp đồng.' });
    return;
  }
  try {
    const id = Number(req.params['contractId']);
    const { contract_type, signed_date, start_date, end_date, status, notes } = req.body as Record<string, string>;
    const engine = getDbEngine();
    const table = engine === 'mssql' ? 'dbo.employee_contracts' : 'employee_contracts';
    const nowExpr = engine === 'mssql' ? 'SYSUTCDATETIME()' : "datetime('now')";
    await dbQuery(
      `UPDATE ${table} SET contract_type = @contract_type, signed_date = @signed_date, start_date = @start_date, end_date = @end_date, status = @status, notes = @notes, updated_by = @updated_by, updated_at = ${nowExpr} WHERE id = @id;`,
      [
        { name: 'id', value: id },
        { name: 'contract_type', value: contract_type },
        { name: 'signed_date', value: signed_date },
        { name: 'start_date', value: start_date },
        { name: 'end_date', value: end_date || null },
        { name: 'status', value: status },
        { name: 'notes', value: notes || null },
        { name: 'updated_by', value: user.full_name },
      ],
    );
    await writeAuditLog({
      actor_user_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      action: 'UPDATE',
      entity_table: 'employee_contracts',
      entity_id: id,
      summary: `Cập nhật hợp đồng #${id} (${status})`,
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('Update contract error:', err);
    res.status(500).json({ error: 'Không thể cập nhật hợp đồng.' });
  }
});

// Insurances
app.post('/api/employees/:id/insurances', requireAuth, async (req: AuthRequest, res) => {
  const user = req.authUser!;
  if (!canWriteEmployees(user)) {
    res.status(403).json({ error: 'Không có quyền cập nhật bảo hiểm.' });
    return;
  }
  try {
    const empId = Number(req.params['id']);
    const { social_insurance_number, start_date, status, notes } = req.body as Record<string, string>;
    if (!social_insurance_number || !status) {
      res.status(400).json({ error: 'Mã số BHXH và trạng thái là bắt buộc.' });
      return;
    }
    const id = await dbInsert(
      'employee_insurances',
      ['employee_id', 'social_insurance_number', 'start_date', 'status', 'notes', 'created_by', 'updated_by'],
      [
        { name: 'employee_id', value: empId },
        { name: 'social_insurance_number', value: social_insurance_number.trim() },
        { name: 'start_date', value: start_date || null },
        { name: 'status', value: status },
        { name: 'notes', value: notes || null },
        { name: 'created_by', value: user.full_name },
        { name: 'updated_by', value: user.full_name },
      ],
    );
    await writeAuditLog({
      actor_user_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      action: 'CREATE',
      entity_table: 'employee_insurances',
      entity_id: id,
      employee_id: empId,
      summary: `Cập nhật BHXH cho nhân viên #${empId} (${status})`,
    });
    res.status(201).json({ id });
  } catch (err) {
    console.error('Insurance error:', err);
    res.status(500).json({ error: 'Không thể lưu thông tin bảo hiểm.' });
  }
});

app.put('/api/insurances/:insuranceId', requireAuth, async (req: AuthRequest, res) => {
  const user = req.authUser!;
  if (!canWriteEmployees(user)) {
    res.status(403).json({ error: 'Không có quyền cập nhật bảo hiểm.' });
    return;
  }
  try {
    const id = Number(req.params['insuranceId']);
    const { social_insurance_number, start_date, status, notes } = req.body as Record<string, string>;
    const engine = getDbEngine();
    const table = engine === 'mssql' ? 'dbo.employee_insurances' : 'employee_insurances';
    const nowExpr = engine === 'mssql' ? 'SYSUTCDATETIME()' : "datetime('now')";
    await dbQuery(
      `UPDATE ${table} SET social_insurance_number = @num, start_date = @start_date, status = @status, notes = @notes, updated_by = @updated_by, updated_at = ${nowExpr} WHERE id = @id;`,
      [
        { name: 'id', value: id },
        { name: 'num', value: social_insurance_number.trim() },
        { name: 'start_date', value: start_date || null },
        { name: 'status', value: status },
        { name: 'notes', value: notes || null },
        { name: 'updated_by', value: user.full_name },
      ],
    );
    await writeAuditLog({
      actor_user_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      action: 'UPDATE',
      entity_table: 'employee_insurances',
      entity_id: id,
      summary: `Cập nhật thông tin BHXH #${id}`,
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('Update insurance error:', err);
    res.status(500).json({ error: 'Không thể cập nhật thông tin BHXH.' });
  }
});

// Dependents (Sensitive!)
app.post('/api/employees/:id/dependents', requireAuth, async (req: AuthRequest, res) => {
  const user = req.authUser!;
  if (!canWriteEmployees(user)) {
    res.status(403).json({ error: 'Không có quyền cập nhật người phụ thuộc.' });
    return;
  }
  try {
    const empId = Number(req.params['id']);
    const {
      full_name,
      relationship,
      date_of_birth,
      id_card_number,
      tax_code,
      phone,
      address,
      is_tax_dependent,
      tax_deduction_start,
      tax_deduction_end,
      document_status,
      notes,
    } = req.body as Record<string, unknown>;
    if (!full_name || !relationship) {
      res.status(400).json({ error: 'Họ tên và mối quan hệ là bắt buộc.' });
      return;
    }
    const id = await dbInsert(
      'employee_dependents',
      [
        'employee_id',
        'full_name',
        'relationship',
        'date_of_birth',
        'id_card_number',
        'tax_code',
        'phone',
        'address',
        'is_tax_dependent',
        'tax_deduction_start',
        'tax_deduction_end',
        'document_status',
        'notes',
        'created_by',
        'updated_by',
      ],
      [
        { name: 'employee_id', value: empId },
        { name: 'full_name', value: String(full_name).trim() },
        { name: 'relationship', value: String(relationship).trim() },
        { name: 'date_of_birth', value: date_of_birth ? String(date_of_birth) : null },
        { name: 'id_card_number', value: id_card_number ? String(id_card_number).trim() : null },
        { name: 'tax_code', value: tax_code ? String(tax_code).trim() : null },
        { name: 'phone', value: phone ? String(phone).trim() : null },
        { name: 'address', value: address ? String(address).trim() : null },
        { name: 'is_tax_dependent', value: Boolean(is_tax_dependent) },
        { name: 'tax_deduction_start', value: tax_deduction_start ? String(tax_deduction_start) : null },
        { name: 'tax_deduction_end', value: tax_deduction_end ? String(tax_deduction_end) : null },
        { name: 'document_status', value: document_status ? String(document_status).trim() : 'Đủ hồ sơ' },
        { name: 'notes', value: notes ? String(notes).trim() : null },
        { name: 'created_by', value: user.full_name },
        { name: 'updated_by', value: user.full_name },
      ],
    );
    await writeAuditLog({
      actor_user_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      action: 'CREATE',
      entity_table: 'employee_dependents',
      entity_id: id,
      employee_id: empId,
      summary: `Thêm người phụ thuộc giảm trừ gia cảnh cho nhân viên #${empId}`,
    });
    res.status(201).json({ id });
  } catch (err) {
    console.error('Create dependent error:', err);
    res.status(500).json({ error: 'Không thể thêm người phụ thuộc.' });
  }
});

app.put('/api/dependents/:dependentId', requireAuth, async (req: AuthRequest, res) => {
  const user = req.authUser!;
  if (!canWriteEmployees(user)) {
    res.status(403).json({ error: 'Không có quyền cập nhật người phụ thuộc.' });
    return;
  }
  try {
    const id = Number(req.params['dependentId']);
    const {
      full_name,
      relationship,
      date_of_birth,
      id_card_number,
      tax_code,
      phone,
      address,
      is_tax_dependent,
      tax_deduction_start,
      tax_deduction_end,
      document_status,
      notes,
    } = req.body as Record<string, unknown>;
    if (!full_name || !relationship) {
      res.status(400).json({ error: 'Họ tên và mối quan hệ là bắt buộc.' });
      return;
    }
    const engine = getDbEngine();
    const table = engine === 'mssql' ? 'dbo.employee_dependents' : 'employee_dependents';
    const nowExpr = engine === 'mssql' ? 'SYSUTCDATETIME()' : "datetime('now')";
    await dbQuery(
      `UPDATE ${table}
       SET full_name = @full_name,
           relationship = @relationship,
           date_of_birth = @date_of_birth,
           id_card_number = @id_card_number,
           tax_code = @tax_code,
           phone = @phone,
           address = @address,
           is_tax_dependent = @is_tax_dependent,
           tax_deduction_start = @tax_deduction_start,
           tax_deduction_end = @tax_deduction_end,
           document_status = @document_status,
           notes = @notes,
           updated_by = @updated_by,
           updated_at = ${nowExpr}
       WHERE id = @id;`,
      [
        { name: 'id', value: id },
        { name: 'full_name', value: String(full_name).trim() },
        { name: 'relationship', value: String(relationship).trim() },
        { name: 'date_of_birth', value: date_of_birth ? String(date_of_birth) : null },
        { name: 'id_card_number', value: id_card_number ? String(id_card_number).trim() : null },
        { name: 'tax_code', value: tax_code ? String(tax_code).trim() : null },
        { name: 'phone', value: phone ? String(phone).trim() : null },
        { name: 'address', value: address ? String(address).trim() : null },
        { name: 'is_tax_dependent', value: Boolean(is_tax_dependent) },
        { name: 'tax_deduction_start', value: tax_deduction_start ? String(tax_deduction_start) : null },
        { name: 'tax_deduction_end', value: tax_deduction_end ? String(tax_deduction_end) : null },
        { name: 'document_status', value: document_status ? String(document_status).trim() : 'Đủ hồ sơ' },
        { name: 'notes', value: notes ? String(notes).trim() : null },
        { name: 'updated_by', value: user.full_name },
      ],
    );
    await writeAuditLog({
      actor_user_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      action: 'UPDATE',
      entity_table: 'employee_dependents',
      entity_id: id,
      summary: `Cập nhật thông tin người phụ thuộc #${id}`,
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('Update dependent error:', err);
    res.status(500).json({ error: 'Không thể cập nhật người phụ thuộc.' });
  }
});

app.delete('/api/dependents/:dependentId', requireAuth, async (req: AuthRequest, res) => {
  const user = req.authUser!;
  if (!canWriteEmployees(user)) {
    res.status(403).json({ error: 'Không có quyền xóa người phụ thuộc.' });
    return;
  }
  try {
    const id = Number(req.params['dependentId']);
    const engine = getDbEngine();
    const table = engine === 'mssql' ? 'dbo.employee_dependents' : 'employee_dependents';
    await dbQuery(`DELETE FROM ${table} WHERE id = @id;`, [{ name: 'id', value: id }]);
    await writeAuditLog({
      actor_user_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      action: 'DELETE',
      entity_table: 'employee_dependents',
      entity_id: id,
      summary: `Xóa thông tin người phụ thuộc #${id}`,
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete dependent error:', err);
    res.status(500).json({ error: 'Không thể xóa người phụ thuộc.' });
  }
});

// Paper Document Checklist (Status only, NO files!)
app.put('/api/employees/:id/checklist', requireAuth, async (req: AuthRequest, res) => {
  const user = req.authUser!;
  if (!canWriteEmployees(user)) {
    res.status(403).json({ error: 'Không có quyền cập nhật tình trạng hồ sơ giấy.' });
    return;
  }
  try {
    const empId = Number(req.params['id']);
    const { items } = req.body as {
      items?: Array<{
        id: number;
        status: string;
        received_date?: string | null;
        confirmed_by?: string | null;
        notes?: string | null;
      }>;
    };

    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: 'Không có dữ liệu hồ sơ giấy cần lưu.' });
      return;
    }

    const allowedStatuses = ['Chưa nhận', 'Đã nhận', 'Cần bổ sung', 'Không áp dụng'];
    for (const item of items) {
      if (!Number.isInteger(Number(item.id)) || !allowedStatuses.includes(item.status)) {
        res.status(400).json({ error: 'Trạng thái hoặc mã loại hồ sơ giấy không hợp lệ.' });
        return;
      }
    }

    const engine = getDbEngine();
    const table = engine === 'mssql' ? 'dbo.employee_documents_checklist' : 'employee_documents_checklist';
    const nowExpr = engine === 'mssql' ? 'SYSUTCDATETIME()' : "datetime('now')";

    const existingRes = await dbQuery<{
      id: number;
      document_type: string;
      status: string;
      received_date: string | null;
      confirmed_by: string | null;
      notes: string | null;
    }>(
      `SELECT id, document_type, status, received_date, confirmed_by, notes
       FROM ${table}
       WHERE employee_id = @empId;`,
      [{ name: 'empId', value: empId }],
    );
    const existingMap = new Map(existingRes.rows.map((r) => [r.id, r]));

    const changedTypes: string[] = [];
    for (const item of items) {
      const docId = Number(item.id);
      const prev = existingMap.get(docId);
      if (!prev) continue;

      const nextStatus = item.status;
      const nextDate = item.received_date?.trim() || null;
      const nextConfirmed =
        item.confirmed_by?.trim() || (nextStatus === 'Đã nhận' ? user.full_name : null);
      const nextNotes = item.notes?.trim() || null;

      const changed =
        prev.status !== nextStatus ||
        (prev.received_date || null) !== nextDate ||
        (prev.confirmed_by || null) !== nextConfirmed ||
        (prev.notes || null) !== nextNotes;

      if (!changed) continue;

      await dbQuery(
        `UPDATE ${table}
         SET status = @status, received_date = @received_date, confirmed_by = @confirmed_by,
             notes = @notes, updated_by = @updated_by, updated_at = ${nowExpr}
         WHERE id = @docId AND employee_id = @empId;`,
        [
          { name: 'docId', value: docId },
          { name: 'empId', value: empId },
          { name: 'status', value: nextStatus },
          { name: 'received_date', value: nextDate },
          { name: 'confirmed_by', value: nextConfirmed },
          { name: 'notes', value: nextNotes },
          { name: 'updated_by', value: user.full_name },
        ],
      );
      changedTypes.push(`${prev.document_type}: ${nextStatus}`);
    }

    if (changedTypes.length > 0) {
      await writeAuditLog({
        actor_user_id: user.id,
        actor_name: user.full_name,
        actor_role: user.role,
        action: 'UPDATE',
        entity_table: 'employee_documents_checklist',
        entity_id: empId,
        employee_id: empId,
        summary: `Cập nhật ${changedTypes.length} mục hồ sơ giấy (${changedTypes.slice(0, 3).join(', ')}${changedTypes.length > 3 ? '...' : ''})`,
      });
    }

    res.json({ ok: true, updatedCount: changedTypes.length });
  } catch (err) {
    console.error('Batch update checklist error:', err);
    res.status(500).json({ error: 'Không thể cập nhật danh sách hồ sơ giấy.' });
  }
});

app.put('/api/employees/:id/checklist/:docId', requireAuth, async (req: AuthRequest, res) => {
  const user = req.authUser!;
  if (!canWriteEmployees(user)) {
    res.status(403).json({ error: 'Không có quyền cập nhật tình trạng hồ sơ giấy.' });
    return;
  }
  try {
    const empId = Number(req.params['id']);
    const docId = Number(req.params['docId']);
    const { status, received_date, confirmed_by, notes } = req.body as Record<string, string>;
    const allowedStatuses = ['Chưa nhận', 'Đã nhận', 'Cần bổ sung', 'Không áp dụng'];
    if (!allowedStatuses.includes(status)) {
      res.status(400).json({ error: 'Trạng thái hồ sơ không hợp lệ.' });
      return;
    }

    const engine = getDbEngine();
    const table = engine === 'mssql' ? 'dbo.employee_documents_checklist' : 'employee_documents_checklist';
    const nowExpr = engine === 'mssql' ? 'SYSUTCDATETIME()' : "datetime('now')";
    await dbQuery(
      `UPDATE ${table}
       SET status = @status, received_date = @received_date, confirmed_by = @confirmed_by,
           notes = @notes, updated_by = @updated_by, updated_at = ${nowExpr}
       WHERE id = @docId AND employee_id = @empId;`,
      [
        { name: 'docId', value: docId },
        { name: 'empId', value: empId },
        { name: 'status', value: status },
        { name: 'received_date', value: received_date || null },
        { name: 'confirmed_by', value: confirmed_by || (status === 'Đã nhận' ? user.full_name : null) },
        { name: 'notes', value: notes || null },
        { name: 'updated_by', value: user.full_name },
      ],
    );
    await writeAuditLog({
      actor_user_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      action: 'UPDATE',
      entity_table: 'employee_documents_checklist',
      entity_id: docId,
      employee_id: empId,
      summary: `Cập nhật trạng thái hồ sơ giấy #${docId} sang "${status}"`,
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('Update checklist error:', err);
    res.status(500).json({ error: 'Không thể cập nhật hồ sơ giấy.' });
  }
});

// Notes
app.post('/api/employees/:id/notes', requireAuth, async (req: AuthRequest, res) => {
  const user = req.authUser!;
  if (!canWriteEmployees(user)) {
    res.status(403).json({ error: 'Không có quyền thêm ghi chú hồ sơ.' });
    return;
  }
  try {
    const empId = Number(req.params['id']);
    const { title, content, note_type } = req.body as Record<string, string>;
    if (!title?.trim() || !content?.trim()) {
      res.status(400).json({ error: 'Tiêu đề và nội dung ghi chú là bắt buộc.' });
      return;
    }
    const id = await dbInsert(
      'employee_notes',
      ['employee_id', 'title', 'content', 'note_type', 'created_by', 'updated_by'],
      [
        { name: 'employee_id', value: empId },
        { name: 'title', value: title.trim() },
        { name: 'content', value: content.trim() },
        { name: 'note_type', value: note_type || 'Chung' },
        { name: 'created_by', value: user.full_name },
        { name: 'updated_by', value: user.full_name },
      ],
    );
    res.status(201).json({ id });
  } catch (err) {
    console.error('Create note error:', err);
    res.status(500).json({ error: 'Không thể thêm ghi chú.' });
  }
});

// ---------------------------------------------------------------------------
// REPORTS & EXCEL EXPORT
// ---------------------------------------------------------------------------
function sanitizeReportFilters(raw: Partial<ReportFilterPayload> | undefined): ReportFilterPayload {
  const numOrNull = (v: unknown): number | null => {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const strOrEmpty = (v: unknown): string | undefined =>
    typeof v === 'string' && v.trim() ? v.trim() : undefined;

  return {
    reportType: strOrEmpty(raw?.reportType) || 'hr_all',
    fromDate: strOrEmpty(raw?.fromDate),
    toDate: strOrEmpty(raw?.toDate),
    departmentId: numOrNull(raw?.departmentId),
    workUnitId: numOrNull(raw?.workUnitId),
    positionId: numOrNull(raw?.positionId),
    workStatus: strOrEmpty(raw?.workStatus),
    gender: strOrEmpty(raw?.gender),
    minAge: numOrNull(raw?.minAge),
    maxAge: numOrNull(raw?.maxAge),
    hireFromDate: strOrEmpty(raw?.hireFromDate),
    hireToDate: strOrEmpty(raw?.hireToDate),
    contractType: strOrEmpty(raw?.contractType),
    docStatus: strOrEmpty(raw?.docStatus),
    hasDependents:
      raw?.hasDependents === 'yes' || raw?.hasDependents === 'no' ? raw.hasDependents : '',
    taxDependentStatus:
      raw?.taxDependentStatus === 'active' ||
      raw?.taxDependentStatus === 'pending' ||
      raw?.taxDependentStatus === 'ended' ||
      raw?.taxDependentStatus === 'none'
        ? raw.taxDependentStatus
        : '',
  };
}

app.get('/api/reports/meta', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const [contractTypes, presets] = await Promise.all([
      getDistinctContractTypes(),
      getUserReportPresets(user.id),
    ]);
    res.json({
      contractTypes,
      presets,
      allowSensitive: canViewSensitive(user),
      canExport: canExportReports(user),
    });
  } catch (err) {
    console.error('Report meta error:', err);
    res.status(500).json({ error: 'Không thể tải cấu hình báo cáo.' });
  }
});

app.put('/api/reports/presets', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const { reportGroup, columns } = req.body as {
      reportGroup?: ReportGroupKey;
      columns?: string[];
    };
    const validGroups: ReportGroupKey[] = ['hr', 'contract', 'dependent', 'document', 'insurance', 'movement'];
    if (!reportGroup || !validGroups.includes(reportGroup) || !Array.isArray(columns)) {
      res.status(400).json({ error: 'Cấu hình cột báo cáo không hợp lệ.' });
      return;
    }
    const cleanCols = columns.map((c) => String(c)).filter(Boolean).slice(0, 60);
    const persistedToDb = await saveUserReportPreset(user.id, reportGroup, cleanCols);
    res.json({ ok: true, persistedToDb });
  } catch (err) {
    console.error('Save report preset error:', err);
    res.status(500).json({ error: 'Không thể lưu cấu hình cột báo cáo.' });
  }
});

app.post('/api/reports/preview', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const body = req.body as {
      filters?: Partial<ReportFilterPayload>;
      selectedColumns?: string[];
      page?: number;
      pageSize?: number;
    };
    const filters = sanitizeReportFilters(body?.filters);
    const selectedColumns = Array.isArray(body?.selectedColumns)
      ? body.selectedColumns.map(String)
      : undefined;

    const preview = await getReportPreview({
      filters,
      selectedColumns,
      page: Number(body?.page || 1),
      pageSize: Number(body?.pageSize || 25),
      scopeDepartmentId: getScopeDeptId(user),
      allowSensitive: canViewSensitive(user),
    });
    res.json(preview);
  } catch (err) {
    console.error('Report preview error:', err);
    res.status(500).json({ error: 'Không thể xem trước dữ liệu báo cáo.' });
  }
});

app.post('/api/reports/export', requireAuth, async (req: AuthRequest, res) => {
  const user = req.authUser!;
  if (!canExportReports(user)) {
    res.status(403).json({ error: 'Bạn không có quyền xuất báo cáo Excel.' });
    return;
  }
  try {
    const body = req.body as {
      filters?: Partial<ReportFilterPayload>;
      selectedColumns?: string[];
    };
    const filters = sanitizeReportFilters(body?.filters);
    const selectedColumns = Array.isArray(body?.selectedColumns)
      ? body.selectedColumns.map(String)
      : undefined;

    const exported = await buildReportExcelBuffer({
      filters,
      selectedColumns,
      scopeDepartmentId: getScopeDeptId(user),
      allowSensitive: canViewSensitive(user),
      generatedBy: user.full_name,
    });

    await writeAuditLog({
      actor_user_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      action: 'EXPORT_REPORT',
      entity_table: 'reports',
      summary: `Xuất báo cáo Excel "${exported.reportTitle}" (${exported.totalCount} bản ghi, ${exported.columnCount} cột)`,
      changes_json: JSON.stringify({
        reportType: filters.reportType,
        appliedFilters: exported.appliedFilters,
        totalCount: exported.totalCount,
        columnCount: exported.columnCount,
      }),
    });

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', `attachment; filename="${exported.filename}"`);
    res.send(exported.buffer);
  } catch (err) {
    console.error('Report export error:', err);
    res.status(500).json({ error: 'Không thể xuất báo cáo Excel.' });
  }
});

app.get('/api/reports', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const q = req.query;
    const result = await generateReportRows({
      reportType: typeof q['reportType'] === 'string' ? q['reportType'] : 'all',
      fromDate: typeof q['fromDate'] === 'string' && q['fromDate'] ? q['fromDate'] : undefined,
      toDate: typeof q['toDate'] === 'string' && q['toDate'] ? q['toDate'] : undefined,
      departmentId: q['departmentId'] ? Number(q['departmentId']) : null,
      scopeDepartmentId: getScopeDeptId(user),
      allowSensitive: canViewSensitive(user),
    });
    res.json(result);
  } catch (err) {
    console.error('Report error:', err);
    res.status(500).json({ error: 'Không thể tạo báo cáo.' });
  }
});

app.get('/api/reports/export', requireAuth, async (req: AuthRequest, res) => {
  const user = req.authUser!;
  if (!canExportReports(user)) {
    res.status(403).json({ error: 'Bạn không có quyền xuất báo cáo Excel.' });
    return;
  }
  try {
    const q = req.query;
    const filters = sanitizeReportFilters({
      reportType: typeof q['reportType'] === 'string' ? q['reportType'] : 'hr_all',
      fromDate: typeof q['fromDate'] === 'string' ? q['fromDate'] : undefined,
      toDate: typeof q['toDate'] === 'string' ? q['toDate'] : undefined,
      departmentId: q['departmentId'] ? Number(q['departmentId']) : null,
    });
    const exported = await buildReportExcelBuffer({
      filters,
      scopeDepartmentId: getScopeDeptId(user),
      allowSensitive: canViewSensitive(user),
      generatedBy: user.full_name,
    });

    await writeAuditLog({
      actor_user_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      action: 'EXPORT_REPORT',
      entity_table: 'reports',
      summary: `Xuất báo cáo Excel "${exported.reportTitle}" (${exported.totalCount} bản ghi)`,
      changes_json: JSON.stringify({
        reportType: filters.reportType,
        appliedFilters: exported.appliedFilters,
        totalCount: exported.totalCount,
      }),
    });

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', `attachment; filename="${exported.filename}"`);
    res.send(exported.buffer);
  } catch (err) {
    console.error('Report export error:', err);
    res.status(500).json({ error: 'Không thể xuất báo cáo Excel.' });
  }
});

// ---------------------------------------------------------------------------
// ADMIN: USERS, RBAC, AUDIT LOGS & SQL SCRIPT REFERENCE
// ---------------------------------------------------------------------------
app.get('/api/users', requireAuth, async (req: AuthRequest, res) => {
  if (!canManageUsers(req.authUser!)) {
    res.status(403).json({ error: 'Chỉ Admin mới được xem danh sách tài khoản.' });
    return;
  }
  try {
    const users = await listUsers();
    res.json({ users });
  } catch (err) {
    console.error('List users error:', err);
    res.status(500).json({ error: 'Không thể tải danh sách tài khoản.' });
  }
});

app.post('/api/users', requireAuth, async (req: AuthRequest, res) => {
  const actor = req.authUser!;
  if (!canManageUsers(actor)) {
    res.status(403).json({ error: 'Chỉ Admin mới được tạo tài khoản.' });
    return;
  }
  try {
    const { username, full_name, email, password, role, department_id, can_view_sensitive } = req.body as {
      username?: string;
      full_name?: string;
      email?: string;
      password?: string;
      role?: UserRole;
      department_id?: number | null;
      can_view_sensitive?: boolean;
    };
    if (!username || !full_name || !email || !password || password.length < 6 || !role) {
      res.status(400).json({ error: 'Vui lòng điền đầy đủ thông tin tài khoản (mật khẩu >= 6 ký tự).' });
      return;
    }
    const id = await createUserAccount({
      username,
      full_name,
      email,
      password,
      role,
      department_id: department_id ?? null,
      can_view_sensitive: Boolean(can_view_sensitive),
    });
    await writeAuditLog({
      actor_user_id: actor.id,
      actor_name: actor.full_name,
      actor_role: actor.role,
      action: 'CREATE_USER',
      entity_table: 'users',
      entity_id: id,
      summary: `Tạo tài khoản ${username} (vai trò: ${role})`,
    });
    res.status(201).json({ id });
  } catch (err) {
    console.error('Create user error:', err);
    res.status(400).json({ error: 'Không thể tạo tài khoản (username hoặc email đã tồn tại).' });
  }
});

app.put('/api/users/:id', requireAuth, async (req: AuthRequest, res) => {
  const actor = req.authUser!;
  if (!canManageUsers(actor)) {
    res.status(403).json({ error: 'Chỉ Admin mới được phân quyền tài khoản.' });
    return;
  }
  try {
    const id = Number(req.params['id']);
    const { full_name, role, department_id, can_view_sensitive, is_active, new_password } = req.body as {
      full_name: string;
      role: UserRole;
      department_id: number | null;
      can_view_sensitive: boolean;
      is_active: boolean;
      new_password?: string;
    };
    await updateUserAccount(id, {
      full_name,
      role,
      department_id,
      can_view_sensitive,
      is_active,
      new_password,
    });
    await writeAuditLog({
      actor_user_id: actor.id,
      actor_name: actor.full_name,
      actor_role: actor.role,
      action: 'UPDATE_USER',
      entity_table: 'users',
      entity_id: id,
      summary: `Cập nhật phân quyền tài khoản #${id} -> vai trò ${role}`,
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('Update user error:', err);
    res.status(500).json({ error: 'Không thể cập nhật tài khoản.' });
  }
});

app.get('/api/audit-logs', requireAuth, async (req: AuthRequest, res) => {
  if (!canViewAuditLogs(req.authUser!)) {
    res.status(403).json({ error: 'Chỉ Admin mới có quyền xem nhật ký thao tác.' });
    return;
  }
  try {
    const logs = await listAuditLogs(200);
    res.json({ logs });
  } catch (err) {
    console.error('Audit logs error:', err);
    res.status(500).json({ error: 'Không thể tải nhật ký thao tác.' });
  }
});

// ---------------------------------------------------------------------------
// VITE DEV MIDDLEWARE / STATIC PRODUCTION SERVING
// ---------------------------------------------------------------------------
const PORT = Number(process.env['PORT'] || 3000);

async function startServer() {
  if (process.env['NODE_ENV'] !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TungYang HRM server listening on http://0.0.0.0:${PORT} (DB: ${getDbEngine()})`);
  });
}

startServer();
