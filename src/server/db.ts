import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import sql from 'mssql';

export type DbEngine = 'mssql' | 'sqlite';

export interface QueryParam {
  name: string;
  value: string | number | boolean | null | undefined;
}

export interface QueryResult<T = Record<string, unknown>> {
  rows: T[];
  lastInsertId?: number;
  rowsAffected?: number;
}

let mssqlPool: sql.ConnectionPool | null = null;
let sqliteDb: DatabaseSync | null = null;

export function getDbEngine(): DbEngine {
  const server = process.env['DB_SERVER']?.trim();
  return server ? 'mssql' : 'sqlite';
}

export function getDbConnectionInfo() {
  const engine = getDbEngine();
  return {
    engine,
    server: process.env['DB_SERVER']?.trim() || null,
    port: Number(process.env['DB_PORT'] || 1433),
    database:
      engine === 'mssql'
        ? process.env['DB_NAME']?.trim() || 'TungYang_HRM'
        : 'data/tungyang_hrm.db (SQLite Local Preview)',
    encrypt: process.env['DB_ENCRYPT'] === 'true',
    trustServerCertificate: process.env['DB_TRUST_SERVER_CERTIFICATE'] !== 'false',
  };
}

async function getMssqlPool(): Promise<sql.ConnectionPool> {
  if (mssqlPool && mssqlPool.connected) {
    return mssqlPool;
  }
  const server = process.env['DB_SERVER']?.trim();
  const database = process.env['DB_NAME']?.trim() || 'TungYang_HRM';
  const user = process.env['DB_USER']?.trim();
  const password = process.env['DB_PASSWORD'] ?? '';
  const port = Number(process.env['DB_PORT'] || 1433);
  const encrypt = process.env['DB_ENCRYPT'] === 'true';
  const trustServerCertificate = process.env['DB_TRUST_SERVER_CERTIFICATE'] !== 'false';
  const allowLegacyTls = process.env['DB_ALLOW_LEGACY_TLS'] === 'true';

  if (!server || !user) {
    throw new Error('Thiếu cấu hình kết nối SQL Server (DB_SERVER, DB_USER).');
  }

  const createPool = (legacyTls: boolean) =>
    new sql.ConnectionPool({
      server,
      port,
      database,
      user,
      password,
      options: {
        encrypt,
        trustServerCertificate,
        ...(legacyTls
          ? {
              cryptoCredentialsDetails: {
                minVersion: 'TLSv1',
                ciphers: 'DEFAULT@SECLEVEL=0',
              },
            }
          : {}),
      },
      pool: {
        max: 10,
        min: 0,
        idleTimeoutMillis: 30000,
      },
    });

  const pool = createPool(allowLegacyTls);
  try {
    await pool.connect();
    mssqlPool = pool;
    return mssqlPool;
  } catch (err) {
    await pool.close().catch(() => {});
    const message = err instanceof Error ? err.message : String(err);
    const isLegacyTlsMismatch =
      !allowLegacyTls &&
      trustServerCertificate &&
      /unsupported protocol|0A000102|no protocols available|wrong version number/i.test(message);

    if (isLegacyTlsMismatch) {
      const legacyPool = createPool(true);
      try {
        await legacyPool.connect();
        mssqlPool = legacyPool;
        return mssqlPool;
      } catch (legacyErr) {
        await legacyPool.close().catch(() => {});
        mssqlPool = null;
        throw legacyErr;
      }
    }

    mssqlPool = null;
    throw err;
  }
}

function getSqliteDb(): DatabaseSync {
  if (sqliteDb) return sqliteDb;

  const dataDir = path.resolve(process.cwd(), 'data');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  const dbPath = path.join(dataDir, 'tungyang_hrm.db');
  sqliteDb = new DatabaseSync(dbPath);
  sqliteDb.exec('PRAGMA foreign_keys = ON;');
  sqliteDb.exec('PRAGMA journal_mode = WAL;');
  initSqliteSchemaAndSeed(sqliteDb);
  return sqliteDb;
}

function normalizeRow(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(row)) {
    if (val instanceof Date) {
      out[key] = val.toISOString().slice(0, 10);
    } else if (typeof val === 'bigint') {
      out[key] = Number(val);
    } else {
      out[key] = val;
    }
  }
  return out;
}

function compileSqliteStatement(
  queryText: string,
  params: QueryParam[],
): { sqlText: string; orderedValues: (string | number | null)[] } {
  const paramMap = new Map<string, string | number | null>();
  for (const p of params) {
    if (p.value === undefined) {
      paramMap.set(p.name, null);
    } else if (typeof p.value === 'boolean') {
      paramMap.set(p.name, p.value ? 1 : 0);
    } else {
      paramMap.set(p.name, p.value);
    }
  }

  const orderedValues: (string | number | null)[] = [];
  // Replace @paramName and strip T-SQL N'...' Unicode prefixes outside single-quoted SQL string literals
  let sqlText = '';
  let i = 0;
  let inString = false;
  while (i < queryText.length) {
    const ch = queryText[i];
    if (ch === "'") {
      sqlText += ch;
      if (inString && queryText[i + 1] === "'") {
        sqlText += "'";
        i += 2;
        continue;
      }
      inString = !inString;
      i += 1;
      continue;
    }
    if (!inString && (ch === 'N' || ch === 'n') && queryText[i + 1] === "'") {
      const prev = i > 0 ? queryText[i - 1] : '';
      if (!/[a-zA-Z0-9_]/.test(prev)) {
        i += 1;
        continue;
      }
    }
    if (!inString && ch === '@') {
      const match = /^@([a-zA-Z_][a-zA-Z0-9_]*)/.exec(queryText.slice(i));
      if (match) {
        const name = match[1];
        if (!paramMap.has(name)) {
          throw new Error(`Missing SQL parameter: @${name}`);
        }
        orderedValues.push(paramMap.get(name) ?? null);
        sqlText += '?';
        i += match[0].length;
        continue;
      }
    }
    sqlText += ch;
    i += 1;
  }

  return { sqlText, orderedValues };
}

export async function dbQuery<T = Record<string, unknown>>(
  mssqlSql: string,
  params: QueryParam[] = [],
  sqliteSqlOverride?: string,
): Promise<QueryResult<T>> {
  const engine = getDbEngine();

  if (engine === 'mssql') {
    const pool = await getMssqlPool();
    const req = pool.request();
    for (const p of params) {
      if (p.value === undefined || p.value === null) {
        req.input(p.name, sql.NVarChar, null);
      } else if (typeof p.value === 'boolean') {
        req.input(p.name, sql.Bit, p.value ? 1 : 0);
      } else if (typeof p.value === 'number') {
        if (Number.isInteger(p.value)) {
          req.input(p.name, sql.Int, p.value);
        } else {
          req.input(p.name, sql.Decimal(18, 2), p.value);
        }
      } else {
        req.input(p.name, sql.NVarChar, p.value);
      }
    }
    const result = await req.query(mssqlSql);
    const rows = (result.recordset || []).map((r) => normalizeRow(r as Record<string, unknown>) as T);
    const insertedId =
      rows.length > 0 && typeof (rows[0] as Record<string, unknown>)['id'] === 'number'
        ? ((rows[0] as Record<string, unknown>)['id'] as number)
        : undefined;
    return {
      rows,
      lastInsertId: insertedId,
      rowsAffected: result.rowsAffected?.[0] ?? 0,
    };
  }

  // SQLite engine
  const db = getSqliteDb();
  const targetSql = sqliteSqlOverride ?? mssqlSql;
  const { sqlText, orderedValues } = compileSqliteStatement(targetSql, params);
  const stmt = db.prepare(sqlText);
  const trimmed = sqlText.trimStart().toUpperCase();
  const isSelect = trimmed.startsWith('SELECT') || trimmed.startsWith('WITH') || trimmed.includes('RETURNING');

  if (isSelect) {
    const rawRows = stmt.all(...orderedValues) as Record<string, unknown>[];
    const rows = rawRows.map((r) => normalizeRow(r) as T);
    return { rows };
  }

  const info = stmt.run(...orderedValues);
  return {
    rows: [],
    lastInsertId: typeof info.lastInsertRowid === 'bigint' ? Number(info.lastInsertRowid) : Number(info.lastInsertRowid),
    rowsAffected: Number(info.changes),
  };
}

export async function dbInsert(
  table: string,
  columns: string[],
  params: QueryParam[],
): Promise<number> {
  const colList = columns.join(', ');
  const valList = columns.map((c) => `@${c}`).join(', ');
  const mssqlSql = `INSERT INTO dbo.${table} (${colList}) OUTPUT INSERTED.id VALUES (${valList});`;
  const sqliteSql = `INSERT INTO ${table} (${colList}) VALUES (${valList});`;
  const res = await dbQuery<{ id: number }>(mssqlSql, params, sqliteSql);
  return res.lastInsertId ?? 0;
}


function initSqliteSchemaAndSeed(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS departments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_by TEXT,
      updated_by TEXT
    );

    CREATE TABLE IF NOT EXISTS work_units (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      department_id INTEGER NOT NULL REFERENCES departments(id),
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_by TEXT,
      updated_by TEXT
    );
    CREATE INDEX IF NOT EXISTS IX_work_units_department_id ON work_units(department_id);

    CREATE TABLE IF NOT EXISTS positions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      job_title TEXT NOT NULL,
      level INTEGER NOT NULL DEFAULT 1,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_by TEXT,
      updated_by TEXT
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('admin', 'hcns', 'department_manager', 'viewer')),
      department_id INTEGER REFERENCES departments(id),
      can_view_sensitive INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS employees (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employee_code TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      gender TEXT NOT NULL CHECK (gender IN ('Nam', 'Nữ', 'Khác')),
      date_of_birth TEXT NOT NULL,
      place_of_birth TEXT,
      nationality TEXT NOT NULL DEFAULT 'Việt Nam',
      ethnicity TEXT,
      hometown TEXT,
      education_level TEXT,
      professional_level TEXT,
      major TEXT,
      school_name TEXT,
      id_card_number TEXT NOT NULL,
      id_card_issue_date TEXT,
      id_card_issue_place TEXT,
      permanent_address TEXT,
      current_address TEXT,
      phone TEXT NOT NULL,
      email TEXT,
      marital_status TEXT,
      hire_date TEXT NOT NULL,
      department_id INTEGER NOT NULL REFERENCES departments(id),
      work_unit_id INTEGER NOT NULL REFERENCES work_units(id),
      position_id INTEGER NOT NULL REFERENCES positions(id),
      job_position TEXT,
      direct_manager_id INTEGER REFERENCES employees(id),
      direct_manager_name TEXT,
      employee_type TEXT NOT NULL DEFAULT 'Chính thức',
      work_status TEXT NOT NULL CHECK (work_status IN ('Đang làm việc', 'Thử việc', 'Tạm nghỉ', 'Nghỉ việc')),
      probation_end_date TEXT,
      termination_date TEXT,
      termination_reason TEXT,
      is_deleted INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_by TEXT,
      updated_by TEXT
    );
    CREATE INDEX IF NOT EXISTS IX_employees_code ON employees(employee_code);
    CREATE INDEX IF NOT EXISTS IX_employees_full_name ON employees(full_name);
    CREATE INDEX IF NOT EXISTS IX_employees_department ON employees(department_id);
    CREATE INDEX IF NOT EXISTS IX_employees_work_status ON employees(work_status);
    CREATE INDEX IF NOT EXISTS IX_employees_hire_date ON employees(hire_date);

    CREATE TABLE IF NOT EXISTS employee_contracts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employee_id INTEGER NOT NULL REFERENCES employees(id),
      contract_number TEXT NOT NULL UNIQUE,
      contract_type TEXT NOT NULL,
      signed_date TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT,
      status TEXT NOT NULL CHECK (status IN ('Hiệu lực', 'Sắp hết hạn', 'Hết hạn', 'Đã thanh lý')),
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_by TEXT,
      updated_by TEXT
    );
    CREATE INDEX IF NOT EXISTS IX_contracts_employee_id ON employee_contracts(employee_id);
    CREATE INDEX IF NOT EXISTS IX_contracts_end_date ON employee_contracts(end_date);

    CREATE TABLE IF NOT EXISTS employee_insurances (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employee_id INTEGER NOT NULL REFERENCES employees(id),
      social_insurance_number TEXT NOT NULL,
      start_date TEXT,
      status TEXT NOT NULL CHECK (status IN ('Đang tham gia', 'Chưa tham gia', 'Tạm dừng', 'Đã chốt sổ')),
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_by TEXT,
      updated_by TEXT
    );
    CREATE INDEX IF NOT EXISTS IX_insurances_employee_id ON employee_insurances(employee_id);

    CREATE TABLE IF NOT EXISTS employee_dependents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employee_id INTEGER NOT NULL REFERENCES employees(id),
      full_name TEXT NOT NULL,
      relationship TEXT NOT NULL,
      date_of_birth TEXT,
      id_card_number TEXT,
      tax_code TEXT,
      phone TEXT,
      address TEXT,
      is_tax_dependent INTEGER NOT NULL DEFAULT 0,
      tax_deduction_start TEXT,
      tax_deduction_end TEXT,
      document_status TEXT DEFAULT 'Đủ hồ sơ',
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_by TEXT,
      updated_by TEXT
    );
    CREATE INDEX IF NOT EXISTS IX_dependents_employee_id ON employee_dependents(employee_id);

    CREATE TABLE IF NOT EXISTS employee_documents_checklist (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employee_id INTEGER NOT NULL REFERENCES employees(id),
      document_type TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('Chưa nhận', 'Đã nhận', 'Cần bổ sung', 'Không áp dụng')),
      received_date TEXT,
      confirmed_by TEXT,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_by TEXT,
      updated_by TEXT,
      UNIQUE (employee_id, document_type)
    );
    CREATE INDEX IF NOT EXISTS IX_doc_checklist_employee_id ON employee_documents_checklist(employee_id);

    CREATE TABLE IF NOT EXISTS employee_histories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employee_id INTEGER NOT NULL REFERENCES employees(id),
      effective_date TEXT NOT NULL,
      change_type TEXT NOT NULL,
      from_department TEXT,
      to_department TEXT,
      from_work_unit TEXT,
      to_work_unit TEXT,
      from_position TEXT,
      to_position TEXT,
      description TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_by TEXT
    );
    CREATE INDEX IF NOT EXISTS IX_histories_employee_id ON employee_histories(employee_id);

    CREATE TABLE IF NOT EXISTS employee_salary_histories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employee_id INTEGER NOT NULL REFERENCES employees(id),
      effective_date TEXT NOT NULL,
      base_salary REAL NOT NULL,
      allowance_amount REAL NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'VND',
      reason TEXT,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_by TEXT
    );
    CREATE INDEX IF NOT EXISTS IX_salary_employee_id ON employee_salary_histories(employee_id);

    CREATE TABLE IF NOT EXISTS employee_notes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employee_id INTEGER NOT NULL REFERENCES employees(id),
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      note_type TEXT NOT NULL DEFAULT 'Chung',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_by TEXT,
      updated_by TEXT
    );
    CREATE INDEX IF NOT EXISTS IX_notes_employee_id ON employee_notes(employee_id);

    CREATE TABLE IF NOT EXISTS employee_audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_user_id INTEGER,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_table TEXT NOT NULL,
      entity_id INTEGER,
      employee_id INTEGER,
      summary TEXT NOT NULL,
      changes_json TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS IX_audit_created_at ON employee_audit_logs(created_at DESC);
    CREATE INDEX IF NOT EXISTS IX_audit_employee_id ON employee_audit_logs(employee_id);

    CREATE TABLE IF NOT EXISTS user_report_presets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id),
      report_group TEXT NOT NULL,
      columns_json TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, report_group)
    );
  `);

  // Ensure new profile columns exist on pre-existing SQLite databases
  const existingCols = new Set(
    (db.prepare('PRAGMA table_info(employees)').all() as { name: string }[]).map((c) => c.name),
  );
  for (const col of [
    'ethnicity',
    'hometown',
    'education_level',
    'professional_level',
    'major',
    'school_name',
  ]) {
    if (!existingCols.has(col)) {
      db.exec(`ALTER TABLE employees ADD COLUMN ${col} TEXT;`);
    }
  }

  const existingDepCols = new Set(
    (db.prepare('PRAGMA table_info(employee_dependents)').all() as { name: string }[]).map((c) => c.name),
  );
  for (const col of ['id_card_number', 'tax_code', 'document_status']) {
    if (!existingDepCols.has(col)) {
      db.exec(`ALTER TABLE employee_dependents ADD COLUMN ${col} TEXT;`);
    }
  }

  const deptCount = db.prepare('SELECT COUNT(*) AS cnt FROM departments').get() as { cnt: number };
  if (deptCount.cnt > 0) return;

  // Seed 7 departments, 20 work units, and 9 positions (no sample employees)
  db.exec('BEGIN TRANSACTION;');
  try {
    const insertDept = db.prepare(
      'INSERT INTO departments (code, name, description, created_by) VALUES (?, ?, ?, ?)',
    );
    const dHcns = Number(insertDept.run('PB-HCNS', 'Hành chính Nhân sự', 'Quản lý nhân sự, hành chính, bảo vệ, tạp vụ, bếp ăn', 'system').lastInsertRowid);
    const dTckt = Number(insertDept.run('PB-TCKT', 'Kế toán - Tài chính', 'Kế toán tổng hợp, công nợ, giá thành', 'system').lastInsertRowid);
    const dKd = Number(insertDept.run('PB-KD', 'Kinh doanh - Kế hoạch', 'Kinh doanh, chăm sóc khách hàng, kế hoạch sản xuất', 'system').lastInsertRowid);
    const dSx1 = Number(insertDept.run('PB-SX1', 'Sản xuất Luyện & Tạo hình', 'Lò luyện, Định hình, Khuôn, Gia công', 'system').lastInsertRowid);
    const dSx2 = Number(insertDept.run('PB-SX2', 'Sản xuất Hoàn thiện Bề mặt', 'Mark, Xi mạ, Sơn TĐ', 'system').lastInsertRowid);
    const dQlcl = Number(insertDept.run('PB-QLCL', 'Chất lượng & Kho vận', 'KCS, Kho TP 1, Kho TP 2, Kho thô', 'system').lastInsertRowid);
    const dBt = Number(insertDept.run('PB-BT', 'Kỹ thuật & Bảo dưỡng', 'Bảo dưỡng máy móc, thiết bị nhà xưởng', 'system').lastInsertRowid);

    const insertUnit = db.prepare(
      'INSERT INTO work_units (department_id, code, name, created_by) VALUES (?, ?, ?, ?)',
    );
    const unitsSeed: [number, string, string][] = [
      [dHcns, 'BP-BV', 'Bảo vệ'],
      [dHcns, 'BP-HCNS', 'HCNS'],
      [dTckt, 'BP-KT', 'Kế toán'],
      [dKd, 'BP-KD', 'Kinh doanh'],
      [dKd, 'BP-KH', 'Kế hoạch'],
      [dHcns, 'BP-TV', 'Tạp vụ'],
      [dHcns, 'BP-TVVP', 'Tạp vụ văn phòng'],
      [dHcns, 'BP-NA', 'Nấu ăn'],
      [dSx1, 'BP-LL', 'Lò luyện'],
      [dSx1, 'BP-DH', 'Định hình'],
      [dSx1, 'BP-KHUON', 'Khuôn'],
      [dSx2, 'BP-MARK', 'Mark'],
      [dSx2, 'BP-XM', 'Xi mạ'],
      [dSx2, 'BP-SONTD', 'Sơn TĐ'],
      [dQlcl, 'BP-KCS', 'KCS'],
      [dQlcl, 'BP-KHOTP1', 'Kho TP 1'],
      [dQlcl, 'BP-KHOTP2', 'Kho TP 2'],
      [dQlcl, 'BP-KHOTHO', 'Kho thô'],
      [dSx1, 'BP-GC', 'Gia công'],
      [dBt, 'BP-BD', 'Bảo dưỡng'],
    ];
    for (const [deptId, code, name] of unitsSeed) {
      insertUnit.run(deptId, code, name, 'system');
    }

    const insertPos = db.prepare(
      'INSERT INTO positions (code, name, job_title, level, created_by) VALUES (?, ?, ?, ?, ?)',
    );
    const posSeed: [string, string, string, number][] = [
      ['CV-GD', 'Giám đốc nhà máy', 'Điều hành sản xuất', 5],
      ['CV-TP', 'Trưởng phòng', 'Quản lý phòng ban', 4],
      ['CV-PP', 'Phó phòng', 'Phó quản lý phòng ban', 3],
      ['CV-TT', 'Tổ trưởng', 'Quản lý tổ/bộ phận sản xuất', 3],
      ['CV-CV', 'Chuyên viên', 'Chuyên viên nghiệp vụ', 2],
      ['CV-NV', 'Nhân viên', 'Nhân viên văn phòng / nghiệp vụ', 2],
      ['CV-KT', 'Kỹ thuật viên', 'Kỹ thuật vận hành / bảo dưỡng', 2],
      ['CV-CN', 'Công nhân', 'Công nhân sản xuất trực tiếp', 1],
      ['CV-PV', 'Nhân viên phục vụ', 'Bảo vệ / Tạp vụ / Bếp ăn', 1],
    ];
    for (const [code, name, title, lvl] of posSeed) {
      insertPos.run(code, name, title, lvl, 'system');
    }

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}
