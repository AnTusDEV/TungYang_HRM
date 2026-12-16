import { dbInsert, dbQuery, getDbEngine } from './db.ts';
import { hashPassword, maskIdCard } from './security.ts';
import {
  PAPER_DOCUMENT_TYPES,
  type AuditLog,
  type AuthUser,
  type DashboardMetrics,
  type Department,
  type EmployeeContract,
  type EmployeeDependent,
  type EmployeeDetail,
  type EmployeeDocumentChecklist,
  type EmployeeHistory,
  type EmployeeInsurance,
  type EmployeeListItem,
  type EmployeeNote,
  type Position,
  type UserRole,
  type WorkUnit,
} from '../types/hrm.ts';

function daysBetweenToday(isoDate: string | null | undefined): number | null {
  if (!isoDate) return null;
  const target = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`).getTime();
  if (Number.isNaN(target)) return null;
  const now = new Date();
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((target - todayUtc) / (1000 * 60 * 60 * 24));
}

export function calculateTenureLabel(hireDate: string | null | undefined): string {
  if (!hireDate) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(hireDate.trim());
  if (!m) return '—';
  const sy = Number(m[1]);
  const sm = Number(m[2]);
  const sd = Number(m[3]);
  const now = new Date();
  const ey = now.getUTCFullYear();
  const em = now.getUTCMonth() + 1;
  const ed = now.getUTCDate();

  if (ey < sy || (ey === sy && em < sm) || (ey === sy && em === sm && ed < sd)) {
    return 'Chưa đến ngày vào';
  }

  let years = ey - sy;
  let months = em - sm;
  let days = ed - sd;

  if (days < 0) {
    const daysInPrevMonth = new Date(Date.UTC(ey, em - 1, 0)).getUTCDate();
    days += daysInPrevMonth;
    months -= 1;
  }
  if (months < 0) {
    months += 12;
    years -= 1;
  }

  if (years > 0 && months > 0) return `${years} năm ${months} tháng`;
  if (years > 0) return `${years} năm`;
  if (months > 0) return `${months} tháng`;
  return `${days} ngày`;
}

export async function isSystemInitialized(): Promise<boolean> {
  const engine = getDbEngine();
  const sql =
    engine === 'mssql'
      ? `SELECT COUNT(1) AS cnt FROM dbo.users WHERE role = N'admin' AND is_active = 1;`
      : `SELECT COUNT(1) AS cnt FROM users WHERE role = 'admin' AND is_active = 1;`;
  const res = await dbQuery<{ cnt: number }>(sql);
  return Number(res.rows[0]?.cnt ?? 0) > 0;
}

export async function getUserById(userId: number): Promise<AuthUser | null> {
  const engine = getDbEngine();
  const sql =
    engine === 'mssql'
      ? `SELECT u.id, u.username, u.full_name, u.email, u.role, u.department_id, d.name AS department_name, u.can_view_sensitive, u.is_active, u.created_at
         FROM dbo.users u
         LEFT JOIN dbo.departments d ON d.id = u.department_id
         WHERE u.id = @id;`
      : `SELECT u.id, u.username, u.full_name, u.email, u.role, u.department_id, d.name AS department_name, u.can_view_sensitive, u.is_active, u.created_at
         FROM users u
         LEFT JOIN departments d ON d.id = u.department_id
         WHERE u.id = @id;`;
  const res = await dbQuery<AuthUser & { can_view_sensitive: number | boolean; is_active: number | boolean }>(
    sql,
    [{ name: 'id', value: userId }],
  );
  const row = res.rows[0];
  if (!row) return null;
  return {
    ...row,
    can_view_sensitive: Boolean(row.can_view_sensitive),
    is_active: Boolean(row.is_active),
  };
}

export async function findUserForLogin(usernameOrEmail: string): Promise<(AuthUser & { password_hash: string }) | null> {
  const engine = getDbEngine();
  const sql =
    engine === 'mssql'
      ? `SELECT u.id, u.username, u.full_name, u.email, u.password_hash, u.role, u.department_id, d.name AS department_name, u.can_view_sensitive, u.is_active
         FROM dbo.users u
         LEFT JOIN dbo.departments d ON d.id = u.department_id
         WHERE u.username = @ident OR u.email = @ident;`
      : `SELECT u.id, u.username, u.full_name, u.email, u.password_hash, u.role, u.department_id, d.name AS department_name, u.can_view_sensitive, u.is_active
         FROM users u
         LEFT JOIN departments d ON d.id = u.department_id
         WHERE u.username = @ident OR u.email = @ident;`;
  const res = await dbQuery<AuthUser & { password_hash: string; can_view_sensitive: number | boolean; is_active: number | boolean }>(
    sql,
    [{ name: 'ident', value: usernameOrEmail.trim() }],
  );
  const row = res.rows[0];
  if (!row) return null;
  return {
    ...row,
    can_view_sensitive: Boolean(row.can_view_sensitive),
    is_active: Boolean(row.is_active),
  };
}

export async function createUserAccount(input: {
  username: string;
  full_name: string;
  email: string;
  password: string;
  role: UserRole;
  department_id: number | null;
  can_view_sensitive: boolean;
}): Promise<number> {
  const passwordHash = hashPassword(input.password);
  return dbInsert(
    'users',
    ['username', 'full_name', 'email', 'password_hash', 'role', 'department_id', 'can_view_sensitive', 'is_active'],
    [
      { name: 'username', value: input.username.trim() },
      { name: 'full_name', value: input.full_name.trim() },
      { name: 'email', value: input.email.trim().toLowerCase() },
      { name: 'password_hash', value: passwordHash },
      { name: 'role', value: input.role },
      { name: 'department_id', value: input.department_id },
      { name: 'can_view_sensitive', value: input.can_view_sensitive },
      { name: 'is_active', value: true },
    ],
  );
}

export async function listUsers(): Promise<AuthUser[]> {
  const engine = getDbEngine();
  const sql =
    engine === 'mssql'
      ? `SELECT u.id, u.username, u.full_name, u.email, u.role, u.department_id, d.name AS department_name, u.can_view_sensitive, u.is_active, u.created_at
         FROM dbo.users u
         LEFT JOIN dbo.departments d ON d.id = u.department_id
         ORDER BY u.id ASC;`
      : `SELECT u.id, u.username, u.full_name, u.email, u.role, u.department_id, d.name AS department_name, u.can_view_sensitive, u.is_active, u.created_at
         FROM users u
         LEFT JOIN departments d ON d.id = u.department_id
         ORDER BY u.id ASC;`;
  const res = await dbQuery<AuthUser & { can_view_sensitive: number | boolean; is_active: number | boolean }>(sql);
  return res.rows.map((r) => ({
    ...r,
    can_view_sensitive: Boolean(r.can_view_sensitive),
    is_active: Boolean(r.is_active),
  }));
}

export async function updateUserAccount(
  id: number,
  data: {
    full_name: string;
    role: UserRole;
    department_id: number | null;
    can_view_sensitive: boolean;
    is_active: boolean;
    new_password?: string;
  },
): Promise<void> {
  const engine = getDbEngine();
  const table = engine === 'mssql' ? 'dbo.users' : 'users';
  const nowExpr = engine === 'mssql' ? 'SYSUTCDATETIME()' : "datetime('now')";

  if (data.new_password && data.new_password.trim().length >= 6) {
    const hash = hashPassword(data.new_password.trim());
    await dbQuery(
      `UPDATE ${table}
       SET full_name = @full_name, role = @role, department_id = @department_id,
           can_view_sensitive = @can_view_sensitive, is_active = @is_active,
           password_hash = @password_hash, updated_at = ${nowExpr}
       WHERE id = @id;`,
      [
        { name: 'id', value: id },
        { name: 'full_name', value: data.full_name.trim() },
        { name: 'role', value: data.role },
        { name: 'department_id', value: data.department_id },
        { name: 'can_view_sensitive', value: data.can_view_sensitive },
        { name: 'is_active', value: data.is_active },
        { name: 'password_hash', value: hash },
      ],
    );
  } else {
    await dbQuery(
      `UPDATE ${table}
       SET full_name = @full_name, role = @role, department_id = @department_id,
           can_view_sensitive = @can_view_sensitive, is_active = @is_active,
           updated_at = ${nowExpr}
       WHERE id = @id;`,
      [
        { name: 'id', value: id },
        { name: 'full_name', value: data.full_name.trim() },
        { name: 'role', value: data.role },
        { name: 'department_id', value: data.department_id },
        { name: 'can_view_sensitive', value: data.can_view_sensitive },
        { name: 'is_active', value: data.is_active },
      ],
    );
  }
}

export async function writeAuditLog(entry: {
  actor_user_id: number | null;
  actor_name: string;
  actor_role: string;
  action: string;
  entity_table: string;
  entity_id?: number | null;
  employee_id?: number | null;
  summary: string;
  changes_json?: unknown;
}): Promise<void> {
  await dbInsert(
    'employee_audit_logs',
    [
      'actor_user_id',
      'actor_name',
      'actor_role',
      'action',
      'entity_table',
      'entity_id',
      'employee_id',
      'summary',
      'changes_json',
    ],
    [
      { name: 'actor_user_id', value: entry.actor_user_id },
      { name: 'actor_name', value: entry.actor_name },
      { name: 'actor_role', value: entry.actor_role },
      { name: 'action', value: entry.action },
      { name: 'entity_table', value: entry.entity_table },
      { name: 'entity_id', value: entry.entity_id ?? null },
      { name: 'employee_id', value: entry.employee_id ?? null },
      { name: 'summary', value: entry.summary },
      { name: 'changes_json', value: entry.changes_json ? JSON.stringify(entry.changes_json) : null },
    ],
  );
}

export async function listAuditLogs(limitCount = 150): Promise<AuditLog[]> {
  const engine = getDbEngine();
  const sql =
    engine === 'mssql'
      ? `SELECT TOP (@lim) id, actor_user_id, actor_name, actor_role, action, entity_table, entity_id, employee_id, summary, changes_json, created_at
         FROM dbo.employee_audit_logs
         ORDER BY created_at DESC, id DESC;`
      : `SELECT id, actor_user_id, actor_name, actor_role, action, entity_table, entity_id, employee_id, summary, changes_json, created_at
         FROM employee_audit_logs
         ORDER BY created_at DESC, id DESC
         LIMIT @lim;`;
  const res = await dbQuery<AuditLog>(sql, [{ name: 'lim', value: limitCount }]);
  return res.rows;
}

export async function getCatalogs(): Promise<{
  departments: Department[];
  workUnits: WorkUnit[];
  positions: Position[];
}> {
  const engine = getDbEngine();
  const prefix = engine === 'mssql' ? 'dbo.' : '';

  const deptRes = await dbQuery<Department & { is_active: number | boolean }>(`
    SELECT d.id, d.code, d.name, d.description, d.is_active, d.created_at, d.updated_at,
      (SELECT COUNT(1) FROM ${prefix}employees e WHERE e.department_id = d.id AND e.is_deleted = 0 AND e.work_status != N'Nghỉ việc') AS employee_count
    FROM ${prefix}departments d
    ORDER BY d.id ASC;
  `);

  const unitRes = await dbQuery<WorkUnit & { is_active: number | boolean }>(`
    SELECT w.id, w.department_id, d.name AS department_name, w.code, w.name, w.is_active, w.created_at, w.updated_at,
      (SELECT COUNT(1) FROM ${prefix}employees e WHERE e.work_unit_id = w.id AND e.is_deleted = 0 AND e.work_status != N'Nghỉ việc') AS employee_count
    FROM ${prefix}work_units w
    INNER JOIN ${prefix}departments d ON d.id = w.department_id
    ORDER BY w.department_id ASC, w.name ASC;
  `);

  const posRes = await dbQuery<Position & { is_active: number | boolean }>(`
    SELECT id, code, name, job_title, level, is_active, created_at, updated_at
    FROM ${prefix}positions
    ORDER BY level DESC, name ASC;
  `);

  return {
    departments: deptRes.rows.map((d) => ({ ...d, is_active: Boolean(d.is_active) })),
    workUnits: unitRes.rows.map((w) => ({ ...w, is_active: Boolean(w.is_active) })),
    positions: posRes.rows.map((p) => ({ ...p, is_active: Boolean(p.is_active) })),
  };
}

export async function getDashboardMetrics(scopeDepartmentId: number | null): Promise<DashboardMetrics> {
  const engine = getDbEngine();
  const prefix = engine === 'mssql' ? 'dbo.' : '';
  const whereScope = scopeDepartmentId ? 'AND e.department_id = @deptScope' : '';
  const params = scopeDepartmentId ? [{ name: 'deptScope', value: scopeDepartmentId }] : [];

  const empRes = await dbQuery<{
    id: number;
    employee_code: string;
    full_name: string;
    gender: string;
    hire_date: string;
    work_status: string;
    probation_end_date: string | null;
    termination_date: string | null;
    department_name: string;
    work_unit_name: string;
    missing_docs: number;
  }>(
    `SELECT e.id, e.employee_code, e.full_name, e.gender, e.hire_date, e.work_status,
            e.probation_end_date, e.termination_date,
            d.name AS department_name, w.name AS work_unit_name,
            (SELECT COUNT(1) FROM ${prefix}employee_documents_checklist dc
             WHERE dc.employee_id = e.id AND dc.status IN (N'Chưa nhận', N'Cần bổ sung')) AS missing_docs
     FROM ${prefix}employees e
     INNER JOIN ${prefix}departments d ON d.id = e.department_id
     INNER JOIN ${prefix}work_units w ON w.id = e.work_unit_id
     WHERE e.is_deleted = 0 ${whereScope};`,
    params,
  );

  const contractRes = await dbQuery<{
    employee_id: number;
    employee_code: string;
    full_name: string;
    department_name: string;
    contract_number: string;
    contract_type: string;
    end_date: string | null;
    status: string;
  }>(
    `SELECT c.employee_id, e.employee_code, e.full_name, d.name AS department_name,
            c.contract_number, c.contract_type, c.end_date, c.status
     FROM ${prefix}employee_contracts c
     INNER JOIN ${prefix}employees e ON e.id = c.employee_id
     INNER JOIN ${prefix}departments d ON d.id = e.department_id
     WHERE e.is_deleted = 0 AND e.work_status != N'Nghỉ việc'
       AND c.status IN (N'Hiệu lực', N'Sắp hết hạn')
       AND c.end_date IS NOT NULL ${whereScope};`,
    params,
  );

  const now = new Date();
  const currentMonthPrefix = now.toISOString().slice(0, 7);

  const employees = empRes.rows;
  const totalEmployees = employees.length;
  const activeEmployees = employees.filter((e) => e.work_status === 'Đang làm việc').length;
  const probationEmployees = employees.filter((e) => e.work_status === 'Thử việc').length;
  const resignedEmployees = employees.filter((e) => e.work_status === 'Nghỉ việc').length;
  const newHiresThisMonth = employees.filter((e) => e.hire_date?.startsWith(currentMonthPrefix)).length;
  const incompleteProfilesCount = employees.filter(
    (e) => e.work_status !== 'Nghỉ việc' && Number(e.missing_docs) > 0,
  ).length;

  const expiringContracts = contractRes.rows
    .map((c) => ({
      ...c,
      end_date: c.end_date || '',
      days_remaining: daysBetweenToday(c.end_date) ?? 999,
    }))
    .filter((c) => c.days_remaining >= 0 && c.days_remaining <= 30)
    .sort((a, b) => a.days_remaining - b.days_remaining);

  const probationDueList = employees
    .filter((e) => e.work_status === 'Thử việc' && e.probation_end_date)
    .map((e) => ({
      employee_id: e.id,
      employee_code: e.employee_code,
      full_name: e.full_name,
      department_name: e.department_name,
      work_unit_name: e.work_unit_name,
      hire_date: e.hire_date,
      probation_end_date: e.probation_end_date!,
      days_remaining: daysBetweenToday(e.probation_end_date) ?? 999,
    }))
    .filter((e) => e.days_remaining >= -7 && e.days_remaining <= 15)
    .sort((a, b) => a.days_remaining - b.days_remaining);

  const deptCounts = new Map<string, number>();
  const genderCounts = new Map<string, number>();
  const statusCounts = new Map<string, number>();

  for (const e of employees) {
    if (e.work_status !== 'Nghỉ việc') {
      deptCounts.set(e.department_name, (deptCounts.get(e.department_name) ?? 0) + 1);
      genderCounts.set(e.gender, (genderCounts.get(e.gender) ?? 0) + 1);
    }
    statusCounts.set(e.work_status, (statusCounts.get(e.work_status) ?? 0) + 1);
  }

  // Last 6 months movement
  const monthlyMovement: { month: string; hires: number; terminations: number }[] = [];
  for (let offset = 5; offset >= 0; offset--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - offset, 1));
    const ym = d.toISOString().slice(0, 7);
    const label = `T${d.getUTCMonth() + 1}/${String(d.getUTCFullYear()).slice(-2)}`;
    const hires = employees.filter((e) => e.hire_date?.startsWith(ym)).length;
    const terminations = employees.filter((e) => e.termination_date?.startsWith(ym)).length;
    monthlyMovement.push({ month: label, hires, terminations });
  }

  return {
    kpis: {
      totalEmployees,
      activeEmployees,
      probationEmployees,
      resignedEmployees,
      newHiresThisMonth,
      expiringContractsCount: expiringContracts.length,
      incompleteProfilesCount,
      probationDueCount: probationDueList.length,
    },
    byDepartment: Array.from(deptCounts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count),
    byGender: Array.from(genderCounts.entries()).map(([gender, count]) => ({ gender, count })),
    byStatus: Array.from(statusCounts.entries()).map(([status, count]) => ({ status, count })),
    monthlyMovement,
    expiringContracts,
    probationDueList,
  };
}

export async function queryEmployees(filters: {
  search?: string;
  departmentId?: number | null;
  workUnitId?: number | null;
  status?: string;
  hireFrom?: string;
  hireTo?: string;
  sortBy?: string;
  sortDir?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
  scopeDepartmentId?: number | null;
}): Promise<{ items: EmployeeListItem[]; total: number }> {
  const engine = getDbEngine();
  const prefix = engine === 'mssql' ? 'dbo.' : '';

  const conditions: string[] = ['e.is_deleted = 0'];
  const params: { name: string; value: string | number | null }[] = [];

  if (filters.scopeDepartmentId) {
    conditions.push('e.department_id = @scopeDeptId');
    params.push({ name: 'scopeDeptId', value: filters.scopeDepartmentId });
  } else if (filters.departmentId) {
    conditions.push('e.department_id = @deptId');
    params.push({ name: 'deptId', value: filters.departmentId });
  }

  if (filters.workUnitId) {
    conditions.push('e.work_unit_id = @unitId');
    params.push({ name: 'unitId', value: filters.workUnitId });
  }

  if (filters.status) {
    conditions.push('e.work_status = @status');
    params.push({ name: 'status', value: filters.status });
  }

  if (filters.hireFrom) {
    conditions.push('e.hire_date >= @hireFrom');
    params.push({ name: 'hireFrom', value: filters.hireFrom });
  }

  if (filters.hireTo) {
    conditions.push('e.hire_date <= @hireTo');
    params.push({ name: 'hireTo', value: filters.hireTo });
  }

  if (filters.search && filters.search.trim()) {
    conditions.push(
      '(LOWER(e.employee_code) LIKE LOWER(@search) OR LOWER(e.full_name) LIKE LOWER(@search) OR e.phone LIKE @search)',
    );
    params.push({ name: 'search', value: `%${filters.search.trim()}%` });
  }

  const whereClause = conditions.join(' AND ');

  // Strict allowlist for ORDER BY
  const sortColumns: Record<string, string> = {
    employee_code: 'e.employee_code',
    full_name: 'e.full_name',
    date_of_birth: 'e.date_of_birth',
    department_name: 'd.name',
    work_unit_name: 'w.name',
    hire_date: 'e.hire_date',
    work_status: 'e.work_status',
  };
  const orderCol = sortColumns[filters.sortBy || 'employee_code'] || 'e.employee_code';
  const orderDir = filters.sortDir === 'desc' ? 'DESC' : 'ASC';

  const page = Math.max(1, Number(filters.page || 1));
  const pageSize = Math.min(200, Math.max(1, Number(filters.pageSize || 15)));
  const offset = (page - 1) * pageSize;

  const countRes = await dbQuery<{ cnt: number }>(
    `SELECT COUNT(1) AS cnt FROM ${prefix}employees e WHERE ${whereClause};`,
    params,
  );
  const total = Number(countRes.rows[0]?.cnt ?? 0);

  const pagedParams = [...params, { name: 'offset', value: offset }, { name: 'pageSize', value: pageSize }];
  const mssqlList = `
    SELECT e.id, e.employee_code, e.full_name, e.gender, e.date_of_birth, e.phone, e.id_card_number,
           e.department_id, d.name AS department_name, e.work_unit_id, w.name AS work_unit_name,
           e.position_id, p.name AS position_name, e.job_position, e.hire_date, e.work_status, e.probation_end_date,
           (SELECT TOP 1 c.contract_type FROM dbo.employee_contracts c WHERE c.employee_id = e.id ORDER BY c.start_date DESC, c.id DESC) AS contract_type,
           (SELECT TOP 1 c.end_date FROM dbo.employee_contracts c WHERE c.employee_id = e.id AND c.status IN (N'Hiệu lực', N'Sắp hết hạn') ORDER BY c.end_date ASC) AS contract_end_date,
           (SELECT COUNT(1) FROM dbo.employee_documents_checklist dc WHERE dc.employee_id = e.id AND dc.status IN (N'Chưa nhận', N'Cần bổ sung')) AS missing_docs_count
    FROM dbo.employees e
    INNER JOIN dbo.departments d ON d.id = e.department_id
    INNER JOIN dbo.work_units w ON w.id = e.work_unit_id
    INNER JOIN dbo.positions p ON p.id = e.position_id
    WHERE ${whereClause}
    ORDER BY ${orderCol} ${orderDir}
    OFFSET @offset ROWS FETCH NEXT @pageSize ROWS ONLY;
  `;

  const sqliteList = `
    SELECT e.id, e.employee_code, e.full_name, e.gender, e.date_of_birth, e.phone, e.id_card_number,
           e.department_id, d.name AS department_name, e.work_unit_id, w.name AS work_unit_name,
           e.position_id, p.name AS position_name, e.job_position, e.hire_date, e.work_status, e.probation_end_date,
           (SELECT c.contract_type FROM employee_contracts c WHERE c.employee_id = e.id ORDER BY c.start_date DESC, c.id DESC LIMIT 1) AS contract_type,
           (SELECT c.end_date FROM employee_contracts c WHERE c.employee_id = e.id AND c.status IN ('Hiệu lực', 'Sắp hết hạn') ORDER BY c.end_date ASC LIMIT 1) AS contract_end_date,
           (SELECT COUNT(1) FROM employee_documents_checklist dc WHERE dc.employee_id = e.id AND dc.status IN ('Chưa nhận', 'Cần bổ sung')) AS missing_docs_count
    FROM employees e
    INNER JOIN departments d ON d.id = e.department_id
    INNER JOIN work_units w ON w.id = e.work_unit_id
    INNER JOIN positions p ON p.id = e.position_id
    WHERE ${whereClause}
    ORDER BY ${orderCol} ${orderDir}
    LIMIT @pageSize OFFSET @offset;
  `;

  const listRes = await dbQuery<
    EmployeeListItem & { id_card_number: string; contract_end_date: string | null }
  >(mssqlList, pagedParams, sqliteList);

  const items: EmployeeListItem[] = listRes.rows.map((r) => {
    const days = daysBetweenToday(r.contract_end_date);
    return {
      id: r.id,
      employee_code: r.employee_code,
      full_name: r.full_name,
      gender: r.gender,
      date_of_birth: r.date_of_birth,
      phone: r.phone,
      id_card_masked: maskIdCard(r.id_card_number),
      department_id: r.department_id,
      department_name: r.department_name,
      work_unit_id: r.work_unit_id,
      work_unit_name: r.work_unit_name,
      position_id: r.position_id,
      position_name: r.position_name,
      job_position: r.job_position,
      hire_date: r.hire_date,
      tenure_label: calculateTenureLabel(r.hire_date),
      contract_type: r.contract_type,
      work_status: r.work_status,
      probation_end_date: r.probation_end_date,
      missing_docs_count: Number(r.missing_docs_count ?? 0),
      expiring_contract_days: days !== null && days >= 0 && days <= 30 ? days : null,
    };
  });

  return { items, total };
}

export async function getEmployeeDetail(
  id: number,
  allowSensitive: boolean,
): Promise<EmployeeDetail | null> {
  const engine = getDbEngine();
  const prefix = engine === 'mssql' ? 'dbo.' : '';
  const mssqlSql = `
    SELECT e.*, d.name AS department_name, w.name AS work_unit_name, p.name AS position_name,
           (SELECT TOP 1 c.contract_type FROM dbo.employee_contracts c WHERE c.employee_id = e.id ORDER BY c.start_date DESC, c.id DESC) AS contract_type
    FROM dbo.employees e
    INNER JOIN dbo.departments d ON d.id = e.department_id
    INNER JOIN dbo.work_units w ON w.id = e.work_unit_id
    INNER JOIN dbo.positions p ON p.id = e.position_id
    WHERE e.id = @id AND e.is_deleted = 0;
  `;
  const sqliteSql = `
    SELECT e.*, d.name AS department_name, w.name AS work_unit_name, p.name AS position_name,
           (SELECT c.contract_type FROM employee_contracts c WHERE c.employee_id = e.id ORDER BY c.start_date DESC, c.id DESC LIMIT 1) AS contract_type
    FROM employees e
    INNER JOIN departments d ON d.id = e.department_id
    INNER JOIN work_units w ON w.id = e.work_unit_id
    INNER JOIN positions p ON p.id = e.position_id
    WHERE e.id = @id AND e.is_deleted = 0;
  `;
  const res = await dbQuery<EmployeeDetail>(mssqlSql, [{ name: 'id', value: id }], sqliteSql);
  const emp = res.rows[0];
  if (!emp) return null;

  const tenure_label = calculateTenureLabel(emp.hire_date);
  if (!allowSensitive) {
    return {
      ...emp,
      tenure_label,
      id_card_number: maskIdCard(emp.id_card_number),
      id_card_issue_date: null,
      id_card_issue_place: null,
      permanent_address: 'Đã ẩn theo phân quyền',
      current_address: 'Đã ẩn theo phân quyền',
      sensitive_redacted: true,
    };
  }
  return { ...emp, tenure_label, sensitive_redacted: false };
}

export async function createEmployeeRecord(
  data: {
    employee_code: string;
    full_name: string;
    gender: string;
    date_of_birth: string;
    place_of_birth?: string | null;
    nationality?: string;
    ethnicity?: string | null;
    hometown?: string | null;
    education_level?: string | null;
    professional_level?: string | null;
    major?: string | null;
    school_name?: string | null;
    id_card_number: string;
    id_card_issue_date?: string | null;
    id_card_issue_place?: string | null;
    permanent_address?: string | null;
    current_address?: string | null;
    phone: string;
    email?: string | null;
    marital_status?: string | null;
    hire_date: string;
    department_id: number;
    work_unit_id: number;
    position_id: number;
    job_position?: string | null;
    direct_manager_name?: string | null;
    employee_type?: string;
    work_status: string;
    probation_end_date?: string | null;
    termination_date?: string | null;
    termination_reason?: string | null;
    contract?: {
      contract_type: string;
      end_date: string | null;
    } | null;
  },
  actorName: string,
): Promise<number> {
  const normalizedCode = data.employee_code.trim().toUpperCase();
  const empId = await dbInsert(
    'employees',
    [
      'employee_code',
      'full_name',
      'gender',
      'date_of_birth',
      'place_of_birth',
      'nationality',
      'ethnicity',
      'hometown',
      'education_level',
      'professional_level',
      'major',
      'school_name',
      'id_card_number',
      'id_card_issue_date',
      'id_card_issue_place',
      'permanent_address',
      'current_address',
      'phone',
      'email',
      'marital_status',
      'hire_date',
      'department_id',
      'work_unit_id',
      'position_id',
      'job_position',
      'direct_manager_name',
      'employee_type',
      'work_status',
      'probation_end_date',
      'termination_date',
      'termination_reason',
      'created_by',
      'updated_by',
    ],
    [
      { name: 'employee_code', value: normalizedCode },
      { name: 'full_name', value: data.full_name.trim() },
      { name: 'gender', value: data.gender },
      { name: 'date_of_birth', value: data.date_of_birth },
      { name: 'place_of_birth', value: data.place_of_birth || null },
      { name: 'nationality', value: data.nationality || 'Việt Nam' },
      { name: 'ethnicity', value: data.ethnicity || null },
      { name: 'hometown', value: data.hometown || null },
      { name: 'education_level', value: data.education_level || null },
      { name: 'professional_level', value: data.professional_level || null },
      { name: 'major', value: data.major || null },
      { name: 'school_name', value: data.school_name || null },
      { name: 'id_card_number', value: data.id_card_number.trim() },
      { name: 'id_card_issue_date', value: data.id_card_issue_date || null },
      { name: 'id_card_issue_place', value: data.id_card_issue_place || null },
      { name: 'permanent_address', value: data.permanent_address || null },
      { name: 'current_address', value: data.current_address || null },
      { name: 'phone', value: data.phone.trim() },
      { name: 'email', value: data.email || null },
      { name: 'marital_status', value: data.marital_status || null },
      { name: 'hire_date', value: data.hire_date },
      { name: 'department_id', value: data.department_id },
      { name: 'work_unit_id', value: data.work_unit_id },
      { name: 'position_id', value: data.position_id },
      { name: 'job_position', value: data.job_position || null },
      { name: 'direct_manager_name', value: data.direct_manager_name || null },
      { name: 'employee_type', value: data.employee_type || 'Chính thức' },
      { name: 'work_status', value: data.termination_date ? 'Nghỉ việc' : data.work_status },
      { name: 'probation_end_date', value: data.probation_end_date || null },
      { name: 'termination_date', value: data.termination_date || null },
      { name: 'termination_reason', value: data.termination_reason || null },
      { name: 'created_by', value: actorName },
      { name: 'updated_by', value: actorName },
    ],
  );

  // Initialize the 8 required paper document checklist rows (status tracking only, zero files)
  for (const docType of PAPER_DOCUMENT_TYPES) {
    await dbInsert(
      'employee_documents_checklist',
      ['employee_id', 'document_type', 'status', 'created_by', 'updated_by'],
      [
        { name: 'employee_id', value: empId },
        { name: 'document_type', value: docType },
        { name: 'status', value: 'Chưa nhận' },
        { name: 'created_by', value: actorName },
        { name: 'updated_by', value: actorName },
      ],
    );
  }

  // Record initial contract if provided (e.g., from Excel import)
  if (data.contract && (data.contract.contract_type || data.contract.end_date)) {
    const daysLeft = daysBetweenToday(data.contract.end_date);
    const cStatus =
      daysLeft === null
        ? 'Hiệu lực'
        : daysLeft < 0
          ? 'Hết hạn'
          : daysLeft <= 30
            ? 'Sắp hết hạn'
            : 'Hiệu lực';
    await dbInsert(
      'employee_contracts',
      [
        'employee_id',
        'contract_number',
        'contract_type',
        'signed_date',
        'start_date',
        'end_date',
        'status',
        'created_by',
        'updated_by',
      ],
      [
        { name: 'employee_id', value: empId },
        { name: 'contract_number', value: `HD-${normalizedCode}-01` },
        { name: 'contract_type', value: data.contract.contract_type || 'Hợp đồng lao động' },
        { name: 'signed_date', value: data.hire_date },
        { name: 'start_date', value: data.hire_date },
        { name: 'end_date', value: data.contract.end_date || null },
        { name: 'status', value: cStatus },
        { name: 'created_by', value: actorName },
        { name: 'updated_by', value: actorName },
      ],
    );
  }

  // Record initial employment history
  const cat = await getCatalogs();
  const deptName = cat.departments.find((d) => d.id === data.department_id)?.name ?? '';
  const unitName = cat.workUnits.find((w) => w.id === data.work_unit_id)?.name ?? '';
  const posName = cat.positions.find((p) => p.id === data.position_id)?.name ?? '';

  await dbInsert(
    'employee_histories',
    [
      'employee_id',
      'effective_date',
      'change_type',
      'to_department',
      'to_work_unit',
      'to_position',
      'description',
      'created_by',
    ],
    [
      { name: 'employee_id', value: empId },
      { name: 'effective_date', value: data.hire_date },
      { name: 'change_type', value: 'Tiếp nhận nhân sự' },
      { name: 'to_department', value: deptName },
      { name: 'to_work_unit', value: unitName },
      { name: 'to_position', value: posName },
      { name: 'description', value: `Tiếp nhận nhân viên mới vào bộ phận ${unitName}` },
      { name: 'created_by', value: actorName },
    ],
  );

  return empId;
}

export async function updateEmployeeRecord(
  id: number,
  data: Partial<{
    full_name: string;
    gender: string;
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
    department_id: number;
    work_unit_id: number;
    position_id: number;
    job_position: string | null;
    direct_manager_name: string | null;
    employee_type: string;
    work_status: string;
    probation_end_date: string | null;
    termination_date: string | null;
    termination_reason: string | null;
  }>,
  actorName: string,
): Promise<void> {
  const existing = await getEmployeeDetail(id, true);
  if (!existing) throw new Error('Không tìm thấy nhân viên.');

  const engine = getDbEngine();
  const table = engine === 'mssql' ? 'dbo.employees' : 'employees';
  const nowExpr = engine === 'mssql' ? 'SYSUTCDATETIME()' : "datetime('now')";

  const merged = {
    full_name: data.full_name ?? existing.full_name,
    gender: data.gender ?? existing.gender,
    date_of_birth: data.date_of_birth ?? existing.date_of_birth,
    place_of_birth: data.place_of_birth !== undefined ? data.place_of_birth : existing.place_of_birth,
    nationality: data.nationality ?? existing.nationality,
    ethnicity: data.ethnicity !== undefined ? data.ethnicity : existing.ethnicity,
    hometown: data.hometown !== undefined ? data.hometown : existing.hometown,
    education_level:
      data.education_level !== undefined ? data.education_level : existing.education_level,
    professional_level:
      data.professional_level !== undefined
        ? data.professional_level
        : existing.professional_level,
    major: data.major !== undefined ? data.major : existing.major,
    school_name: data.school_name !== undefined ? data.school_name : existing.school_name,
    id_card_number: data.id_card_number ?? existing.id_card_number,
    id_card_issue_date:
      data.id_card_issue_date !== undefined ? data.id_card_issue_date : existing.id_card_issue_date,
    id_card_issue_place:
      data.id_card_issue_place !== undefined ? data.id_card_issue_place : existing.id_card_issue_place,
    permanent_address:
      data.permanent_address !== undefined ? data.permanent_address : existing.permanent_address,
    current_address: data.current_address !== undefined ? data.current_address : existing.current_address,
    phone: data.phone ?? existing.phone,
    email: data.email !== undefined ? data.email : existing.email,
    marital_status: data.marital_status !== undefined ? data.marital_status : existing.marital_status,
    hire_date: data.hire_date ?? existing.hire_date,
    department_id: data.department_id ?? existing.department_id,
    work_unit_id: data.work_unit_id ?? existing.work_unit_id,
    position_id: data.position_id ?? existing.position_id,
    job_position: data.job_position !== undefined ? data.job_position : existing.job_position,
    direct_manager_name:
      data.direct_manager_name !== undefined ? data.direct_manager_name : existing.direct_manager_name,
    employee_type: data.employee_type ?? existing.employee_type,
    work_status: data.work_status ?? existing.work_status,
    probation_end_date:
      data.probation_end_date !== undefined ? data.probation_end_date : existing.probation_end_date,
    termination_date:
      data.termination_date !== undefined ? data.termination_date : existing.termination_date,
    termination_reason:
      data.termination_reason !== undefined ? data.termination_reason : existing.termination_reason,
  };

  // Automatically set status to 'Nghỉ việc' when a termination date is added or updated
  if (
    merged.termination_date &&
    merged.termination_date.trim() !== '' &&
    (data.termination_date !== existing.termination_date || data.work_status === undefined)
  ) {
    merged.work_status = 'Nghỉ việc';
  }

  await dbQuery(
    `UPDATE ${table}
     SET full_name = @full_name, gender = @gender, date_of_birth = @date_of_birth,
         place_of_birth = @place_of_birth, nationality = @nationality,
         ethnicity = @ethnicity, hometown = @hometown,
         education_level = @education_level, professional_level = @professional_level,
         major = @major, school_name = @school_name,
         id_card_number = @id_card_number, id_card_issue_date = @id_card_issue_date,
         id_card_issue_place = @id_card_issue_place, permanent_address = @permanent_address,
         current_address = @current_address, phone = @phone, email = @email,
         marital_status = @marital_status, hire_date = @hire_date,
         department_id = @department_id, work_unit_id = @work_unit_id, position_id = @position_id,
         job_position = @job_position, direct_manager_name = @direct_manager_name,
         employee_type = @employee_type, work_status = @work_status,
         probation_end_date = @probation_end_date, termination_date = @termination_date,
         termination_reason = @termination_reason, updated_by = @updated_by, updated_at = ${nowExpr}
     WHERE id = @id;`,
    [
      { name: 'id', value: id },
      { name: 'full_name', value: merged.full_name },
      { name: 'gender', value: merged.gender },
      { name: 'date_of_birth', value: merged.date_of_birth },
      { name: 'place_of_birth', value: merged.place_of_birth },
      { name: 'nationality', value: merged.nationality },
      { name: 'ethnicity', value: merged.ethnicity },
      { name: 'hometown', value: merged.hometown },
      { name: 'education_level', value: merged.education_level },
      { name: 'professional_level', value: merged.professional_level },
      { name: 'major', value: merged.major },
      { name: 'school_name', value: merged.school_name },
      { name: 'id_card_number', value: merged.id_card_number },
      { name: 'id_card_issue_date', value: merged.id_card_issue_date },
      { name: 'id_card_issue_place', value: merged.id_card_issue_place },
      { name: 'permanent_address', value: merged.permanent_address },
      { name: 'current_address', value: merged.current_address },
      { name: 'phone', value: merged.phone },
      { name: 'email', value: merged.email },
      { name: 'marital_status', value: merged.marital_status },
      { name: 'hire_date', value: merged.hire_date },
      { name: 'department_id', value: merged.department_id },
      { name: 'work_unit_id', value: merged.work_unit_id },
      { name: 'position_id', value: merged.position_id },
      { name: 'job_position', value: merged.job_position },
      { name: 'direct_manager_name', value: merged.direct_manager_name },
      { name: 'employee_type', value: merged.employee_type },
      { name: 'work_status', value: merged.work_status },
      { name: 'probation_end_date', value: merged.probation_end_date },
      { name: 'termination_date', value: merged.termination_date },
      { name: 'termination_reason', value: merged.termination_reason },
      { name: 'updated_by', value: actorName },
    ],
  );

  // Auto-record work history when department, work unit, position, or work status changes
  if (
    merged.department_id !== existing.department_id ||
    merged.work_unit_id !== existing.work_unit_id ||
    merged.position_id !== existing.position_id ||
    merged.work_status !== existing.work_status
  ) {
    const cat = await getCatalogs();
    const toDept = cat.departments.find((d) => d.id === merged.department_id)?.name ?? '';
    const toUnit = cat.workUnits.find((w) => w.id === merged.work_unit_id)?.name ?? '';
    const toPos = cat.positions.find((p) => p.id === merged.position_id)?.name ?? '';

    const changeType =
      merged.work_status !== existing.work_status
        ? `Thay đổi trạng thái (${existing.work_status} → ${merged.work_status})`
        : 'Điều chuyển công tác';

    await dbInsert(
      'employee_histories',
      [
        'employee_id',
        'effective_date',
        'change_type',
        'from_department',
        'to_department',
        'from_work_unit',
        'to_work_unit',
        'from_position',
        'to_position',
        'description',
        'created_by',
      ],
      [
        { name: 'employee_id', value: id },
        {
          name: 'effective_date',
          value:
            merged.work_status === 'Nghỉ việc' && merged.termination_date
              ? merged.termination_date
              : new Date().toISOString().slice(0, 10),
        },
        { name: 'change_type', value: changeType },
        { name: 'from_department', value: existing.department_name },
        { name: 'to_department', value: toDept },
        { name: 'from_work_unit', value: existing.work_unit_name },
        { name: 'to_work_unit', value: toUnit },
        { name: 'from_position', value: existing.position_name },
        { name: 'to_position', value: toPos },
        {
          name: 'description',
          value: merged.termination_reason || `Cập nhật thông tin công việc bởi ${actorName}`,
        },
        { name: 'created_by', value: actorName },
      ],
    );
  }
}

export async function getEmployeeSubResources(
  employeeId: number,
  allowSensitive: boolean,
): Promise<{
  contracts: EmployeeContract[];
  insurances: EmployeeInsurance[];
  dependents: EmployeeDependent[];
  checklist: EmployeeDocumentChecklist[];
  histories: EmployeeHistory[];
  notes: EmployeeNote[];
}> {
  const engine = getDbEngine();
  const prefix = engine === 'mssql' ? 'dbo.' : '';
  const p = [{ name: 'empId', value: employeeId }];

  const [contractsRes, insurancesRes, checklistRes, historiesRes, notesRes] = await Promise.all([
    dbQuery<EmployeeContract>(
      `SELECT * FROM ${prefix}employee_contracts WHERE employee_id = @empId ORDER BY start_date DESC, id DESC;`,
      p,
    ),
    dbQuery<EmployeeInsurance>(
      `SELECT * FROM ${prefix}employee_insurances WHERE employee_id = @empId ORDER BY id DESC;`,
      p,
    ),
    dbQuery<EmployeeDocumentChecklist>(
      `SELECT * FROM ${prefix}employee_documents_checklist WHERE employee_id = @empId ORDER BY id ASC;`,
      p,
    ),
    dbQuery<EmployeeHistory>(
      `SELECT * FROM ${prefix}employee_histories WHERE employee_id = @empId ORDER BY effective_date DESC, id DESC;`,
      p,
    ),
    dbQuery<EmployeeNote>(
      `SELECT * FROM ${prefix}employee_notes WHERE employee_id = @empId ORDER BY created_at DESC, id DESC;`,
      p,
    ),
  ]);

  let dependents: EmployeeDependent[] = [];
  if (allowSensitive) {
    const depRes = await dbQuery<EmployeeDependent & { is_tax_dependent: number | boolean }>(
      `SELECT * FROM ${prefix}employee_dependents WHERE employee_id = @empId ORDER BY id DESC;`,
      p,
    );
    dependents = depRes.rows.map((d) => ({ ...d, is_tax_dependent: Boolean(d.is_tax_dependent) }));
  }

  return {
    contracts: contractsRes.rows.map((c) => ({
      ...c,
      days_remaining: daysBetweenToday(c.end_date),
    })),
    insurances: allowSensitive
      ? insurancesRes.rows
      : insurancesRes.rows.map((ins) => ({
          ...ins,
          social_insurance_number: maskIdCard(ins.social_insurance_number),
        })),
    dependents,
    checklist: checklistRes.rows,
    histories: historiesRes.rows,
    notes: notesRes.rows,
  };
}

export async function generateReportRows(filters: {
  reportType: string;
  fromDate?: string;
  toDate?: string;
  departmentId?: number | null;
  scopeDepartmentId?: number | null;
  allowSensitive: boolean;
}): Promise<{ columns: { key: string; label: string }[]; rows: Record<string, unknown>[] }> {
  const engine = getDbEngine();
  const prefix = engine === 'mssql' ? 'dbo.' : '';

  const effectiveDeptId = filters.scopeDepartmentId ?? filters.departmentId ?? null;
  const deptCond = effectiveDeptId ? 'AND e.department_id = @deptId' : '';
  const params: { name: string; value: string | number | null }[] = [];
  if (effectiveDeptId) params.push({ name: 'deptId', value: effectiveDeptId });

  const baseEmployeesSql = `
    SELECT e.id, e.employee_code, e.full_name, e.gender, e.date_of_birth, e.phone, e.id_card_number,
           d.name AS department_name, w.name AS work_unit_name, p.name AS position_name,
           e.hire_date, e.work_status, e.termination_date, e.termination_reason,
           (SELECT COUNT(1) FROM ${prefix}employee_documents_checklist dc
            WHERE dc.employee_id = e.id AND dc.status IN (N'Chưa nhận', N'Cần bổ sung')) AS missing_docs_count
    FROM ${prefix}employees e
    INNER JOIN ${prefix}departments d ON d.id = e.department_id
    INNER JOIN ${prefix}work_units w ON w.id = e.work_unit_id
    INNER JOIN ${prefix}positions p ON p.id = e.position_id
    WHERE e.is_deleted = 0 ${deptCond}
    ORDER BY d.name ASC, e.employee_code ASC;
  `;

  const empRes = await dbQuery<{
    id: number;
    employee_code: string;
    full_name: string;
    gender: string;
    date_of_birth: string;
    phone: string;
    id_card_number: string;
    department_name: string;
    work_unit_name: string;
    position_name: string;
    hire_date: string;
    work_status: string;
    termination_date: string | null;
    termination_reason: string | null;
    missing_docs_count: number;
  }>(baseEmployeesSql, params);

  let emps = empRes.rows;
  if (filters.fromDate) {
    emps = emps.filter((e) =>
      filters.reportType === 'resigned'
        ? (e.termination_date || '') >= filters.fromDate!
        : e.hire_date >= filters.fromDate!,
    );
  }
  if (filters.toDate) {
    emps = emps.filter((e) =>
      filters.reportType === 'resigned'
        ? (e.termination_date || '') <= filters.toDate!
        : e.hire_date <= filters.toDate!,
    );
  }

  if (filters.reportType === 'expiring_contracts') {
    const cRes = await dbQuery<{
      employee_code: string;
      full_name: string;
      department_name: string;
      work_unit_name: string;
      contract_number: string;
      contract_type: string;
      start_date: string;
      end_date: string;
      status: string;
    }>(
      `SELECT e.employee_code, e.full_name, d.name AS department_name, w.name AS work_unit_name,
              c.contract_number, c.contract_type, c.start_date, c.end_date, c.status
       FROM ${prefix}employee_contracts c
       INNER JOIN ${prefix}employees e ON e.id = c.employee_id
       INNER JOIN ${prefix}departments d ON d.id = e.department_id
       INNER JOIN ${prefix}work_units w ON w.id = e.work_unit_id
       WHERE e.is_deleted = 0 AND e.work_status != N'Nghỉ việc'
         AND c.end_date IS NOT NULL AND c.status IN (N'Hiệu lực', N'Sắp hết hạn') ${deptCond}
       ORDER BY c.end_date ASC;`,
      params,
    );
    const rows = cRes.rows
      .map((r) => ({ ...r, days_remaining: daysBetweenToday(r.end_date) ?? 999 }))
      .filter((r) => r.days_remaining >= -30 && r.days_remaining <= 45);
    return {
      columns: [
        { key: 'employee_code', label: 'Mã NV' },
        { key: 'full_name', label: 'Họ và tên' },
        { key: 'department_name', label: 'Phòng ban' },
        { key: 'work_unit_name', label: 'Bộ phận' },
        { key: 'contract_number', label: 'Số hợp đồng' },
        { key: 'contract_type', label: 'Loại hợp đồng' },
        { key: 'end_date', label: 'Ngày hết hạn' },
        { key: 'days_remaining', label: 'Số ngày còn lại' },
      ],
      rows,
    };
  }

  if (filters.reportType === 'missing_documents') {
    const docRes = await dbQuery<{
      employee_code: string;
      full_name: string;
      department_name: string;
      work_unit_name: string;
      document_type: string;
      status: string;
      notes: string | null;
    }>(
      `SELECT e.employee_code, e.full_name, d.name AS department_name, w.name AS work_unit_name,
              dc.document_type, dc.status, dc.notes
       FROM ${prefix}employee_documents_checklist dc
       INNER JOIN ${prefix}employees e ON e.id = dc.employee_id
       INNER JOIN ${prefix}departments d ON d.id = e.department_id
       INNER JOIN ${prefix}work_units w ON w.id = e.work_unit_id
       WHERE e.is_deleted = 0 AND e.work_status != N'Nghỉ việc'
         AND dc.status IN (N'Chưa nhận', N'Cần bổ sung') ${deptCond}
       ORDER BY e.employee_code ASC, dc.id ASC;`,
      params,
    );
    return {
      columns: [
        { key: 'employee_code', label: 'Mã NV' },
        { key: 'full_name', label: 'Họ và tên' },
        { key: 'department_name', label: 'Phòng ban' },
        { key: 'work_unit_name', label: 'Bộ phận' },
        { key: 'document_type', label: 'Loại hồ sơ giấy' },
        { key: 'status', label: 'Tình trạng' },
        { key: 'notes', label: 'Ghi chú' },
      ],
      rows: docRes.rows,
    };
  }

  if (filters.reportType === 'movement') {
    const map = new Map<string, { month: string; hires: number; terminations: number; net: number }>();
    for (const e of empRes.rows) {
      if (e.hire_date) {
        const ym = e.hire_date.slice(0, 7);
        if ((!filters.fromDate || e.hire_date >= filters.fromDate) && (!filters.toDate || e.hire_date <= filters.toDate)) {
          const item = map.get(ym) ?? { month: ym, hires: 0, terminations: 0, net: 0 };
          item.hires += 1;
          item.net += 1;
          map.set(ym, item);
        }
      }
      if (e.termination_date) {
        const ym = e.termination_date.slice(0, 7);
        if (
          (!filters.fromDate || e.termination_date >= filters.fromDate) &&
          (!filters.toDate || e.termination_date <= filters.toDate)
        ) {
          const item = map.get(ym) ?? { month: ym, hires: 0, terminations: 0, net: 0 };
          item.terminations += 1;
          item.net -= 1;
          map.set(ym, item);
        }
      }
    }
    const rows = Array.from(map.values()).sort((a, b) => b.month.localeCompare(a.month));
    return {
      columns: [
        { key: 'month', label: 'Tháng' },
        { key: 'hires', label: 'Tuyển mới' },
        { key: 'terminations', label: 'Nghỉ việc' },
        { key: 'net', label: 'Biến động ròng' },
      ],
      rows,
    };
  }

  let filtered = emps;
  if (filters.reportType === 'active') {
    filtered = emps.filter((e) => e.work_status === 'Đang làm việc' || e.work_status === 'Thử việc');
  } else if (filters.reportType === 'resigned') {
    filtered = emps.filter((e) => e.work_status === 'Nghỉ việc');
  }

  const rows = filtered.map((e) => ({
    employee_code: e.employee_code,
    full_name: e.full_name,
    gender: e.gender,
    date_of_birth: e.date_of_birth,
    phone: e.phone,
    id_card_masked: maskIdCard(e.id_card_number),
    department_name: e.department_name,
    work_unit_name: e.work_unit_name,
    position_name: e.position_name,
    hire_date: e.hire_date,
    tenure_label: calculateTenureLabel(e.hire_date),
    work_status: e.work_status,
    termination_date: e.termination_date || '—',
    missing_docs_count: Number(e.missing_docs_count),
  }));

  return {
    columns: [
      { key: 'employee_code', label: 'Mã NV' },
      { key: 'full_name', label: 'Họ và tên' },
      { key: 'gender', label: 'Giới tính' },
      { key: 'date_of_birth', label: 'Ngày sinh' },
      { key: 'phone', label: 'Số điện thoại' },
      { key: 'id_card_masked', label: 'Số CCCD' },
      { key: 'department_name', label: 'Phòng ban' },
      { key: 'work_unit_name', label: 'Bộ phận' },
      { key: 'position_name', label: 'Chức vụ' },
      { key: 'hire_date', label: 'Ngày vào làm' },
      { key: 'tenure_label', label: 'Thâm niên' },
      { key: 'work_status', label: 'Trạng thái' },
      ...(filters.reportType === 'resigned'
        ? [{ key: 'termination_date', label: 'Ngày nghỉ việc' }]
        : [{ key: 'missing_docs_count', label: 'Hồ sơ giấy thiếu' }]),
    ],
    rows,
  };
}
