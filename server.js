// server.ts
import "dotenv/config";
import path3 from "node:path";
import express from "express";
import ExcelJS2 from "exceljs";

// src/server/db.ts
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import sql from "mssql";
var mssqlPool = null;
var sqliteDb = null;
function getDbEngine() {
  const server = process.env["DB_SERVER"]?.trim();
  return server ? "mssql" : "sqlite";
}
function getDbConnectionInfo() {
  const engine = getDbEngine();
  return {
    engine,
    server: process.env["DB_SERVER"]?.trim() || null,
    port: Number(process.env["DB_PORT"] || 1433),
    database: engine === "mssql" ? process.env["DB_NAME"]?.trim() || "TungYang_HRM" : "data/tungyang_hrm.db (SQLite Local Preview)",
    encrypt: process.env["DB_ENCRYPT"] === "true",
    trustServerCertificate: process.env["DB_TRUST_SERVER_CERTIFICATE"] !== "false"
  };
}
async function getMssqlPool() {
  if (mssqlPool && mssqlPool.connected) {
    return mssqlPool;
  }
  const server = process.env["DB_SERVER"]?.trim();
  const database = process.env["DB_NAME"]?.trim() || "TungYang_HRM";
  const user = process.env["DB_USER"]?.trim();
  const password = process.env["DB_PASSWORD"] ?? "";
  const port = Number(process.env["DB_PORT"] || 1433);
  const encrypt = process.env["DB_ENCRYPT"] === "true";
  const trustServerCertificate = process.env["DB_TRUST_SERVER_CERTIFICATE"] !== "false";
  const allowLegacyTls = process.env["DB_ALLOW_LEGACY_TLS"] === "true";
  if (!server || !user) {
    throw new Error("Thi\u1EBFu c\u1EA5u h\xECnh k\u1EBFt n\u1ED1i SQL Server (DB_SERVER, DB_USER).");
  }
  const createPool = (legacyTls) => new sql.ConnectionPool({
    server,
    port,
    database,
    user,
    password,
    options: {
      encrypt,
      trustServerCertificate,
      ...legacyTls ? {
        cryptoCredentialsDetails: {
          minVersion: "TLSv1",
          ciphers: "DEFAULT@SECLEVEL=0"
        }
      } : {}
    },
    pool: {
      max: 10,
      min: 0,
      idleTimeoutMillis: 3e4
    }
  });
  const pool = createPool(allowLegacyTls);
  try {
    await pool.connect();
    mssqlPool = pool;
    return mssqlPool;
  } catch (err) {
    await pool.close().catch(() => {
    });
    const message = err instanceof Error ? err.message : String(err);
    const isLegacyTlsMismatch = !allowLegacyTls && trustServerCertificate && /unsupported protocol|0A000102|no protocols available|wrong version number/i.test(message);
    if (isLegacyTlsMismatch) {
      const legacyPool = createPool(true);
      try {
        await legacyPool.connect();
        mssqlPool = legacyPool;
        return mssqlPool;
      } catch (legacyErr) {
        await legacyPool.close().catch(() => {
        });
        mssqlPool = null;
        throw legacyErr;
      }
    }
    mssqlPool = null;
    throw err;
  }
}
function getSqliteDb() {
  if (sqliteDb) return sqliteDb;
  const dataDir = path.resolve(process.cwd(), "data");
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  const dbPath = path.join(dataDir, "tungyang_hrm.db");
  sqliteDb = new DatabaseSync(dbPath);
  sqliteDb.exec("PRAGMA foreign_keys = ON;");
  sqliteDb.exec("PRAGMA journal_mode = WAL;");
  initSqliteSchemaAndSeed(sqliteDb);
  return sqliteDb;
}
function normalizeRow(row) {
  const out = {};
  for (const [key, val] of Object.entries(row)) {
    if (val instanceof Date) {
      out[key] = val.toISOString().slice(0, 10);
    } else if (typeof val === "bigint") {
      out[key] = Number(val);
    } else {
      out[key] = val;
    }
  }
  return out;
}
function compileSqliteStatement(queryText, params) {
  const paramMap = /* @__PURE__ */ new Map();
  for (const p of params) {
    if (p.value === void 0) {
      paramMap.set(p.name, null);
    } else if (typeof p.value === "boolean") {
      paramMap.set(p.name, p.value ? 1 : 0);
    } else {
      paramMap.set(p.name, p.value);
    }
  }
  const orderedValues = [];
  let sqlText = "";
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
    if (!inString && (ch === "N" || ch === "n") && queryText[i + 1] === "'") {
      const prev = i > 0 ? queryText[i - 1] : "";
      if (!/[a-zA-Z0-9_]/.test(prev)) {
        i += 1;
        continue;
      }
    }
    if (!inString && ch === "@") {
      const match = /^@([a-zA-Z_][a-zA-Z0-9_]*)/.exec(queryText.slice(i));
      if (match) {
        const name = match[1];
        if (!paramMap.has(name)) {
          throw new Error(`Missing SQL parameter: @${name}`);
        }
        orderedValues.push(paramMap.get(name) ?? null);
        sqlText += "?";
        i += match[0].length;
        continue;
      }
    }
    sqlText += ch;
    i += 1;
  }
  return { sqlText, orderedValues };
}
async function dbQuery(mssqlSql, params = [], sqliteSqlOverride) {
  const engine = getDbEngine();
  if (engine === "mssql") {
    const pool = await getMssqlPool();
    const req = pool.request();
    for (const p of params) {
      if (p.value === void 0 || p.value === null) {
        req.input(p.name, sql.NVarChar, null);
      } else if (typeof p.value === "boolean") {
        req.input(p.name, sql.Bit, p.value ? 1 : 0);
      } else if (typeof p.value === "number") {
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
    const rows = (result.recordset || []).map((r) => normalizeRow(r));
    const insertedId = rows.length > 0 && typeof rows[0]["id"] === "number" ? rows[0]["id"] : void 0;
    return {
      rows,
      lastInsertId: insertedId,
      rowsAffected: result.rowsAffected?.[0] ?? 0
    };
  }
  const db = getSqliteDb();
  const targetSql = sqliteSqlOverride ?? mssqlSql;
  const { sqlText, orderedValues } = compileSqliteStatement(targetSql, params);
  const stmt = db.prepare(sqlText);
  const trimmed = sqlText.trimStart().toUpperCase();
  const isSelect = trimmed.startsWith("SELECT") || trimmed.startsWith("WITH") || trimmed.includes("RETURNING");
  if (isSelect) {
    const rawRows = stmt.all(...orderedValues);
    const rows = rawRows.map((r) => normalizeRow(r));
    return { rows };
  }
  const info = stmt.run(...orderedValues);
  return {
    rows: [],
    lastInsertId: typeof info.lastInsertRowid === "bigint" ? Number(info.lastInsertRowid) : Number(info.lastInsertRowid),
    rowsAffected: Number(info.changes)
  };
}
async function dbInsert(table, columns, params) {
  const colList = columns.join(", ");
  const valList = columns.map((c) => `@${c}`).join(", ");
  const mssqlSql = `INSERT INTO dbo.${table} (${colList}) OUTPUT INSERTED.id VALUES (${valList});`;
  const sqliteSql = `INSERT INTO ${table} (${colList}) VALUES (${valList});`;
  const res = await dbQuery(mssqlSql, params, sqliteSql);
  return res.lastInsertId ?? 0;
}
function initSqliteSchemaAndSeed(db) {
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
      gender TEXT NOT NULL CHECK (gender IN ('Nam', 'N\u1EEF', 'Kh\xE1c')),
      date_of_birth TEXT NOT NULL,
      place_of_birth TEXT,
      nationality TEXT NOT NULL DEFAULT 'Vi\u1EC7t Nam',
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
      employee_type TEXT NOT NULL DEFAULT 'Ch\xEDnh th\u1EE9c',
      work_status TEXT NOT NULL CHECK (work_status IN ('\u0110ang l\xE0m vi\u1EC7c', 'Th\u1EED vi\u1EC7c', 'T\u1EA1m ngh\u1EC9', 'Ngh\u1EC9 vi\u1EC7c')),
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
      status TEXT NOT NULL CHECK (status IN ('Hi\u1EC7u l\u1EF1c', 'S\u1EAFp h\u1EBFt h\u1EA1n', 'H\u1EBFt h\u1EA1n', '\u0110\xE3 thanh l\xFD')),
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
      status TEXT NOT NULL CHECK (status IN ('\u0110ang tham gia', 'Ch\u01B0a tham gia', 'T\u1EA1m d\u1EEBng', '\u0110\xE3 ch\u1ED1t s\u1ED5')),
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
      phone TEXT,
      address TEXT,
      is_tax_dependent INTEGER NOT NULL DEFAULT 0,
      tax_deduction_start TEXT,
      tax_deduction_end TEXT,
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
      status TEXT NOT NULL CHECK (status IN ('Ch\u01B0a nh\u1EADn', '\u0110\xE3 nh\u1EADn', 'C\u1EA7n b\u1ED5 sung', 'Kh\xF4ng \xE1p d\u1EE5ng')),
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
  `);
  const existingCols = new Set(
    db.prepare("PRAGMA table_info(employees)").all().map((c) => c.name)
  );
  for (const col of [
    "ethnicity",
    "hometown",
    "education_level",
    "professional_level",
    "major",
    "school_name"
  ]) {
    if (!existingCols.has(col)) {
      db.exec(`ALTER TABLE employees ADD COLUMN ${col} TEXT;`);
    }
  }
  const deptCount = db.prepare("SELECT COUNT(*) AS cnt FROM departments").get();
  if (deptCount.cnt > 0) return;
  db.exec("BEGIN TRANSACTION;");
  try {
    const insertDept = db.prepare(
      "INSERT INTO departments (code, name, description, created_by) VALUES (?, ?, ?, ?)"
    );
    const dHcns = Number(insertDept.run("PB-HCNS", "H\xE0nh ch\xEDnh Nh\xE2n s\u1EF1", "Qu\u1EA3n l\xFD nh\xE2n s\u1EF1, h\xE0nh ch\xEDnh, b\u1EA3o v\u1EC7, t\u1EA1p v\u1EE5, b\u1EBFp \u0103n", "system").lastInsertRowid);
    const dTckt = Number(insertDept.run("PB-TCKT", "K\u1EBF to\xE1n - T\xE0i ch\xEDnh", "K\u1EBF to\xE1n t\u1ED5ng h\u1EE3p, c\xF4ng n\u1EE3, gi\xE1 th\xE0nh", "system").lastInsertRowid);
    const dKd = Number(insertDept.run("PB-KD", "Kinh doanh - K\u1EBF ho\u1EA1ch", "Kinh doanh, ch\u0103m s\xF3c kh\xE1ch h\xE0ng, k\u1EBF ho\u1EA1ch s\u1EA3n xu\u1EA5t", "system").lastInsertRowid);
    const dSx1 = Number(insertDept.run("PB-SX1", "S\u1EA3n xu\u1EA5t Luy\u1EC7n & T\u1EA1o h\xECnh", "L\xF2 luy\u1EC7n, \u0110\u1ECBnh h\xECnh, Khu\xF4n, Gia c\xF4ng", "system").lastInsertRowid);
    const dSx2 = Number(insertDept.run("PB-SX2", "S\u1EA3n xu\u1EA5t Ho\xE0n thi\u1EC7n B\u1EC1 m\u1EB7t", "Mark, Xi m\u1EA1, S\u01A1n T\u0110", "system").lastInsertRowid);
    const dQlcl = Number(insertDept.run("PB-QLCL", "Ch\u1EA5t l\u01B0\u1EE3ng & Kho v\u1EADn", "KCS, Kho TP 1, Kho TP 2, Kho th\xF4", "system").lastInsertRowid);
    const dBt = Number(insertDept.run("PB-BT", "K\u1EF9 thu\u1EADt & B\u1EA3o d\u01B0\u1EE1ng", "B\u1EA3o d\u01B0\u1EE1ng m\xE1y m\xF3c, thi\u1EBFt b\u1ECB nh\xE0 x\u01B0\u1EDFng", "system").lastInsertRowid);
    const insertUnit = db.prepare(
      "INSERT INTO work_units (department_id, code, name, created_by) VALUES (?, ?, ?, ?)"
    );
    const unitsSeed = [
      [dHcns, "BP-BV", "B\u1EA3o v\u1EC7"],
      [dHcns, "BP-HCNS", "HCNS"],
      [dTckt, "BP-KT", "K\u1EBF to\xE1n"],
      [dKd, "BP-KD", "Kinh doanh"],
      [dKd, "BP-KH", "K\u1EBF ho\u1EA1ch"],
      [dHcns, "BP-TV", "T\u1EA1p v\u1EE5"],
      [dHcns, "BP-TVVP", "T\u1EA1p v\u1EE5 v\u0103n ph\xF2ng"],
      [dHcns, "BP-NA", "N\u1EA5u \u0103n"],
      [dSx1, "BP-LL", "L\xF2 luy\u1EC7n"],
      [dSx1, "BP-DH", "\u0110\u1ECBnh h\xECnh"],
      [dSx1, "BP-KHUON", "Khu\xF4n"],
      [dSx2, "BP-MARK", "Mark"],
      [dSx2, "BP-XM", "Xi m\u1EA1"],
      [dSx2, "BP-SONTD", "S\u01A1n T\u0110"],
      [dQlcl, "BP-KCS", "KCS"],
      [dQlcl, "BP-KHOTP1", "Kho TP 1"],
      [dQlcl, "BP-KHOTP2", "Kho TP 2"],
      [dQlcl, "BP-KHOTHO", "Kho th\xF4"],
      [dSx1, "BP-GC", "Gia c\xF4ng"],
      [dBt, "BP-BD", "B\u1EA3o d\u01B0\u1EE1ng"]
    ];
    for (const [deptId, code, name] of unitsSeed) {
      insertUnit.run(deptId, code, name, "system");
    }
    const insertPos = db.prepare(
      "INSERT INTO positions (code, name, job_title, level, created_by) VALUES (?, ?, ?, ?, ?)"
    );
    const posSeed = [
      ["CV-GD", "Gi\xE1m \u0111\u1ED1c nh\xE0 m\xE1y", "\u0110i\u1EC1u h\xE0nh s\u1EA3n xu\u1EA5t", 5],
      ["CV-TP", "Tr\u01B0\u1EDFng ph\xF2ng", "Qu\u1EA3n l\xFD ph\xF2ng ban", 4],
      ["CV-PP", "Ph\xF3 ph\xF2ng", "Ph\xF3 qu\u1EA3n l\xFD ph\xF2ng ban", 3],
      ["CV-TT", "T\u1ED5 tr\u01B0\u1EDFng", "Qu\u1EA3n l\xFD t\u1ED5/b\u1ED9 ph\u1EADn s\u1EA3n xu\u1EA5t", 3],
      ["CV-CV", "Chuy\xEAn vi\xEAn", "Chuy\xEAn vi\xEAn nghi\u1EC7p v\u1EE5", 2],
      ["CV-NV", "Nh\xE2n vi\xEAn", "Nh\xE2n vi\xEAn v\u0103n ph\xF2ng / nghi\u1EC7p v\u1EE5", 2],
      ["CV-KT", "K\u1EF9 thu\u1EADt vi\xEAn", "K\u1EF9 thu\u1EADt v\u1EADn h\xE0nh / b\u1EA3o d\u01B0\u1EE1ng", 2],
      ["CV-CN", "C\xF4ng nh\xE2n", "C\xF4ng nh\xE2n s\u1EA3n xu\u1EA5t tr\u1EF1c ti\u1EBFp", 1],
      ["CV-PV", "Nh\xE2n vi\xEAn ph\u1EE5c v\u1EE5", "B\u1EA3o v\u1EC7 / T\u1EA1p v\u1EE5 / B\u1EBFp \u0103n", 1]
    ];
    for (const [code, name, title, lvl] of posSeed) {
      insertPos.run(code, name, title, lvl, "system");
    }
    db.exec("COMMIT;");
  } catch (err) {
    db.exec("ROLLBACK;");
    throw err;
  }
}

// src/server/excelImport.ts
import ExcelJS from "exceljs";

// src/server/security.ts
import crypto from "node:crypto";
import fs2 from "node:fs";
import path2 from "node:path";
var cachedSecret = null;
function getSessionSecret() {
  const envSecret = process.env["SESSION_SECRET"]?.trim();
  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }
  if (cachedSecret) {
    return cachedSecret;
  }
  try {
    const dataDir = path2.resolve(process.cwd(), "data");
    const secretFile = path2.join(dataDir, ".session_secret");
    if (fs2.existsSync(secretFile)) {
      const existing = fs2.readFileSync(secretFile, "utf8").trim();
      if (existing.length >= 32) {
        cachedSecret = existing;
        return cachedSecret;
      }
    }
    if (!fs2.existsSync(dataDir)) {
      fs2.mkdirSync(dataDir, { recursive: true });
    }
    const generated = crypto.randomBytes(32).toString("hex");
    fs2.writeFileSync(secretFile, generated, { mode: 384 });
    cachedSecret = generated;
    return cachedSecret;
  } catch {
    cachedSecret = crypto.randomBytes(32).toString("hex");
    return cachedSecret;
  }
}
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}
function verifyPassword(password, storedHash) {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, "hex");
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}
function verifyAdminPasscode(inputPasscode) {
  const configured = process.env["ADMIN_PASSCODE"]?.trim();
  if (!configured) return false;
  const a = crypto.createHash("sha256").update(inputPasscode).digest();
  const b = crypto.createHash("sha256").update(configured).digest();
  return crypto.timingSafeEqual(a, b);
}
function signSessionToken(userId, role) {
  const payload = {
    uid: userId,
    role,
    exp: Date.now() + 1e3 * 60 * 60 * 24 * 7
    // 7 days
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", getSessionSecret()).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}
function verifySessionToken(token) {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto.createHmac("sha256", getSessionSecret()).update(encoded).digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (!payload || typeof payload.uid !== "number" || typeof payload.exp !== "number") {
      return null;
    }
    if (Date.now() > payload.exp) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}
function maskIdCard(cccd) {
  if (!cccd) return "\u2014";
  const cleaned = cccd.trim();
  if (cleaned.length <= 4) return "****";
  return `${"*".repeat(Math.max(4, cleaned.length - 4))}${cleaned.slice(-4)}`;
}
function canViewSensitive(user) {
  return user.role === "admin" || user.role === "hcns" || Boolean(user.can_view_sensitive);
}
function canWriteEmployees(user) {
  return user.role === "admin" || user.role === "hcns";
}
function canManageCatalogs(user) {
  return user.role === "admin" || user.role === "hcns";
}
function canManageUsers(user) {
  return user.role === "admin";
}
function canViewAuditLogs(user) {
  return user.role === "admin";
}
function canExportReports(user) {
  return user.role === "admin" || user.role === "hcns" || user.role === "department_manager";
}
function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// src/types/hrm.ts
var PAPER_DOCUMENT_TYPES = [
  "CCCD b\u1EA3n sao",
  "S\u01A1 y\u1EBFu l\xFD l\u1ECBch",
  "Gi\u1EA5y kh\xE1m s\u1EE9c kh\u1ECFe",
  "B\u1EB1ng c\u1EA5p",
  "Ch\u1EE9ng ch\u1EC9",
  "\u0110\u01A1n xin vi\u1EC7c",
  "Gi\u1EA5y khai sinh",
  "\u1EA2nh th\u1EBB"
];

// src/server/repository.ts
function daysBetweenToday(isoDate) {
  if (!isoDate) return null;
  const target = (/* @__PURE__ */ new Date(`${isoDate.slice(0, 10)}T00:00:00Z`)).getTime();
  if (Number.isNaN(target)) return null;
  const now = /* @__PURE__ */ new Date();
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((target - todayUtc) / (1e3 * 60 * 60 * 24));
}
function calculateTenureLabel(hireDate) {
  if (!hireDate) return "\u2014";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(hireDate.trim());
  if (!m) return "\u2014";
  const sy = Number(m[1]);
  const sm = Number(m[2]);
  const sd = Number(m[3]);
  const now = /* @__PURE__ */ new Date();
  const ey = now.getUTCFullYear();
  const em = now.getUTCMonth() + 1;
  const ed = now.getUTCDate();
  if (ey < sy || ey === sy && em < sm || ey === sy && em === sm && ed < sd) {
    return "Ch\u01B0a \u0111\u1EBFn ng\xE0y v\xE0o";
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
  if (years > 0 && months > 0) return `${years} n\u0103m ${months} th\xE1ng`;
  if (years > 0) return `${years} n\u0103m`;
  if (months > 0) return `${months} th\xE1ng`;
  return `${days} ng\xE0y`;
}
async function isSystemInitialized() {
  const engine = getDbEngine();
  const sql2 = engine === "mssql" ? `SELECT COUNT(1) AS cnt FROM dbo.users WHERE role = N'admin' AND is_active = 1;` : `SELECT COUNT(1) AS cnt FROM users WHERE role = 'admin' AND is_active = 1;`;
  const res = await dbQuery(sql2);
  return Number(res.rows[0]?.cnt ?? 0) > 0;
}
async function getUserById(userId) {
  const engine = getDbEngine();
  const sql2 = engine === "mssql" ? `SELECT u.id, u.username, u.full_name, u.email, u.role, u.department_id, d.name AS department_name, u.can_view_sensitive, u.is_active, u.created_at
         FROM dbo.users u
         LEFT JOIN dbo.departments d ON d.id = u.department_id
         WHERE u.id = @id;` : `SELECT u.id, u.username, u.full_name, u.email, u.role, u.department_id, d.name AS department_name, u.can_view_sensitive, u.is_active, u.created_at
         FROM users u
         LEFT JOIN departments d ON d.id = u.department_id
         WHERE u.id = @id;`;
  const res = await dbQuery(
    sql2,
    [{ name: "id", value: userId }]
  );
  const row = res.rows[0];
  if (!row) return null;
  return {
    ...row,
    can_view_sensitive: Boolean(row.can_view_sensitive),
    is_active: Boolean(row.is_active)
  };
}
async function findUserForLogin(usernameOrEmail) {
  const engine = getDbEngine();
  const sql2 = engine === "mssql" ? `SELECT u.id, u.username, u.full_name, u.email, u.password_hash, u.role, u.department_id, d.name AS department_name, u.can_view_sensitive, u.is_active
         FROM dbo.users u
         LEFT JOIN dbo.departments d ON d.id = u.department_id
         WHERE u.username = @ident OR u.email = @ident;` : `SELECT u.id, u.username, u.full_name, u.email, u.password_hash, u.role, u.department_id, d.name AS department_name, u.can_view_sensitive, u.is_active
         FROM users u
         LEFT JOIN departments d ON d.id = u.department_id
         WHERE u.username = @ident OR u.email = @ident;`;
  const res = await dbQuery(
    sql2,
    [{ name: "ident", value: usernameOrEmail.trim() }]
  );
  const row = res.rows[0];
  if (!row) return null;
  return {
    ...row,
    can_view_sensitive: Boolean(row.can_view_sensitive),
    is_active: Boolean(row.is_active)
  };
}
async function createUserAccount(input) {
  const passwordHash = hashPassword(input.password);
  return dbInsert(
    "users",
    ["username", "full_name", "email", "password_hash", "role", "department_id", "can_view_sensitive", "is_active"],
    [
      { name: "username", value: input.username.trim() },
      { name: "full_name", value: input.full_name.trim() },
      { name: "email", value: input.email.trim().toLowerCase() },
      { name: "password_hash", value: passwordHash },
      { name: "role", value: input.role },
      { name: "department_id", value: input.department_id },
      { name: "can_view_sensitive", value: input.can_view_sensitive },
      { name: "is_active", value: true }
    ]
  );
}
async function listUsers() {
  const engine = getDbEngine();
  const sql2 = engine === "mssql" ? `SELECT u.id, u.username, u.full_name, u.email, u.role, u.department_id, d.name AS department_name, u.can_view_sensitive, u.is_active, u.created_at
         FROM dbo.users u
         LEFT JOIN dbo.departments d ON d.id = u.department_id
         ORDER BY u.id ASC;` : `SELECT u.id, u.username, u.full_name, u.email, u.role, u.department_id, d.name AS department_name, u.can_view_sensitive, u.is_active, u.created_at
         FROM users u
         LEFT JOIN departments d ON d.id = u.department_id
         ORDER BY u.id ASC;`;
  const res = await dbQuery(sql2);
  return res.rows.map((r) => ({
    ...r,
    can_view_sensitive: Boolean(r.can_view_sensitive),
    is_active: Boolean(r.is_active)
  }));
}
async function updateUserAccount(id, data) {
  const engine = getDbEngine();
  const table = engine === "mssql" ? "dbo.users" : "users";
  const nowExpr = engine === "mssql" ? "SYSUTCDATETIME()" : "datetime('now')";
  if (data.new_password && data.new_password.trim().length >= 6) {
    const hash = hashPassword(data.new_password.trim());
    await dbQuery(
      `UPDATE ${table}
       SET full_name = @full_name, role = @role, department_id = @department_id,
           can_view_sensitive = @can_view_sensitive, is_active = @is_active,
           password_hash = @password_hash, updated_at = ${nowExpr}
       WHERE id = @id;`,
      [
        { name: "id", value: id },
        { name: "full_name", value: data.full_name.trim() },
        { name: "role", value: data.role },
        { name: "department_id", value: data.department_id },
        { name: "can_view_sensitive", value: data.can_view_sensitive },
        { name: "is_active", value: data.is_active },
        { name: "password_hash", value: hash }
      ]
    );
  } else {
    await dbQuery(
      `UPDATE ${table}
       SET full_name = @full_name, role = @role, department_id = @department_id,
           can_view_sensitive = @can_view_sensitive, is_active = @is_active,
           updated_at = ${nowExpr}
       WHERE id = @id;`,
      [
        { name: "id", value: id },
        { name: "full_name", value: data.full_name.trim() },
        { name: "role", value: data.role },
        { name: "department_id", value: data.department_id },
        { name: "can_view_sensitive", value: data.can_view_sensitive },
        { name: "is_active", value: data.is_active }
      ]
    );
  }
}
async function writeAuditLog(entry) {
  await dbInsert(
    "employee_audit_logs",
    [
      "actor_user_id",
      "actor_name",
      "actor_role",
      "action",
      "entity_table",
      "entity_id",
      "employee_id",
      "summary",
      "changes_json"
    ],
    [
      { name: "actor_user_id", value: entry.actor_user_id },
      { name: "actor_name", value: entry.actor_name },
      { name: "actor_role", value: entry.actor_role },
      { name: "action", value: entry.action },
      { name: "entity_table", value: entry.entity_table },
      { name: "entity_id", value: entry.entity_id ?? null },
      { name: "employee_id", value: entry.employee_id ?? null },
      { name: "summary", value: entry.summary },
      { name: "changes_json", value: entry.changes_json ? JSON.stringify(entry.changes_json) : null }
    ]
  );
}
async function listAuditLogs(limitCount = 150) {
  const engine = getDbEngine();
  const sql2 = engine === "mssql" ? `SELECT TOP (@lim) id, actor_user_id, actor_name, actor_role, action, entity_table, entity_id, employee_id, summary, changes_json, created_at
         FROM dbo.employee_audit_logs
         ORDER BY created_at DESC, id DESC;` : `SELECT id, actor_user_id, actor_name, actor_role, action, entity_table, entity_id, employee_id, summary, changes_json, created_at
         FROM employee_audit_logs
         ORDER BY created_at DESC, id DESC
         LIMIT @lim;`;
  const res = await dbQuery(sql2, [{ name: "lim", value: limitCount }]);
  return res.rows;
}
async function getCatalogs() {
  const engine = getDbEngine();
  const prefix = engine === "mssql" ? "dbo." : "";
  const deptRes = await dbQuery(`
    SELECT d.id, d.code, d.name, d.description, d.is_active, d.created_at, d.updated_at,
      (SELECT COUNT(1) FROM ${prefix}employees e WHERE e.department_id = d.id AND e.is_deleted = 0 AND e.work_status != N'Ngh\u1EC9 vi\u1EC7c') AS employee_count
    FROM ${prefix}departments d
    ORDER BY d.id ASC;
  `);
  const unitRes = await dbQuery(`
    SELECT w.id, w.department_id, d.name AS department_name, w.code, w.name, w.is_active, w.created_at, w.updated_at,
      (SELECT COUNT(1) FROM ${prefix}employees e WHERE e.work_unit_id = w.id AND e.is_deleted = 0 AND e.work_status != N'Ngh\u1EC9 vi\u1EC7c') AS employee_count
    FROM ${prefix}work_units w
    INNER JOIN ${prefix}departments d ON d.id = w.department_id
    ORDER BY w.department_id ASC, w.name ASC;
  `);
  const posRes = await dbQuery(`
    SELECT id, code, name, job_title, level, is_active, created_at, updated_at
    FROM ${prefix}positions
    ORDER BY level DESC, name ASC;
  `);
  return {
    departments: deptRes.rows.map((d) => ({ ...d, is_active: Boolean(d.is_active) })),
    workUnits: unitRes.rows.map((w) => ({ ...w, is_active: Boolean(w.is_active) })),
    positions: posRes.rows.map((p) => ({ ...p, is_active: Boolean(p.is_active) }))
  };
}
async function getDashboardMetrics(scopeDepartmentId) {
  const engine = getDbEngine();
  const prefix = engine === "mssql" ? "dbo." : "";
  const whereScope = scopeDepartmentId ? "AND e.department_id = @deptScope" : "";
  const params = scopeDepartmentId ? [{ name: "deptScope", value: scopeDepartmentId }] : [];
  const empRes = await dbQuery(
    `SELECT e.id, e.employee_code, e.full_name, e.gender, e.hire_date, e.work_status,
            e.probation_end_date, e.termination_date,
            d.name AS department_name, w.name AS work_unit_name,
            (SELECT COUNT(1) FROM ${prefix}employee_documents_checklist dc
             WHERE dc.employee_id = e.id AND dc.status IN (N'Ch\u01B0a nh\u1EADn', N'C\u1EA7n b\u1ED5 sung')) AS missing_docs
     FROM ${prefix}employees e
     INNER JOIN ${prefix}departments d ON d.id = e.department_id
     INNER JOIN ${prefix}work_units w ON w.id = e.work_unit_id
     WHERE e.is_deleted = 0 ${whereScope};`,
    params
  );
  const contractRes = await dbQuery(
    `SELECT c.employee_id, e.employee_code, e.full_name, d.name AS department_name,
            c.contract_number, c.contract_type, c.end_date, c.status
     FROM ${prefix}employee_contracts c
     INNER JOIN ${prefix}employees e ON e.id = c.employee_id
     INNER JOIN ${prefix}departments d ON d.id = e.department_id
     WHERE e.is_deleted = 0 AND e.work_status != N'Ngh\u1EC9 vi\u1EC7c'
       AND c.status IN (N'Hi\u1EC7u l\u1EF1c', N'S\u1EAFp h\u1EBFt h\u1EA1n')
       AND c.end_date IS NOT NULL ${whereScope};`,
    params
  );
  const now = /* @__PURE__ */ new Date();
  const currentMonthPrefix = now.toISOString().slice(0, 7);
  const employees = empRes.rows;
  const totalEmployees = employees.length;
  const activeEmployees = employees.filter((e) => e.work_status === "\u0110ang l\xE0m vi\u1EC7c").length;
  const probationEmployees = employees.filter((e) => e.work_status === "Th\u1EED vi\u1EC7c").length;
  const resignedEmployees = employees.filter((e) => e.work_status === "Ngh\u1EC9 vi\u1EC7c").length;
  const newHiresThisMonth = employees.filter((e) => e.hire_date?.startsWith(currentMonthPrefix)).length;
  const incompleteProfilesCount = employees.filter(
    (e) => e.work_status !== "Ngh\u1EC9 vi\u1EC7c" && Number(e.missing_docs) > 0
  ).length;
  const expiringContracts = contractRes.rows.map((c) => ({
    ...c,
    end_date: c.end_date || "",
    days_remaining: daysBetweenToday(c.end_date) ?? 999
  })).filter((c) => c.days_remaining >= 0 && c.days_remaining <= 30).sort((a, b) => a.days_remaining - b.days_remaining);
  const probationDueList = employees.filter((e) => e.work_status === "Th\u1EED vi\u1EC7c" && e.probation_end_date).map((e) => ({
    employee_id: e.id,
    employee_code: e.employee_code,
    full_name: e.full_name,
    department_name: e.department_name,
    work_unit_name: e.work_unit_name,
    hire_date: e.hire_date,
    probation_end_date: e.probation_end_date,
    days_remaining: daysBetweenToday(e.probation_end_date) ?? 999
  })).filter((e) => e.days_remaining >= -7 && e.days_remaining <= 15).sort((a, b) => a.days_remaining - b.days_remaining);
  const deptCounts = /* @__PURE__ */ new Map();
  const genderCounts = /* @__PURE__ */ new Map();
  const statusCounts = /* @__PURE__ */ new Map();
  for (const e of employees) {
    if (e.work_status !== "Ngh\u1EC9 vi\u1EC7c") {
      deptCounts.set(e.department_name, (deptCounts.get(e.department_name) ?? 0) + 1);
      genderCounts.set(e.gender, (genderCounts.get(e.gender) ?? 0) + 1);
    }
    statusCounts.set(e.work_status, (statusCounts.get(e.work_status) ?? 0) + 1);
  }
  const monthlyMovement = [];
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
      probationDueCount: probationDueList.length
    },
    byDepartment: Array.from(deptCounts.entries()).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
    byGender: Array.from(genderCounts.entries()).map(([gender, count]) => ({ gender, count })),
    byStatus: Array.from(statusCounts.entries()).map(([status, count]) => ({ status, count })),
    monthlyMovement,
    expiringContracts,
    probationDueList
  };
}
async function queryEmployees(filters) {
  const engine = getDbEngine();
  const prefix = engine === "mssql" ? "dbo." : "";
  const conditions = ["e.is_deleted = 0"];
  const params = [];
  if (filters.scopeDepartmentId) {
    conditions.push("e.department_id = @scopeDeptId");
    params.push({ name: "scopeDeptId", value: filters.scopeDepartmentId });
  } else if (filters.departmentId) {
    conditions.push("e.department_id = @deptId");
    params.push({ name: "deptId", value: filters.departmentId });
  }
  if (filters.workUnitId) {
    conditions.push("e.work_unit_id = @unitId");
    params.push({ name: "unitId", value: filters.workUnitId });
  }
  if (filters.status) {
    conditions.push("e.work_status = @status");
    params.push({ name: "status", value: filters.status });
  }
  if (filters.hireFrom) {
    conditions.push("e.hire_date >= @hireFrom");
    params.push({ name: "hireFrom", value: filters.hireFrom });
  }
  if (filters.hireTo) {
    conditions.push("e.hire_date <= @hireTo");
    params.push({ name: "hireTo", value: filters.hireTo });
  }
  if (filters.search && filters.search.trim()) {
    conditions.push(
      "(LOWER(e.employee_code) LIKE LOWER(@search) OR LOWER(e.full_name) LIKE LOWER(@search) OR e.phone LIKE @search)"
    );
    params.push({ name: "search", value: `%${filters.search.trim()}%` });
  }
  const whereClause = conditions.join(" AND ");
  const sortColumns = {
    employee_code: "e.employee_code",
    full_name: "e.full_name",
    date_of_birth: "e.date_of_birth",
    department_name: "d.name",
    hire_date: "e.hire_date",
    work_status: "e.work_status"
  };
  const orderCol = sortColumns[filters.sortBy || "employee_code"] || "e.employee_code";
  const orderDir = filters.sortDir === "desc" ? "DESC" : "ASC";
  const page = Math.max(1, Number(filters.page || 1));
  const pageSize = Math.min(200, Math.max(1, Number(filters.pageSize || 15)));
  const offset = (page - 1) * pageSize;
  const countRes = await dbQuery(
    `SELECT COUNT(1) AS cnt FROM ${prefix}employees e WHERE ${whereClause};`,
    params
  );
  const total = Number(countRes.rows[0]?.cnt ?? 0);
  const pagedParams = [...params, { name: "offset", value: offset }, { name: "pageSize", value: pageSize }];
  const mssqlList = `
    SELECT e.id, e.employee_code, e.full_name, e.gender, e.date_of_birth, e.phone, e.id_card_number,
           e.department_id, d.name AS department_name, e.work_unit_id, w.name AS work_unit_name,
           e.position_id, p.name AS position_name, e.job_position, e.hire_date, e.work_status, e.probation_end_date,
           (SELECT TOP 1 c.contract_type FROM dbo.employee_contracts c WHERE c.employee_id = e.id ORDER BY c.start_date DESC, c.id DESC) AS contract_type,
           (SELECT TOP 1 c.end_date FROM dbo.employee_contracts c WHERE c.employee_id = e.id AND c.status IN (N'Hi\u1EC7u l\u1EF1c', N'S\u1EAFp h\u1EBFt h\u1EA1n') ORDER BY c.end_date ASC) AS contract_end_date,
           (SELECT COUNT(1) FROM dbo.employee_documents_checklist dc WHERE dc.employee_id = e.id AND dc.status IN (N'Ch\u01B0a nh\u1EADn', N'C\u1EA7n b\u1ED5 sung')) AS missing_docs_count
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
           (SELECT c.end_date FROM employee_contracts c WHERE c.employee_id = e.id AND c.status IN ('Hi\u1EC7u l\u1EF1c', 'S\u1EAFp h\u1EBFt h\u1EA1n') ORDER BY c.end_date ASC LIMIT 1) AS contract_end_date,
           (SELECT COUNT(1) FROM employee_documents_checklist dc WHERE dc.employee_id = e.id AND dc.status IN ('Ch\u01B0a nh\u1EADn', 'C\u1EA7n b\u1ED5 sung')) AS missing_docs_count
    FROM employees e
    INNER JOIN departments d ON d.id = e.department_id
    INNER JOIN work_units w ON w.id = e.work_unit_id
    INNER JOIN positions p ON p.id = e.position_id
    WHERE ${whereClause}
    ORDER BY ${orderCol} ${orderDir}
    LIMIT @pageSize OFFSET @offset;
  `;
  const listRes = await dbQuery(mssqlList, pagedParams, sqliteList);
  const items = listRes.rows.map((r) => {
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
      expiring_contract_days: days !== null && days >= 0 && days <= 30 ? days : null
    };
  });
  return { items, total };
}
async function getEmployeeDetail(id, allowSensitive) {
  const engine = getDbEngine();
  const prefix = engine === "mssql" ? "dbo." : "";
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
  const res = await dbQuery(mssqlSql, [{ name: "id", value: id }], sqliteSql);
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
      permanent_address: "\u0110\xE3 \u1EA9n theo ph\xE2n quy\u1EC1n",
      current_address: "\u0110\xE3 \u1EA9n theo ph\xE2n quy\u1EC1n",
      sensitive_redacted: true
    };
  }
  return { ...emp, tenure_label, sensitive_redacted: false };
}
async function createEmployeeRecord(data, actorName) {
  const normalizedCode = data.employee_code.trim().toUpperCase();
  const empId = await dbInsert(
    "employees",
    [
      "employee_code",
      "full_name",
      "gender",
      "date_of_birth",
      "place_of_birth",
      "nationality",
      "ethnicity",
      "hometown",
      "education_level",
      "professional_level",
      "major",
      "school_name",
      "id_card_number",
      "id_card_issue_date",
      "id_card_issue_place",
      "permanent_address",
      "current_address",
      "phone",
      "email",
      "marital_status",
      "hire_date",
      "department_id",
      "work_unit_id",
      "position_id",
      "job_position",
      "direct_manager_name",
      "employee_type",
      "work_status",
      "probation_end_date",
      "termination_date",
      "termination_reason",
      "created_by",
      "updated_by"
    ],
    [
      { name: "employee_code", value: normalizedCode },
      { name: "full_name", value: data.full_name.trim() },
      { name: "gender", value: data.gender },
      { name: "date_of_birth", value: data.date_of_birth },
      { name: "place_of_birth", value: data.place_of_birth || null },
      { name: "nationality", value: data.nationality || "Vi\u1EC7t Nam" },
      { name: "ethnicity", value: data.ethnicity || null },
      { name: "hometown", value: data.hometown || null },
      { name: "education_level", value: data.education_level || null },
      { name: "professional_level", value: data.professional_level || null },
      { name: "major", value: data.major || null },
      { name: "school_name", value: data.school_name || null },
      { name: "id_card_number", value: data.id_card_number.trim() },
      { name: "id_card_issue_date", value: data.id_card_issue_date || null },
      { name: "id_card_issue_place", value: data.id_card_issue_place || null },
      { name: "permanent_address", value: data.permanent_address || null },
      { name: "current_address", value: data.current_address || null },
      { name: "phone", value: data.phone.trim() },
      { name: "email", value: data.email || null },
      { name: "marital_status", value: data.marital_status || null },
      { name: "hire_date", value: data.hire_date },
      { name: "department_id", value: data.department_id },
      { name: "work_unit_id", value: data.work_unit_id },
      { name: "position_id", value: data.position_id },
      { name: "job_position", value: data.job_position || null },
      { name: "direct_manager_name", value: data.direct_manager_name || null },
      { name: "employee_type", value: data.employee_type || "Ch\xEDnh th\u1EE9c" },
      { name: "work_status", value: data.work_status },
      { name: "probation_end_date", value: data.probation_end_date || null },
      { name: "termination_date", value: data.termination_date || null },
      { name: "termination_reason", value: data.termination_reason || null },
      { name: "created_by", value: actorName },
      { name: "updated_by", value: actorName }
    ]
  );
  for (const docType of PAPER_DOCUMENT_TYPES) {
    await dbInsert(
      "employee_documents_checklist",
      ["employee_id", "document_type", "status", "created_by", "updated_by"],
      [
        { name: "employee_id", value: empId },
        { name: "document_type", value: docType },
        { name: "status", value: "Ch\u01B0a nh\u1EADn" },
        { name: "created_by", value: actorName },
        { name: "updated_by", value: actorName }
      ]
    );
  }
  if (data.contract && (data.contract.contract_type || data.contract.end_date)) {
    const daysLeft = daysBetweenToday(data.contract.end_date);
    const cStatus = daysLeft === null ? "Hi\u1EC7u l\u1EF1c" : daysLeft < 0 ? "H\u1EBFt h\u1EA1n" : daysLeft <= 30 ? "S\u1EAFp h\u1EBFt h\u1EA1n" : "Hi\u1EC7u l\u1EF1c";
    await dbInsert(
      "employee_contracts",
      [
        "employee_id",
        "contract_number",
        "contract_type",
        "signed_date",
        "start_date",
        "end_date",
        "status",
        "created_by",
        "updated_by"
      ],
      [
        { name: "employee_id", value: empId },
        { name: "contract_number", value: `HD-${normalizedCode}-01` },
        { name: "contract_type", value: data.contract.contract_type || "H\u1EE3p \u0111\u1ED3ng lao \u0111\u1ED9ng" },
        { name: "signed_date", value: data.hire_date },
        { name: "start_date", value: data.hire_date },
        { name: "end_date", value: data.contract.end_date || null },
        { name: "status", value: cStatus },
        { name: "created_by", value: actorName },
        { name: "updated_by", value: actorName }
      ]
    );
  }
  const cat = await getCatalogs();
  const deptName = cat.departments.find((d) => d.id === data.department_id)?.name ?? "";
  const unitName = cat.workUnits.find((w) => w.id === data.work_unit_id)?.name ?? "";
  const posName = cat.positions.find((p) => p.id === data.position_id)?.name ?? "";
  await dbInsert(
    "employee_histories",
    [
      "employee_id",
      "effective_date",
      "change_type",
      "to_department",
      "to_work_unit",
      "to_position",
      "description",
      "created_by"
    ],
    [
      { name: "employee_id", value: empId },
      { name: "effective_date", value: data.hire_date },
      { name: "change_type", value: "Ti\u1EBFp nh\u1EADn nh\xE2n s\u1EF1" },
      { name: "to_department", value: deptName },
      { name: "to_work_unit", value: unitName },
      { name: "to_position", value: posName },
      { name: "description", value: `Ti\u1EBFp nh\u1EADn nh\xE2n vi\xEAn m\u1EDBi v\xE0o b\u1ED9 ph\u1EADn ${unitName}` },
      { name: "created_by", value: actorName }
    ]
  );
  return empId;
}
async function updateEmployeeRecord(id, data, actorName) {
  const existing = await getEmployeeDetail(id, true);
  if (!existing) throw new Error("Kh\xF4ng t\xECm th\u1EA5y nh\xE2n vi\xEAn.");
  const engine = getDbEngine();
  const table = engine === "mssql" ? "dbo.employees" : "employees";
  const nowExpr = engine === "mssql" ? "SYSUTCDATETIME()" : "datetime('now')";
  const merged = {
    full_name: data.full_name ?? existing.full_name,
    gender: data.gender ?? existing.gender,
    date_of_birth: data.date_of_birth ?? existing.date_of_birth,
    place_of_birth: data.place_of_birth !== void 0 ? data.place_of_birth : existing.place_of_birth,
    nationality: data.nationality ?? existing.nationality,
    ethnicity: data.ethnicity !== void 0 ? data.ethnicity : existing.ethnicity,
    hometown: data.hometown !== void 0 ? data.hometown : existing.hometown,
    education_level: data.education_level !== void 0 ? data.education_level : existing.education_level,
    professional_level: data.professional_level !== void 0 ? data.professional_level : existing.professional_level,
    major: data.major !== void 0 ? data.major : existing.major,
    school_name: data.school_name !== void 0 ? data.school_name : existing.school_name,
    id_card_number: data.id_card_number ?? existing.id_card_number,
    id_card_issue_date: data.id_card_issue_date !== void 0 ? data.id_card_issue_date : existing.id_card_issue_date,
    id_card_issue_place: data.id_card_issue_place !== void 0 ? data.id_card_issue_place : existing.id_card_issue_place,
    permanent_address: data.permanent_address !== void 0 ? data.permanent_address : existing.permanent_address,
    current_address: data.current_address !== void 0 ? data.current_address : existing.current_address,
    phone: data.phone ?? existing.phone,
    email: data.email !== void 0 ? data.email : existing.email,
    marital_status: data.marital_status !== void 0 ? data.marital_status : existing.marital_status,
    hire_date: data.hire_date ?? existing.hire_date,
    department_id: data.department_id ?? existing.department_id,
    work_unit_id: data.work_unit_id ?? existing.work_unit_id,
    position_id: data.position_id ?? existing.position_id,
    job_position: data.job_position !== void 0 ? data.job_position : existing.job_position,
    direct_manager_name: data.direct_manager_name !== void 0 ? data.direct_manager_name : existing.direct_manager_name,
    employee_type: data.employee_type ?? existing.employee_type,
    work_status: data.work_status ?? existing.work_status,
    probation_end_date: data.probation_end_date !== void 0 ? data.probation_end_date : existing.probation_end_date,
    termination_date: data.termination_date !== void 0 ? data.termination_date : existing.termination_date,
    termination_reason: data.termination_reason !== void 0 ? data.termination_reason : existing.termination_reason
  };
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
      { name: "id", value: id },
      { name: "full_name", value: merged.full_name },
      { name: "gender", value: merged.gender },
      { name: "date_of_birth", value: merged.date_of_birth },
      { name: "place_of_birth", value: merged.place_of_birth },
      { name: "nationality", value: merged.nationality },
      { name: "ethnicity", value: merged.ethnicity },
      { name: "hometown", value: merged.hometown },
      { name: "education_level", value: merged.education_level },
      { name: "professional_level", value: merged.professional_level },
      { name: "major", value: merged.major },
      { name: "school_name", value: merged.school_name },
      { name: "id_card_number", value: merged.id_card_number },
      { name: "id_card_issue_date", value: merged.id_card_issue_date },
      { name: "id_card_issue_place", value: merged.id_card_issue_place },
      { name: "permanent_address", value: merged.permanent_address },
      { name: "current_address", value: merged.current_address },
      { name: "phone", value: merged.phone },
      { name: "email", value: merged.email },
      { name: "marital_status", value: merged.marital_status },
      { name: "hire_date", value: merged.hire_date },
      { name: "department_id", value: merged.department_id },
      { name: "work_unit_id", value: merged.work_unit_id },
      { name: "position_id", value: merged.position_id },
      { name: "job_position", value: merged.job_position },
      { name: "direct_manager_name", value: merged.direct_manager_name },
      { name: "employee_type", value: merged.employee_type },
      { name: "work_status", value: merged.work_status },
      { name: "probation_end_date", value: merged.probation_end_date },
      { name: "termination_date", value: merged.termination_date },
      { name: "termination_reason", value: merged.termination_reason },
      { name: "updated_by", value: actorName }
    ]
  );
  if (merged.department_id !== existing.department_id || merged.work_unit_id !== existing.work_unit_id || merged.position_id !== existing.position_id || merged.work_status !== existing.work_status) {
    const cat = await getCatalogs();
    const toDept = cat.departments.find((d) => d.id === merged.department_id)?.name ?? "";
    const toUnit = cat.workUnits.find((w) => w.id === merged.work_unit_id)?.name ?? "";
    const toPos = cat.positions.find((p) => p.id === merged.position_id)?.name ?? "";
    const changeType = merged.work_status !== existing.work_status ? `Thay \u0111\u1ED5i tr\u1EA1ng th\xE1i (${existing.work_status} \u2192 ${merged.work_status})` : "\u0110i\u1EC1u chuy\u1EC3n c\xF4ng t\xE1c";
    await dbInsert(
      "employee_histories",
      [
        "employee_id",
        "effective_date",
        "change_type",
        "from_department",
        "to_department",
        "from_work_unit",
        "to_work_unit",
        "from_position",
        "to_position",
        "description",
        "created_by"
      ],
      [
        { name: "employee_id", value: id },
        { name: "effective_date", value: (/* @__PURE__ */ new Date()).toISOString().slice(0, 10) },
        { name: "change_type", value: changeType },
        { name: "from_department", value: existing.department_name },
        { name: "to_department", value: toDept },
        { name: "from_work_unit", value: existing.work_unit_name },
        { name: "to_work_unit", value: toUnit },
        { name: "from_position", value: existing.position_name },
        { name: "to_position", value: toPos },
        {
          name: "description",
          value: merged.termination_reason || `C\u1EADp nh\u1EADt th\xF4ng tin c\xF4ng vi\u1EC7c b\u1EDFi ${actorName}`
        },
        { name: "created_by", value: actorName }
      ]
    );
  }
}
async function getEmployeeSubResources(employeeId, allowSensitive) {
  const engine = getDbEngine();
  const prefix = engine === "mssql" ? "dbo." : "";
  const p = [{ name: "empId", value: employeeId }];
  const [contractsRes, insurancesRes, checklistRes, historiesRes, notesRes] = await Promise.all([
    dbQuery(
      `SELECT * FROM ${prefix}employee_contracts WHERE employee_id = @empId ORDER BY start_date DESC, id DESC;`,
      p
    ),
    dbQuery(
      `SELECT * FROM ${prefix}employee_insurances WHERE employee_id = @empId ORDER BY id DESC;`,
      p
    ),
    dbQuery(
      `SELECT * FROM ${prefix}employee_documents_checklist WHERE employee_id = @empId ORDER BY id ASC;`,
      p
    ),
    dbQuery(
      `SELECT * FROM ${prefix}employee_histories WHERE employee_id = @empId ORDER BY effective_date DESC, id DESC;`,
      p
    ),
    dbQuery(
      `SELECT * FROM ${prefix}employee_notes WHERE employee_id = @empId ORDER BY created_at DESC, id DESC;`,
      p
    )
  ]);
  let dependents = [];
  let salaries = [];
  if (allowSensitive) {
    const [depRes, salRes] = await Promise.all([
      dbQuery(
        `SELECT * FROM ${prefix}employee_dependents WHERE employee_id = @empId ORDER BY id DESC;`,
        p
      ),
      dbQuery(
        `SELECT * FROM ${prefix}employee_salary_histories WHERE employee_id = @empId ORDER BY effective_date DESC, id DESC;`,
        p
      )
    ]);
    dependents = depRes.rows.map((d) => ({ ...d, is_tax_dependent: Boolean(d.is_tax_dependent) }));
    salaries = salRes.rows;
  }
  return {
    contracts: contractsRes.rows.map((c) => ({
      ...c,
      days_remaining: daysBetweenToday(c.end_date)
    })),
    insurances: allowSensitive ? insurancesRes.rows : insurancesRes.rows.map((ins) => ({
      ...ins,
      social_insurance_number: maskIdCard(ins.social_insurance_number)
    })),
    dependents,
    checklist: checklistRes.rows,
    histories: historiesRes.rows,
    salaries,
    notes: notesRes.rows
  };
}
async function generateReportRows(filters) {
  const engine = getDbEngine();
  const prefix = engine === "mssql" ? "dbo." : "";
  const effectiveDeptId = filters.scopeDepartmentId ?? filters.departmentId ?? null;
  const deptCond = effectiveDeptId ? "AND e.department_id = @deptId" : "";
  const params = [];
  if (effectiveDeptId) params.push({ name: "deptId", value: effectiveDeptId });
  const baseEmployeesSql = `
    SELECT e.id, e.employee_code, e.full_name, e.gender, e.date_of_birth, e.phone, e.id_card_number,
           d.name AS department_name, w.name AS work_unit_name, p.name AS position_name,
           e.hire_date, e.work_status, e.termination_date, e.termination_reason,
           (SELECT COUNT(1) FROM ${prefix}employee_documents_checklist dc
            WHERE dc.employee_id = e.id AND dc.status IN (N'Ch\u01B0a nh\u1EADn', N'C\u1EA7n b\u1ED5 sung')) AS missing_docs_count
    FROM ${prefix}employees e
    INNER JOIN ${prefix}departments d ON d.id = e.department_id
    INNER JOIN ${prefix}work_units w ON w.id = e.work_unit_id
    INNER JOIN ${prefix}positions p ON p.id = e.position_id
    WHERE e.is_deleted = 0 ${deptCond}
    ORDER BY d.name ASC, e.employee_code ASC;
  `;
  const empRes = await dbQuery(baseEmployeesSql, params);
  let emps = empRes.rows;
  if (filters.fromDate) {
    emps = emps.filter(
      (e) => filters.reportType === "resigned" ? (e.termination_date || "") >= filters.fromDate : e.hire_date >= filters.fromDate
    );
  }
  if (filters.toDate) {
    emps = emps.filter(
      (e) => filters.reportType === "resigned" ? (e.termination_date || "") <= filters.toDate : e.hire_date <= filters.toDate
    );
  }
  if (filters.reportType === "expiring_contracts") {
    const cRes = await dbQuery(
      `SELECT e.employee_code, e.full_name, d.name AS department_name, w.name AS work_unit_name,
              c.contract_number, c.contract_type, c.start_date, c.end_date, c.status
       FROM ${prefix}employee_contracts c
       INNER JOIN ${prefix}employees e ON e.id = c.employee_id
       INNER JOIN ${prefix}departments d ON d.id = e.department_id
       INNER JOIN ${prefix}work_units w ON w.id = e.work_unit_id
       WHERE e.is_deleted = 0 AND e.work_status != N'Ngh\u1EC9 vi\u1EC7c'
         AND c.end_date IS NOT NULL AND c.status IN (N'Hi\u1EC7u l\u1EF1c', N'S\u1EAFp h\u1EBFt h\u1EA1n') ${deptCond}
       ORDER BY c.end_date ASC;`,
      params
    );
    const rows2 = cRes.rows.map((r) => ({ ...r, days_remaining: daysBetweenToday(r.end_date) ?? 999 })).filter((r) => r.days_remaining >= -30 && r.days_remaining <= 45);
    return {
      columns: [
        { key: "employee_code", label: "M\xE3 NV" },
        { key: "full_name", label: "H\u1ECD v\xE0 t\xEAn" },
        { key: "department_name", label: "Ph\xF2ng ban" },
        { key: "work_unit_name", label: "B\u1ED9 ph\u1EADn" },
        { key: "contract_number", label: "S\u1ED1 h\u1EE3p \u0111\u1ED3ng" },
        { key: "contract_type", label: "Lo\u1EA1i h\u1EE3p \u0111\u1ED3ng" },
        { key: "end_date", label: "Ng\xE0y h\u1EBFt h\u1EA1n" },
        { key: "days_remaining", label: "S\u1ED1 ng\xE0y c\xF2n l\u1EA1i" }
      ],
      rows: rows2
    };
  }
  if (filters.reportType === "missing_documents") {
    const docRes = await dbQuery(
      `SELECT e.employee_code, e.full_name, d.name AS department_name, w.name AS work_unit_name,
              dc.document_type, dc.status, dc.notes
       FROM ${prefix}employee_documents_checklist dc
       INNER JOIN ${prefix}employees e ON e.id = dc.employee_id
       INNER JOIN ${prefix}departments d ON d.id = e.department_id
       INNER JOIN ${prefix}work_units w ON w.id = e.work_unit_id
       WHERE e.is_deleted = 0 AND e.work_status != N'Ngh\u1EC9 vi\u1EC7c'
         AND dc.status IN (N'Ch\u01B0a nh\u1EADn', N'C\u1EA7n b\u1ED5 sung') ${deptCond}
       ORDER BY e.employee_code ASC, dc.id ASC;`,
      params
    );
    return {
      columns: [
        { key: "employee_code", label: "M\xE3 NV" },
        { key: "full_name", label: "H\u1ECD v\xE0 t\xEAn" },
        { key: "department_name", label: "Ph\xF2ng ban" },
        { key: "work_unit_name", label: "B\u1ED9 ph\u1EADn" },
        { key: "document_type", label: "Lo\u1EA1i h\u1ED3 s\u01A1 gi\u1EA5y" },
        { key: "status", label: "T\xECnh tr\u1EA1ng" },
        { key: "notes", label: "Ghi ch\xFA" }
      ],
      rows: docRes.rows
    };
  }
  if (filters.reportType === "movement") {
    const map = /* @__PURE__ */ new Map();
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
        if ((!filters.fromDate || e.termination_date >= filters.fromDate) && (!filters.toDate || e.termination_date <= filters.toDate)) {
          const item = map.get(ym) ?? { month: ym, hires: 0, terminations: 0, net: 0 };
          item.terminations += 1;
          item.net -= 1;
          map.set(ym, item);
        }
      }
    }
    const rows2 = Array.from(map.values()).sort((a, b) => b.month.localeCompare(a.month));
    return {
      columns: [
        { key: "month", label: "Th\xE1ng" },
        { key: "hires", label: "Tuy\u1EC3n m\u1EDBi" },
        { key: "terminations", label: "Ngh\u1EC9 vi\u1EC7c" },
        { key: "net", label: "Bi\u1EBFn \u0111\u1ED9ng r\xF2ng" }
      ],
      rows: rows2
    };
  }
  let filtered = emps;
  if (filters.reportType === "active") {
    filtered = emps.filter((e) => e.work_status === "\u0110ang l\xE0m vi\u1EC7c" || e.work_status === "Th\u1EED vi\u1EC7c");
  } else if (filters.reportType === "resigned") {
    filtered = emps.filter((e) => e.work_status === "Ngh\u1EC9 vi\u1EC7c");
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
    termination_date: e.termination_date || "\u2014",
    missing_docs_count: Number(e.missing_docs_count)
  }));
  return {
    columns: [
      { key: "employee_code", label: "M\xE3 NV" },
      { key: "full_name", label: "H\u1ECD v\xE0 t\xEAn" },
      { key: "gender", label: "Gi\u1EDBi t\xEDnh" },
      { key: "date_of_birth", label: "Ng\xE0y sinh" },
      { key: "phone", label: "S\u1ED1 \u0111i\u1EC7n tho\u1EA1i" },
      { key: "id_card_masked", label: "S\u1ED1 CCCD" },
      { key: "department_name", label: "Ph\xF2ng ban" },
      { key: "work_unit_name", label: "B\u1ED9 ph\u1EADn" },
      { key: "position_name", label: "Ch\u1EE9c v\u1EE5" },
      { key: "hire_date", label: "Ng\xE0y v\xE0o l\xE0m" },
      { key: "tenure_label", label: "Th\xE2m ni\xEAn" },
      { key: "work_status", label: "Tr\u1EA1ng th\xE1i" },
      ...filters.reportType === "resigned" ? [{ key: "termination_date", label: "Ng\xE0y ngh\u1EC9 vi\u1EC7c" }] : [{ key: "missing_docs_count", label: "H\u1ED3 s\u01A1 gi\u1EA5y thi\u1EBFu" }]
    ],
    rows
  };
}

// src/server/excelImport.ts
function normalizeKey(raw) {
  return raw.trim().toLowerCase().replace(/\(\*\)/g, "").replace(/\*/g, "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/[^a-z0-9]+/g, " ").trim();
}
function makeCodePrefix(prefix, name, existingCodes) {
  const slug = normalizeKey(name).toUpperCase().replace(/\s+/g, "").slice(0, 12) || "AUTO";
  let candidate = `${prefix}-${slug}`;
  let idx = 2;
  while (existingCodes.has(candidate)) {
    candidate = `${prefix}-${slug.slice(0, 9)}${idx}`;
    idx += 1;
  }
  existingCodes.add(candidate);
  return candidate;
}
function cellToString(val, numFmt) {
  if (val === null || val === void 0) return "";
  if (val instanceof Date) {
    const y = val.getUTCFullYear();
    const m = String(val.getUTCMonth() + 1).padStart(2, "0");
    const d = String(val.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  if (typeof val === "string") return val.trim();
  if (typeof val === "number") {
    if (Number.isInteger(val) && numFmt && /^0+$/.test(numFmt.trim())) {
      return String(val).padStart(numFmt.trim().length, "0");
    }
    return String(val).trim();
  }
  if (typeof val === "boolean") return String(val).trim();
  if (typeof val === "object") {
    if ("richText" in val && Array.isArray(val.richText)) {
      return val.richText.map((r) => r.text ?? "").join("").trim();
    }
    if ("text" in val && typeof val.text === "string") {
      return val.text.trim();
    }
    if ("result" in val && val.result !== void 0 && val.result !== null) {
      return cellToString(val.result, numFmt);
    }
  }
  return "";
}
function validateCalendarDate(year, month, day) {
  if (year < 1940 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (dt.getUTCFullYear() !== year || dt.getUTCMonth() !== month - 1 || dt.getUTCDate() !== day) {
    return null;
  }
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}
function parseExcelDate(val) {
  if (val === null || val === void 0 || val === "") return null;
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getUTCFullYear();
    const m = String(val.getUTCMonth() + 1).padStart(2, "0");
    const d = String(val.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  if (typeof val === "number" && Number.isFinite(val) && val > 1e3 && val < 1e5) {
    const utcMs = Date.UTC(1899, 11, 30) + Math.round(val) * 864e5;
    const d = new Date(utcMs);
    if (!Number.isNaN(d.getTime())) {
      const y = d.getUTCFullYear();
      const m = String(d.getUTCMonth() + 1).padStart(2, "0");
      const day = String(d.getUTCDate()).padStart(2, "0");
      return `${y}-${m}-${day}`;
    }
  }
  if (typeof val === "object" && val !== null && "result" in val && val.result !== void 0) {
    return parseExcelDate(val.result);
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
function buildDateFromParts(dayVal, monthVal, yearVal) {
  const d = Number(cellToString(dayVal));
  const m = Number(cellToString(monthVal));
  const y = Number(cellToString(yearVal));
  if (!Number.isInteger(d) || !Number.isInteger(m) || !Number.isInteger(y)) return null;
  return validateCalendarDate(y, m, d);
}
function normalizeGender(raw) {
  const k = normalizeKey(raw);
  if (k === "nam" || k === "male" || k === "m") return "Nam";
  if (k === "nu" || k === "female" || k === "f") return "N\u1EEF";
  if (k === "khac" || k === "other") return "Kh\xE1c";
  return null;
}
function normalizeWorkStatus(raw) {
  const k = normalizeKey(raw);
  if (!k || k === "dang lam viec" || k === "chinh thuc") return "\u0110ang l\xE0m vi\u1EC7c";
  if (k === "thu viec") return "Th\u1EED vi\u1EC7c";
  if (k === "tam nghi") return "T\u1EA1m ngh\u1EC9";
  if (k === "nghi viec" || k === "da nghi viec") return "Ngh\u1EC9 vi\u1EC7c";
  return null;
}
function formatGradePair(a, b) {
  if (a >= 1 && b >= 1 && a <= 12 && b <= 12) {
    const low = Math.min(a, b);
    const high = Math.max(a, b);
    return `${low}/${high}`;
  }
  return `${a}/${b}`;
}
function parseEducationLevel(cell) {
  if (!cell || cell.value === null || cell.value === void 0) return null;
  const unwrap = (val) => {
    if (val === null || val === void 0) return null;
    if (val instanceof Date && !Number.isNaN(val.getTime())) {
      const m = val.getUTCMonth() + 1;
      const d = val.getUTCDate();
      return formatGradePair(d, m);
    }
    if (typeof val === "number" && Number.isFinite(val) && val > 1e3 && val < 1e5) {
      const dt = new Date(Date.UTC(1899, 11, 30) + Math.round(val) * 864e5);
      if (!Number.isNaN(dt.getTime())) {
        return formatGradePair(dt.getUTCDate(), dt.getUTCMonth() + 1);
      }
    }
    if (typeof val === "object" && "result" in val && val.result !== void 0 && val.result !== null) {
      return unwrap(val.result);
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
var HEADER_ALIASES = {
  stt: "stt",
  "ma nhan vien": "employee_code",
  "ma nv": "employee_code",
  employee_code: "employee_code",
  "employee code": "employee_code",
  "ho va ten": "full_name",
  "ho ten": "full_name",
  full_name: "full_name",
  "full name": "full_name",
  phong: "department",
  "phong ban": "department",
  "ma phong ban": "department",
  department: "department",
  "bo phan": "work_unit",
  "ma bo phan": "work_unit",
  work_unit: "work_unit",
  "work unit": "work_unit",
  "chuc vu": "position",
  position: "position",
  "vi tri cong viec": "job_position",
  job_position: "job_position",
  "job position": "job_position",
  "gioi tinh": "gender",
  gender: "gender",
  "tinh trang hon nhan": "marital_status",
  "hon nhan": "marital_status",
  "ngay sinh": "date_of_birth",
  date_of_birth: "date_of_birth",
  "date of birth": "date_of_birth",
  "dan toc": "ethnicity",
  ethnicity: "ethnicity",
  "so cmtnd": "id_card_number",
  cmtnd: "id_card_number",
  "so cmnd": "id_card_number",
  "so cccd": "id_card_number",
  cccd: "id_card_number",
  "cmnd cccd": "id_card_number",
  id_card_number: "id_card_number",
  "id card number": "id_card_number",
  "ngay cap": "id_card_issue_date",
  "ngay cap cccd": "id_card_issue_date",
  "ngay cap cmtnd": "id_card_issue_date",
  "noi cap": "id_card_issue_place",
  "noi cap cccd": "id_card_issue_place",
  "noi cap cmtnd": "id_card_issue_place",
  "que quan": "hometown",
  hometown: "hometown",
  "trinh do van hoa": "education_level",
  education_level: "education_level",
  "trinh do chuyen mon": "professional_level",
  professional_level: "professional_level",
  "chuyen nganh": "major",
  major: "major",
  "ten truong": "school_name",
  school_name: "school_name",
  "so dien thoai": "phone",
  "dien thoai": "phone",
  sdt: "phone",
  phone: "phone",
  email: "email",
  "ngay vao": "hire_day",
  "thang vao": "hire_month",
  "nam vao": "hire_year",
  "thoi gian vao": "hire_date",
  "ngay vao lam": "hire_date",
  hire_date: "hire_date",
  "hire date": "hire_date",
  "ngay nghi": "term_day",
  "thang nghi": "term_month",
  "nam nghi": "term_year",
  "ngay nghi viec": "termination_date",
  "tham nien": "tenure_ignored",
  "trang thai lam viec": "work_status",
  "trang thai": "work_status",
  work_status: "work_status",
  "work status": "work_status",
  "ly do nghi viec": "termination_reason",
  "loai hop dong": "contract_type",
  "ngay het han hop dong": "contract_end_date",
  "dem so ngay het han": "contract_days_ignored",
  "loai nhan vien": "employee_type",
  "ngay ket thuc thu viec": "probation_end_date",
  "noi sinh": "place_of_birth",
  "quoc tich": "nationality",
  "dia chi thuong tru": "permanent_address",
  "thuong tru": "permanent_address",
  "cho o hien nay": "current_address",
  "dia chi hien nay": "current_address",
  "quan ly truc tiep": "direct_manager_name"
};
async function buildEmployeeImportTemplateBuffer() {
  const catalogs = await getCatalogs();
  const activeDepts = catalogs.departments.filter((d) => d.is_active);
  const activeUnits = catalogs.workUnits.filter((w) => w.is_active);
  const activePositions = catalogs.positions.filter((p) => p.is_active);
  const wb = new ExcelJS.Workbook();
  wb.creator = "TungYang HRM";
  wb.created = /* @__PURE__ */ new Date();
  const ws = wb.addWorksheet("NhapNhanVien", {
    views: [{ state: "frozen", ySplit: 1 }]
  });
  const templateCols = [
    { header: "STT", key: "stt", width: 7 },
    { header: "M\xC3 NV", key: "employee_code", width: 14, isText: true },
    { header: "H\u1ECD t\xEAn", key: "full_name", width: 24 },
    { header: "Ph\xF2ng", key: "department", width: 22 },
    { header: "V\u1ECB tr\xED c\xF4ng vi\u1EC7c", key: "job_position", width: 20 },
    { header: "Gi\u1EDBi t\xEDnh", key: "gender", width: 11 },
    { header: "T\xECnh tr\u1EA1ng h\xF4n nh\xE2n", key: "marital_status", width: 18 },
    { header: "Ng\xE0y sinh", key: "date_of_birth", width: 14, isText: true },
    { header: "D\xE2n t\u1ED9c", key: "ethnicity", width: 12 },
    { header: "S\u1ED1 CMTND", key: "id_card_number", width: 16, isText: true },
    { header: "Ng\xE0y c\u1EA5p", key: "id_card_issue_date", width: 14, isText: true },
    { header: "N\u01A1i c\u1EA5p", key: "id_card_issue_place", width: 32 },
    { header: "Qu\xEA Qu\xE1n", key: "hometown", width: 30 },
    { header: "Tr\xECnh \u0111\u1ED9 v\u0103n h\xF3a", key: "education_level", width: 16, isText: true },
    { header: "Tr\xECnh \u0111\u1ED9 chuy\xEAn m\xF4n", key: "professional_level", width: 18 },
    { header: "Chuy\xEAn Ng\xE0nh", key: "major", width: 18 },
    { header: "T\xEAn tr\u01B0\u1EDDng", key: "school_name", width: 24 },
    { header: "S\u1ED1 \u0111i\u1EC7n tho\u1EA1i", key: "phone", width: 15, isText: true },
    { header: "Ng\xE0y v\xE0o", key: "hire_day", width: 10 },
    { header: "Th\xE1ng v\xE0o", key: "hire_month", width: 11 },
    { header: "N\u0103m v\xE0o", key: "hire_year", width: 10 },
    { header: "Th\u1EDDi gian v\xE0o", key: "hire_date", width: 15, isText: true },
    { header: "Ng\xE0y ngh\u1EC9", key: "term_day", width: 10 },
    { header: "Th\xE1ng ngh\u1EC9", key: "term_month", width: 11 },
    { header: "N\u0103m ngh\u1EC9", key: "term_year", width: 10 },
    { header: "Ng\xE0y ngh\u1EC9 vi\u1EC7c", key: "termination_date", width: 15, isText: true },
    { header: "Th\xE2m ni\xEAn", key: "tenure", width: 16 },
    { header: "Tr\u1EA1ng th\xE1i l\xE0m vi\u1EC7c", key: "work_status", width: 18 },
    { header: "L\xFD do ngh\u1EC9 vi\u1EC7c", key: "termination_reason", width: 22 },
    { header: "Lo\u1EA1i h\u1EE3p \u0111\u1ED3ng", key: "contract_type", width: 18 },
    { header: "Ng\xE0y h\u1EBFt h\u1EA1n h\u1EE3p \u0111\u1ED3ng", key: "contract_end_date", width: 20, isText: true },
    { header: "\u0110\u1EBFm s\u1ED1 ng\xE0y h\u1EBFt h\u1EA1n", key: "contract_days", width: 18 }
  ];
  ws.columns = templateCols.map((c) => ({
    header: c.header,
    key: c.key,
    width: c.width
  }));
  const headerRow = ws.getRow(1);
  headerRow.height = 30;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FF0F172A" }, size: 11 };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFDBEAFE" }
    };
    cell.border = {
      top: { style: "thin", color: { argb: "FF94A3B8" } },
      bottom: { style: "thin", color: { argb: "FF94A3B8" } },
      left: { style: "thin", color: { argb: "FF94A3B8" } },
      right: { style: "thin", color: { argb: "FF94A3B8" } }
    };
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
  });
  templateCols.forEach((col, index) => {
    if (col.isText) {
      ws.getColumn(index + 1).numFmt = "@";
    }
  });
  const guide = wb.addWorksheet("HuongDan_DanhMuc");
  guide.columns = [
    { header: "M\u1EE5c h\u01B0\u1EDBng d\u1EABn", key: "col1", width: 34 },
    { header: "Quy \u01B0\u1EDBc & Danh m\u1EE5c h\u1EC7 th\u1ED1ng", key: "col2", width: 58 }
  ];
  guide.getRow(1).font = { bold: true };
  const instructions = [
    ["1. C\u1ED9t b\u1EAFt bu\u1ED9c", "M\xC3 NV, H\u1ECD t\xEAn, Ph\xF2ng, Gi\u1EDBi t\xEDnh, Ng\xE0y sinh, S\u1ED1 CMTND, S\u1ED1 \u0111i\u1EC7n tho\u1EA1i, Th\u1EDDi gian v\xE0o (ho\u1EB7c Ng\xE0y/Th\xE1ng/N\u0103m v\xE0o)."],
    ["2. Th\xE2m ni\xEAn & S\u1ED1 ng\xE0y h\u1EBFt h\u1EA1n", 'C\u1ED9t "Th\xE2m ni\xEAn" v\xE0 "\u0110\u1EBFm s\u1ED1 ng\xE0y h\u1EBFt h\u1EA1n" c\xF3 th\u1EC3 \u0111\u1EC3 tr\u1ED1ng: h\u1EC7 th\u1ED1ng t\u1EF1 \u0111\u1ED9ng t\xEDnh t\u1EEB Th\u1EDDi gian v\xE0o / Ng\xE0y h\u1EBFt h\u1EA1n h\u1EE3p \u0111\u1ED3ng t\u1EDBi ng\xE0y hi\u1EC7n t\u1EA1i.'],
    ["3. \u0110\u1ECBnh d\u1EA1ng ng\xE0y", "H\u1ED7 tr\u1EE3 DD/MM/YYYY (vd: 01/07/2015), YYYY-MM-DD ho\u1EB7c \xF4 Date c\u1EE7a Excel."],
    ["4. Ph\xF2ng ban & B\u1ED9 ph\u1EADn", 'N\u1EBFu t\xEAn Ph\xF2ng ch\u01B0a c\xF3 trong danh m\u1EE5c hi\u1EC7n t\u1EA1i (vd: "V\u0103n Ph\xF2ng"), h\u1EC7 th\u1ED1ng s\u1EBD t\u1EF1 \u0111\u1ED9ng t\u1EA1o ph\xF2ng ban/b\u1ED9 ph\u1EADn t\u01B0\u01A1ng \u1EE9ng khi nh\u1EADp.'],
    ["5. Tr\u1EA1ng th\xE1i l\xE0m vi\u1EC7c", "\u0110ang l\xE0m vi\u1EC7c | Th\u1EED vi\u1EC7c | T\u1EA1m ngh\u1EC9 | Ngh\u1EC9 vi\u1EC7c (kh\xF4ng ph\xE2n bi\u1EC7t ch\u1EEF hoa/th\u01B0\u1EDDng)."],
    ["", ""],
    ["--- PH\xD2NG BAN HI\u1EC6N C\xD3 ---", "M\xE3 | T\xEAn ph\xF2ng ban"],
    ...activeDepts.map((d) => [d.code, d.name]),
    ["", ""],
    ["--- B\u1ED8 PH\u1EACN HI\u1EC6N C\xD3 ---", "M\xE3 | T\xEAn b\u1ED9 ph\u1EADn (Ph\xF2ng ban)"],
    ...activeUnits.map((u) => [u.code, `${u.name} (${u.department_name || ""})`]),
    ["", ""],
    ["--- CH\u1EE8C V\u1EE4 HI\u1EC6N C\xD3 ---", "M\xE3 | T\xEAn ch\u1EE9c v\u1EE5"],
    ...activePositions.map((p) => [p.code, p.name])
  ];
  instructions.forEach(([c1, c2]) => guide.addRow({ col1: c1, col2: c2 }));
  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out);
}
async function importEmployeesFromExcelBuffer(buffer, actorName, dryRun) {
  const wb = new ExcelJS.Workbook();
  const arrayBuffer = buffer.buffer.slice(
    buffer.byteOffset,
    buffer.byteOffset + buffer.byteLength
  );
  await wb.xlsx.load(arrayBuffer);
  const ws = wb.getWorksheet("NhapNhanVien") || wb.worksheets.find((s) => s.name !== "HuongDan_DanhMuc") || wb.worksheets[0];
  if (!ws) {
    throw new Error("Kh\xF4ng t\xECm th\u1EA5y sheet d\u1EEF li\u1EC7u trong file Excel.");
  }
  let headerRowNumber = 1;
  const colToField = /* @__PURE__ */ new Map();
  for (let candidateRow = 1; candidateRow <= Math.min(5, ws.rowCount); candidateRow++) {
    const row = ws.getRow(candidateRow);
    const candidateMap = /* @__PURE__ */ new Map();
    row.eachCell((cell, colNumber) => {
      const normalized = normalizeKey(cellToString(cell.value));
      const matched = HEADER_ALIASES[normalized];
      if (matched) {
        candidateMap.set(colNumber, matched);
      }
    });
    const fields = new Set(candidateMap.values());
    if (fields.has("employee_code") && fields.has("full_name")) {
      headerRowNumber = candidateRow;
      for (const [k, v] of candidateMap.entries()) {
        colToField.set(k, v);
      }
      break;
    }
  }
  if (!Array.from(colToField.values()).includes("employee_code")) {
    throw new Error(
      'Kh\xF4ng nh\u1EADn di\u1EC7n \u0111\u01B0\u1EE3c d\xF2ng ti\xEAu \u0111\u1EC1 h\u1EE3p l\u1EC7 (c\u1EA7n c\xF3 c\u1ED9t "M\xC3 NV" / "M\xE3 nh\xE2n vi\xEAn" v\xE0 "H\u1ECD t\xEAn").'
    );
  }
  const catalogs = await getCatalogs();
  const activeDepts = [...catalogs.departments.filter((d) => d.is_active)];
  const activeUnits = [...catalogs.workUnits.filter((w) => w.is_active)];
  const activePositions = [...catalogs.positions.filter((p) => p.is_active)];
  const engine = getDbEngine();
  const prefix = engine === "mssql" ? "dbo." : "";
  const existingRes = await dbQuery(
    `SELECT UPPER(employee_code) AS code FROM ${prefix}employees;`
  );
  const existingCodes = new Set(existingRes.rows.map((r) => r.code.trim().toUpperCase()));
  const seenCodesInFile = /* @__PURE__ */ new Set();
  const existingDeptCodes = new Set(catalogs.departments.map((d) => d.code.trim().toUpperCase()));
  const existingUnitCodes = new Set(catalogs.workUnits.map((w) => w.code.trim().toUpperCase()));
  const existingPosCodes = new Set(catalogs.positions.map((p) => p.code.trim().toUpperCase()));
  const deptByCode = new Map(activeDepts.map((d) => [d.code.trim().toUpperCase(), d]));
  const deptByName = new Map(activeDepts.map((d) => [normalizeKey(d.name), d]));
  const unitByCode = new Map(activeUnits.map((u) => [u.code.trim().toUpperCase(), u]));
  const posByCode = new Map(activePositions.map((p) => [p.code.trim().toUpperCase(), p]));
  const posByName = new Map(activePositions.map((p) => [normalizeKey(p.name), p]));
  const defaultPosition = activePositions.find((p) => normalizeKey(p.name) === "nhan vien") || activePositions[activePositions.length - 1] || null;
  const previewRows = [];
  const errors = [];
  const validCandidates = [];
  const maxRow = Math.min(ws.rowCount, headerRowNumber + 1e3);
  if (ws.rowCount - headerRowNumber > 1e3) {
    throw new Error("File Excel v\u01B0\u1EE3t qu\xE1 gi\u1EDBi h\u1EA1n t\u1ED1i \u0111a 1.000 d\xF2ng m\u1ED7i l\u1EA7n nh\u1EADp.");
  }
  for (let rowNum = headerRowNumber + 1; rowNum <= maxRow; rowNum++) {
    const row = ws.getRow(rowNum);
    const rawCells = {};
    let hasAnyDataCell = false;
    for (const [colNumber, field] of colToField.entries()) {
      const cell = row.getCell(colNumber);
      rawCells[field] = cell;
      if (field !== "stt" && cellToString(cell.value, cell.numFmt) !== "") {
        hasAnyDataCell = true;
      }
    }
    if (!hasAnyDataCell) continue;
    const str = (k) => {
      const cell = rawCells[k];
      return cell ? cellToString(cell.value, cell.numFmt) : "";
    };
    const cellVal = (k) => rawCells[k]?.value ?? null;
    const employeeCode = str("employee_code").toUpperCase();
    const fullName = str("full_name");
    const genderRaw = str("gender");
    const dobParsed = parseExcelDate(cellVal("date_of_birth"));
    const idCard = str("id_card_number");
    const phone = str("phone");
    const email = str("email") || null;
    const deptRaw = str("department");
    const unitRaw = str("work_unit");
    const posRaw = str("position");
    const jobPos = str("job_position") || null;
    const hireParsed = parseExcelDate(cellVal("hire_date")) || buildDateFromParts(cellVal("hire_day"), cellVal("hire_month"), cellVal("hire_year"));
    const terminationParsed = parseExcelDate(cellVal("termination_date")) || buildDateFromParts(cellVal("term_day"), cellVal("term_month"), cellVal("term_year"));
    const statusRaw = str("work_status");
    const empTypeRaw = str("employee_type");
    const probEndParsed = parseExcelDate(cellVal("probation_end_date"));
    const issueDateParsed = parseExcelDate(cellVal("id_card_issue_date"));
    const contractType = str("contract_type") || null;
    const contractEndParsed = parseExcelDate(cellVal("contract_end_date"));
    const rowErrors = [];
    if (!employeeCode) {
      rowErrors.push("Thi\u1EBFu M\xE3 nh\xE2n vi\xEAn");
    } else if (existingCodes.has(employeeCode)) {
      rowErrors.push(`M\xE3 nh\xE2n vi\xEAn "${employeeCode}" \u0111\xE3 t\u1ED3n t\u1EA1i trong CSDL`);
    } else if (seenCodesInFile.has(employeeCode)) {
      rowErrors.push(`M\xE3 nh\xE2n vi\xEAn "${employeeCode}" b\u1ECB tr\xF9ng trong file Excel`);
    }
    if (!fullName) rowErrors.push("Thi\u1EBFu H\u1ECD v\xE0 t\xEAn");
    const gender = normalizeGender(genderRaw);
    if (!gender) rowErrors.push(`Gi\u1EDBi t\xEDnh kh\xF4ng h\u1EE3p l\u1EC7 ("${genderRaw || "tr\u1ED1ng"}")`);
    if (!dobParsed) rowErrors.push("Ng\xE0y sinh kh\xF4ng h\u1EE3p l\u1EC7 ho\u1EB7c b\u1ECB tr\u1ED1ng");
    if (!idCard) rowErrors.push("Thi\u1EBFu S\u1ED1 CMTND/CCCD");
    if (!phone) rowErrors.push("Thi\u1EBFu S\u1ED1 \u0111i\u1EC7n tho\u1EA1i");
    if (!hireParsed) rowErrors.push("Th\u1EDDi gian v\xE0o l\xE0m kh\xF4ng h\u1EE3p l\u1EC7 ho\u1EB7c b\u1ECB tr\u1ED1ng");
    const workStatus = normalizeWorkStatus(statusRaw);
    if (!workStatus) rowErrors.push(`Tr\u1EA1ng th\xE1i l\xE0m vi\u1EC7c kh\xF4ng h\u1EE3p l\u1EC7 ("${statusRaw}")`);
    let matchedDept = deptByCode.get(deptRaw.toUpperCase()) || deptByName.get(normalizeKey(deptRaw)) || null;
    let matchedUnit = unitByCode.get(unitRaw.toUpperCase()) || null;
    if (!matchedUnit && unitRaw) {
      const unitKey = normalizeKey(unitRaw);
      const candidates = activeUnits.filter((u) => normalizeKey(u.name) === unitKey);
      if (matchedDept) {
        matchedUnit = candidates.find((u) => u.department_id === matchedDept.id) || null;
      } else if (candidates.length === 1) {
        matchedUnit = candidates[0];
      }
    }
    if (!matchedDept && deptRaw) {
      const unitMatches = activeUnits.filter(
        (u) => normalizeKey(u.name) === normalizeKey(deptRaw)
      );
      if (unitMatches.length === 1) {
        matchedUnit = matchedUnit || unitMatches[0];
        matchedDept = activeDepts.find((d) => d.id === unitMatches[0].department_id) || null;
      }
    }
    if (!matchedDept && matchedUnit) {
      matchedDept = activeDepts.find((d) => d.id === matchedUnit.department_id) || null;
    }
    if (!deptRaw && !matchedDept) {
      rowErrors.push("Thi\u1EBFu t\xEAn Ph\xF2ng / Ph\xF2ng ban");
    }
    if (matchedDept && !matchedUnit && !unitRaw) {
      const deptUnits = activeUnits.filter((u) => u.department_id === matchedDept.id);
      if (jobPos) {
        const jobKey = normalizeKey(jobPos);
        matchedUnit = deptUnits.find((u) => normalizeKey(u.name) === jobKey) || null;
      }
      if (!matchedUnit) {
        matchedUnit = deptUnits[0] || null;
      }
    }
    if (matchedDept && matchedUnit && matchedUnit.department_id !== matchedDept.id) {
      rowErrors.push(`B\u1ED9 ph\u1EADn "${matchedUnit.name}" kh\xF4ng thu\u1ED9c ph\xF2ng "${matchedDept.name}"`);
    }
    let matchedPos = null;
    if (posRaw) {
      matchedPos = posByCode.get(posRaw.toUpperCase()) || posByName.get(normalizeKey(posRaw)) || null;
      if (!matchedPos) {
        rowErrors.push(`Kh\xF4ng t\xECm th\u1EA5y Ch\u1EE9c v\u1EE5 "${posRaw}"`);
      }
    } else if (jobPos) {
      const jpKey = normalizeKey(jobPos);
      matchedPos = posByName.get(jpKey) || activePositions.find((p) => jpKey.includes(normalizeKey(p.name))) || defaultPosition;
    } else {
      matchedPos = defaultPosition;
    }
    if (employeeCode) {
      seenCodesInFile.add(employeeCode);
    }
    const isValid = rowErrors.length === 0;
    const errorMsg = rowErrors.join("; ");
    const tenureLabel = hireParsed ? calculateTenureLabel(hireParsed) : "\u2014";
    previewRows.push({
      rowNumber: rowNum,
      employee_code: employeeCode || "\u2014",
      full_name: fullName || "\u2014",
      gender: gender || genderRaw || "\u2014",
      date_of_birth: dobParsed || str("date_of_birth") || "\u2014",
      phone: phone || "\u2014",
      department_name: matchedDept?.name || deptRaw || "\u2014",
      work_unit_name: matchedUnit?.name || unitRaw || deptRaw || "\u2014",
      position_name: matchedPos?.name || jobPos || posRaw || "\u2014",
      hire_date: hireParsed || str("hire_date") || "\u2014",
      tenure_label: tenureLabel,
      contract_type: contractType,
      work_status: workStatus || statusRaw || "\u2014",
      valid: isValid,
      error: isValid ? void 0 : errorMsg
    });
    if (!isValid) {
      errors.push({
        rowNumber: rowNum,
        employeeCode: employeeCode || "\u2014",
        fullName: fullName || "\u2014",
        message: errorMsg
      });
    } else {
      const effectiveType = empTypeRaw || (workStatus === "Th\u1EED vi\u1EC7c" ? "Th\u1EED vi\u1EC7c" : "Ch\xEDnh th\u1EE9c");
      validCandidates.push({
        rowNumber: rowNum,
        employee_code: employeeCode,
        full_name: fullName,
        gender,
        date_of_birth: dobParsed,
        place_of_birth: str("place_of_birth") || null,
        nationality: str("nationality") || "Vi\u1EC7t Nam",
        ethnicity: str("ethnicity") || null,
        hometown: str("hometown") || null,
        education_level: parseEducationLevel(rawCells["education_level"]),
        professional_level: str("professional_level") || null,
        major: str("major") || null,
        school_name: str("school_name") || null,
        id_card_number: idCard,
        id_card_issue_date: issueDateParsed,
        id_card_issue_place: str("id_card_issue_place") || null,
        permanent_address: str("permanent_address") || str("hometown") || null,
        current_address: str("current_address") || null,
        phone,
        email,
        marital_status: str("marital_status") || null,
        hire_date: hireParsed,
        deptRaw,
        unitRaw,
        posRaw,
        matchedDept,
        matchedUnit,
        matchedPos,
        job_position: jobPos,
        direct_manager_name: str("direct_manager_name") || null,
        employee_type: effectiveType,
        work_status: workStatus,
        probation_end_date: probEndParsed,
        termination_date: terminationParsed,
        termination_reason: str("termination_reason") || null,
        contract_type: contractType,
        contract_end_date: contractEndParsed
      });
    }
  }
  let importedCount = 0;
  if (!dryRun) {
    for (const c of validCandidates) {
      try {
        let dept = c.matchedDept || deptByName.get(normalizeKey(c.deptRaw)) || null;
        if (!dept) {
          const code = makeCodePrefix("PB", c.deptRaw, existingDeptCodes);
          const deptId = await dbInsert(
            "departments",
            ["code", "name", "description", "is_active", "created_by", "updated_by"],
            [
              { name: "code", value: code },
              { name: "name", value: c.deptRaw.trim() },
              { name: "description", value: "T\u1EA1o t\u1EF1 \u0111\u1ED9ng khi nh\u1EADp danh s\xE1ch Excel" },
              { name: "is_active", value: true },
              { name: "created_by", value: actorName },
              { name: "updated_by", value: actorName }
            ]
          );
          dept = {
            id: deptId,
            code,
            name: c.deptRaw.trim(),
            description: "T\u1EA1o t\u1EF1 \u0111\u1ED9ng khi nh\u1EADp danh s\xE1ch Excel",
            is_active: true,
            created_at: (/* @__PURE__ */ new Date()).toISOString(),
            updated_at: (/* @__PURE__ */ new Date()).toISOString()
          };
          activeDepts.push(dept);
          deptByName.set(normalizeKey(dept.name), dept);
          deptByCode.set(dept.code, dept);
        }
        let unit = c.matchedUnit || activeUnits.find(
          (u) => u.department_id === dept.id && (!c.unitRaw || normalizeKey(u.name) === normalizeKey(c.unitRaw))
        ) || activeUnits.find((u) => u.department_id === dept.id) || null;
        if (!unit) {
          const unitName = (c.unitRaw || dept.name).trim();
          const unitCode = makeCodePrefix("BP", unitName, existingUnitCodes);
          const unitId = await dbInsert(
            "work_units",
            ["department_id", "code", "name", "is_active", "created_by", "updated_by"],
            [
              { name: "department_id", value: dept.id },
              { name: "code", value: unitCode },
              { name: "name", value: unitName },
              { name: "is_active", value: true },
              { name: "created_by", value: actorName },
              { name: "updated_by", value: actorName }
            ]
          );
          unit = {
            id: unitId,
            department_id: dept.id,
            department_name: dept.name,
            code: unitCode,
            name: unitName,
            is_active: true,
            created_at: (/* @__PURE__ */ new Date()).toISOString(),
            updated_at: (/* @__PURE__ */ new Date()).toISOString()
          };
          activeUnits.push(unit);
          unitByCode.set(unit.code, unit);
        }
        let pos = c.matchedPos || activePositions[0] || null;
        if (!pos) {
          const posName = (c.posRaw || c.job_position || "Nh\xE2n vi\xEAn").trim();
          const posCode = makeCodePrefix("CV", posName, existingPosCodes);
          const posId = await dbInsert(
            "positions",
            ["code", "name", "job_title", "level", "is_active", "created_by", "updated_by"],
            [
              { name: "code", value: posCode },
              { name: "name", value: posName },
              { name: "job_title", value: posName },
              { name: "level", value: 1 },
              { name: "is_active", value: true },
              { name: "created_by", value: actorName },
              { name: "updated_by", value: actorName }
            ]
          );
          pos = {
            id: posId,
            code: posCode,
            name: posName,
            job_title: posName,
            level: 1,
            is_active: true,
            created_at: (/* @__PURE__ */ new Date()).toISOString(),
            updated_at: (/* @__PURE__ */ new Date()).toISOString()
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
            contract: c.contract_type || c.contract_end_date ? {
              contract_type: c.contract_type || "H\u1EE3p \u0111\u1ED3ng lao \u0111\u1ED9ng",
              end_date: c.contract_end_date
            } : null
          },
          actorName
        );
        importedCount += 1;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "L\u1ED7i ghi d\u1EEF li\u1EC7u v\xE0o CSDL";
        errors.push({
          rowNumber: c.rowNumber,
          employeeCode: c.employee_code,
          fullName: c.full_name,
          message: msg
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
    previewRows
  };
}

// server.ts
var app = express();
app.use(express.json({ limit: "1mb" }));
async function requireAuth(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    res.status(401).json({ error: "Phi\xEAn \u0111\u0103ng nh\u1EADp kh\xF4ng h\u1EE3p l\u1EC7 ho\u1EB7c \u0111\xE3 h\u1EBFt h\u1EA1n." });
    return;
  }
  const token = header.slice("Bearer ".length).trim();
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: "Phi\xEAn \u0111\u0103ng nh\u1EADp kh\xF4ng h\u1EE3p l\u1EC7 ho\u1EB7c \u0111\xE3 h\u1EBFt h\u1EA1n." });
    return;
  }
  try {
    const user = await getUserById(payload.uid);
    if (!user || !user.is_active) {
      res.status(401).json({ error: "T\xE0i kho\u1EA3n kh\xF4ng t\u1ED3n t\u1EA1i ho\u1EB7c \u0111\xE3 b\u1ECB v\xF4 hi\u1EC7u h\xF3a." });
      return;
    }
    req.authUser = user;
    next();
  } catch (err) {
    console.error("Auth lookup error:", err);
    res.status(500).json({ error: "L\u1ED7i x\xE1c th\u1EF1c m\xE1y ch\u1EE7." });
  }
}
function getScopeDeptId(user) {
  return user.role === "department_manager" ? user.department_id ?? -1 : null;
}
app.get("/api/auth/status", async (_req, res) => {
  try {
    const initialized = await isSystemInitialized();
    const adminPasscodeEnabled = Boolean(process.env["ADMIN_PASSCODE"]?.trim());
    res.json({
      initialized,
      adminPasscodeEnabled,
      dbInfo: getDbConnectionInfo()
    });
  } catch (err) {
    console.error("Auth status check failed:", err);
    res.status(500).json({ error: "Kh\xF4ng th\u1EC3 ki\u1EC3m tra tr\u1EA1ng th\xE1i h\u1EC7 th\u1ED1ng." });
  }
});
app.post("/api/auth/bootstrap", async (req, res) => {
  try {
    const initialized = await isSystemInitialized();
    if (initialized) {
      res.status(403).json({ error: "H\u1EC7 th\u1ED1ng \u0111\xE3 c\xF3 t\xE0i kho\u1EA3n qu\u1EA3n tr\u1ECB." });
      return;
    }
    const { username, full_name, email, password } = req.body;
    if (!username || username.trim().length < 3) {
      res.status(400).json({ error: "T\xEAn \u0111\u0103ng nh\u1EADp t\u1ED1i thi\u1EC3u 3 k\xFD t\u1EF1." });
      return;
    }
    if (!full_name || full_name.trim().length < 2) {
      res.status(400).json({ error: "Vui l\xF2ng nh\u1EADp h\u1ECD v\xE0 t\xEAn." });
      return;
    }
    if (!email || !isValidEmail(email)) {
      res.status(400).json({ error: "Email kh\xF4ng h\u1EE3p l\u1EC7." });
      return;
    }
    if (!password || password.length < 6) {
      res.status(400).json({ error: "M\u1EADt kh\u1EA9u t\u1ED1i thi\u1EC3u 6 k\xFD t\u1EF1." });
      return;
    }
    const newId = await createUserAccount({
      username,
      full_name,
      email,
      password,
      role: "admin",
      department_id: null,
      can_view_sensitive: true
    });
    const user = await getUserById(newId);
    if (!user) throw new Error("User creation failed");
    const token = signSessionToken(user.id, user.role);
    await writeAuditLog({
      actor_user_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      action: "BOOTSTRAP_ADMIN",
      entity_table: "users",
      entity_id: user.id,
      summary: `Kh\u1EDFi t\u1EA1o t\xE0i kho\u1EA3n qu\u1EA3n tr\u1ECB \u0111\u1EA7u ti\xEAn (${user.username})`
    });
    res.status(201).json({ token, user });
  } catch (err) {
    console.error("Bootstrap error:", err);
    res.status(500).json({ error: "Kh\xF4ng th\u1EC3 kh\u1EDFi t\u1EA1o t\xE0i kho\u1EA3n qu\u1EA3n tr\u1ECB." });
  }
});
app.post("/api/auth/login", async (req, res) => {
  try {
    const { username, password, passcode } = req.body;
    if (passcode && typeof passcode === "string") {
      if (!verifyAdminPasscode(passcode)) {
        res.status(401).json({ error: "M\xE3 truy c\u1EADp qu\u1EA3n tr\u1ECB kh\xF4ng ch\xEDnh x\xE1c." });
        return;
      }
      const adminList = (await listUsers()).filter((u) => u.role === "admin" && u.is_active);
      let adminUser = adminList[0];
      if (!adminUser) {
        res.status(400).json({ error: "Ch\u01B0a c\xF3 t\xE0i kho\u1EA3n Admin trong c\u01A1 s\u1EDF d\u1EEF li\u1EC7u." });
        return;
      }
      const token2 = signSessionToken(adminUser.id, adminUser.role);
      res.json({ token: token2, user: adminUser });
      return;
    }
    if (!username || !password) {
      res.status(400).json({ error: "Vui l\xF2ng nh\u1EADp t\xEAn \u0111\u0103ng nh\u1EADp v\xE0 m\u1EADt kh\u1EA9u." });
      return;
    }
    const found = await findUserForLogin(username);
    if (!found || !found.is_active || !verifyPassword(password, found.password_hash)) {
      res.status(401).json({ error: "T\xEAn \u0111\u0103ng nh\u1EADp ho\u1EB7c m\u1EADt kh\u1EA9u kh\xF4ng \u0111\xFAng." });
      return;
    }
    const { password_hash: _omit, ...safeUser } = found;
    const token = signSessionToken(safeUser.id, safeUser.role);
    res.json({ token, user: safeUser });
  } catch (err) {
    console.error("Login failed:", err);
    res.status(500).json({ error: "L\u1ED7i \u0111\u0103ng nh\u1EADp h\u1EC7 th\u1ED1ng." });
  }
});
app.get("/api/auth/me", requireAuth, (req, res) => {
  res.json({ user: req.authUser });
});
app.get("/api/dashboard", requireAuth, async (req, res) => {
  try {
    const data = await getDashboardMetrics(getScopeDeptId(req.authUser));
    res.json(data);
  } catch (err) {
    console.error("Dashboard error:", err);
    res.status(500).json({ error: "Kh\xF4ng th\u1EC3 t\u1EA3i d\u1EEF li\u1EC7u t\u1ED5ng quan." });
  }
});
app.get("/api/catalogs", requireAuth, async (_req, res) => {
  try {
    const catalogs = await getCatalogs();
    res.json(catalogs);
  } catch (err) {
    console.error("Catalogs error:", err);
    res.status(500).json({ error: "Kh\xF4ng th\u1EC3 t\u1EA3i danh m\u1EE5c ph\xF2ng ban v\xE0 b\u1ED9 ph\u1EADn." });
  }
});
app.post("/api/departments", requireAuth, async (req, res) => {
  const user = req.authUser;
  if (!canManageCatalogs(user)) {
    res.status(403).json({ error: "B\u1EA1n kh\xF4ng c\xF3 quy\u1EC1n qu\u1EA3n l\xFD ph\xF2ng ban." });
    return;
  }
  try {
    const { code, name, description } = req.body;
    if (!code?.trim() || !name?.trim()) {
      res.status(400).json({ error: "M\xE3 v\xE0 t\xEAn ph\xF2ng ban l\xE0 b\u1EAFt bu\u1ED9c." });
      return;
    }
    const id = await dbInsert(
      "departments",
      ["code", "name", "description", "is_active", "created_by", "updated_by"],
      [
        { name: "code", value: code.trim().toUpperCase() },
        { name: "name", value: name.trim() },
        { name: "description", value: description?.trim() || null },
        { name: "is_active", value: true },
        { name: "created_by", value: user.full_name },
        { name: "updated_by", value: user.full_name }
      ]
    );
    await writeAuditLog({
      actor_user_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      action: "CREATE",
      entity_table: "departments",
      entity_id: id,
      summary: `Th\xEAm ph\xF2ng ban m\u1EDBi: ${name.trim()} (${code.trim().toUpperCase()})`
    });
    res.status(201).json({ id });
  } catch (err) {
    console.error("Create department error:", err);
    res.status(400).json({ error: "Kh\xF4ng th\u1EC3 t\u1EA1o ph\xF2ng ban (c\xF3 th\u1EC3 m\xE3 \u0111\xE3 t\u1ED3n t\u1EA1i)." });
  }
});
app.put("/api/departments/:id", requireAuth, async (req, res) => {
  const user = req.authUser;
  if (!canManageCatalogs(user)) {
    res.status(403).json({ error: "B\u1EA1n kh\xF4ng c\xF3 quy\u1EC1n c\u1EADp nh\u1EADt ph\xF2ng ban." });
    return;
  }
  try {
    const id = Number(req.params["id"]);
    const { name, description, is_active } = req.body;
    if (!name?.trim()) {
      res.status(400).json({ error: "T\xEAn ph\xF2ng ban l\xE0 b\u1EAFt bu\u1ED9c." });
      return;
    }
    const engine = getDbEngine();
    const table = engine === "mssql" ? "dbo.departments" : "departments";
    const nowExpr = engine === "mssql" ? "SYSUTCDATETIME()" : "datetime('now')";
    await dbQuery(
      `UPDATE ${table} SET name = @name, description = @description, is_active = @is_active, updated_by = @updated_by, updated_at = ${nowExpr} WHERE id = @id;`,
      [
        { name: "id", value: id },
        { name: "name", value: name.trim() },
        { name: "description", value: description?.trim() || null },
        { name: "is_active", value: Boolean(is_active) },
        { name: "updated_by", value: user.full_name }
      ]
    );
    await writeAuditLog({
      actor_user_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      action: "UPDATE",
      entity_table: "departments",
      entity_id: id,
      summary: `C\u1EADp nh\u1EADt ph\xF2ng ban #${id}: ${name.trim()} (${is_active ? "Ho\u1EA1t \u0111\u1ED9ng" : "Ng\u1EEBng s\u1EED d\u1EE5ng"})`
    });
    res.json({ ok: true });
  } catch (err) {
    console.error("Update department error:", err);
    res.status(500).json({ error: "Kh\xF4ng th\u1EC3 c\u1EADp nh\u1EADt ph\xF2ng ban." });
  }
});
app.post("/api/work-units", requireAuth, async (req, res) => {
  const user = req.authUser;
  if (!canManageCatalogs(user)) {
    res.status(403).json({ error: "B\u1EA1n kh\xF4ng c\xF3 quy\u1EC1n qu\u1EA3n l\xFD b\u1ED9 ph\u1EADn." });
    return;
  }
  try {
    const { department_id, code, name } = req.body;
    if (!department_id || !code?.trim() || !name?.trim()) {
      res.status(400).json({ error: "Ph\xF2ng ban, m\xE3 v\xE0 t\xEAn b\u1ED9 ph\u1EADn l\xE0 b\u1EAFt bu\u1ED9c." });
      return;
    }
    const id = await dbInsert(
      "work_units",
      ["department_id", "code", "name", "is_active", "created_by", "updated_by"],
      [
        { name: "department_id", value: Number(department_id) },
        { name: "code", value: code.trim().toUpperCase() },
        { name: "name", value: name.trim() },
        { name: "is_active", value: true },
        { name: "created_by", value: user.full_name },
        { name: "updated_by", value: user.full_name }
      ]
    );
    await writeAuditLog({
      actor_user_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      action: "CREATE",
      entity_table: "work_units",
      entity_id: id,
      summary: `Th\xEAm b\u1ED9 ph\u1EADn m\u1EDBi: ${name.trim()} (${code.trim().toUpperCase()})`
    });
    res.status(201).json({ id });
  } catch (err) {
    console.error("Create work unit error:", err);
    res.status(400).json({ error: "Kh\xF4ng th\u1EC3 t\u1EA1o b\u1ED9 ph\u1EADn." });
  }
});
app.put("/api/work-units/:id", requireAuth, async (req, res) => {
  const user = req.authUser;
  if (!canManageCatalogs(user)) {
    res.status(403).json({ error: "B\u1EA1n kh\xF4ng c\xF3 quy\u1EC1n c\u1EADp nh\u1EADt b\u1ED9 ph\u1EADn." });
    return;
  }
  try {
    const id = Number(req.params["id"]);
    const { department_id, name, is_active } = req.body;
    if (!department_id || !name?.trim()) {
      res.status(400).json({ error: "Ph\xF2ng ban v\xE0 t\xEAn b\u1ED9 ph\u1EADn l\xE0 b\u1EAFt bu\u1ED9c." });
      return;
    }
    const engine = getDbEngine();
    const table = engine === "mssql" ? "dbo.work_units" : "work_units";
    const nowExpr = engine === "mssql" ? "SYSUTCDATETIME()" : "datetime('now')";
    await dbQuery(
      `UPDATE ${table} SET department_id = @department_id, name = @name, is_active = @is_active, updated_by = @updated_by, updated_at = ${nowExpr} WHERE id = @id;`,
      [
        { name: "id", value: id },
        { name: "department_id", value: Number(department_id) },
        { name: "name", value: name.trim() },
        { name: "is_active", value: Boolean(is_active) },
        { name: "updated_by", value: user.full_name }
      ]
    );
    await writeAuditLog({
      actor_user_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      action: "UPDATE",
      entity_table: "work_units",
      entity_id: id,
      summary: `C\u1EADp nh\u1EADt b\u1ED9 ph\u1EADn #${id}: ${name.trim()}`
    });
    res.json({ ok: true });
  } catch (err) {
    console.error("Update work unit error:", err);
    res.status(500).json({ error: "Kh\xF4ng th\u1EC3 c\u1EADp nh\u1EADt b\u1ED9 ph\u1EADn." });
  }
});
app.post("/api/positions", requireAuth, async (req, res) => {
  const user = req.authUser;
  if (!canManageCatalogs(user)) {
    res.status(403).json({ error: "B\u1EA1n kh\xF4ng c\xF3 quy\u1EC1n qu\u1EA3n l\xFD ch\u1EE9c v\u1EE5." });
    return;
  }
  try {
    const { code, name, job_title, level } = req.body;
    if (!code?.trim() || !name?.trim() || !job_title?.trim()) {
      res.status(400).json({ error: "M\xE3, ch\u1EE9c v\u1EE5 v\xE0 v\u1ECB tr\xED c\xF4ng vi\u1EC7c l\xE0 b\u1EAFt bu\u1ED9c." });
      return;
    }
    const id = await dbInsert(
      "positions",
      ["code", "name", "job_title", "level", "is_active", "created_by", "updated_by"],
      [
        { name: "code", value: code.trim().toUpperCase() },
        { name: "name", value: name.trim() },
        { name: "job_title", value: job_title.trim() },
        { name: "level", value: Number(level || 1) },
        { name: "is_active", value: true },
        { name: "created_by", value: user.full_name },
        { name: "updated_by", value: user.full_name }
      ]
    );
    await writeAuditLog({
      actor_user_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      action: "CREATE",
      entity_table: "positions",
      entity_id: id,
      summary: `Th\xEAm ch\u1EE9c v\u1EE5 m\u1EDBi: ${name.trim()} - ${job_title.trim()}`
    });
    res.status(201).json({ id });
  } catch (err) {
    console.error("Create position error:", err);
    res.status(400).json({ error: "Kh\xF4ng th\u1EC3 t\u1EA1o ch\u1EE9c v\u1EE5." });
  }
});
app.put("/api/positions/:id", requireAuth, async (req, res) => {
  const user = req.authUser;
  if (!canManageCatalogs(user)) {
    res.status(403).json({ error: "B\u1EA1n kh\xF4ng c\xF3 quy\u1EC1n c\u1EADp nh\u1EADt ch\u1EE9c v\u1EE5." });
    return;
  }
  try {
    const id = Number(req.params["id"]);
    const { name, job_title, level, is_active } = req.body;
    if (!name?.trim() || !job_title?.trim()) {
      res.status(400).json({ error: "T\xEAn ch\u1EE9c v\u1EE5 v\xE0 v\u1ECB tr\xED c\xF4ng vi\u1EC7c l\xE0 b\u1EAFt bu\u1ED9c." });
      return;
    }
    const engine = getDbEngine();
    const table = engine === "mssql" ? "dbo.positions" : "positions";
    const nowExpr = engine === "mssql" ? "SYSUTCDATETIME()" : "datetime('now')";
    await dbQuery(
      `UPDATE ${table} SET name = @name, job_title = @job_title, level = @level, is_active = @is_active, updated_by = @updated_by, updated_at = ${nowExpr} WHERE id = @id;`,
      [
        { name: "id", value: id },
        { name: "name", value: name.trim() },
        { name: "job_title", value: job_title.trim() },
        { name: "level", value: Number(level || 1) },
        { name: "is_active", value: Boolean(is_active) },
        { name: "updated_by", value: user.full_name }
      ]
    );
    await writeAuditLog({
      actor_user_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      action: "UPDATE",
      entity_table: "positions",
      entity_id: id,
      summary: `C\u1EADp nh\u1EADt ch\u1EE9c v\u1EE5 #${id}: ${name.trim()}`
    });
    res.json({ ok: true });
  } catch (err) {
    console.error("Update position error:", err);
    res.status(500).json({ error: "Kh\xF4ng th\u1EC3 c\u1EADp nh\u1EADt ch\u1EE9c v\u1EE5." });
  }
});
app.get("/api/employees", requireAuth, async (req, res) => {
  try {
    const user = req.authUser;
    const q = req.query;
    const result = await queryEmployees({
      search: typeof q["search"] === "string" ? q["search"] : void 0,
      departmentId: q["departmentId"] ? Number(q["departmentId"]) : null,
      workUnitId: q["workUnitId"] ? Number(q["workUnitId"]) : null,
      status: typeof q["status"] === "string" && q["status"] ? q["status"] : void 0,
      hireFrom: typeof q["hireFrom"] === "string" && q["hireFrom"] ? q["hireFrom"] : void 0,
      hireTo: typeof q["hireTo"] === "string" && q["hireTo"] ? q["hireTo"] : void 0,
      sortBy: typeof q["sortBy"] === "string" ? q["sortBy"] : "employee_code",
      sortDir: q["sortDir"] === "desc" ? "desc" : "asc",
      page: q["page"] ? Number(q["page"]) : 1,
      pageSize: q["pageSize"] ? Number(q["pageSize"]) : 15,
      scopeDepartmentId: getScopeDeptId(user)
    });
    res.json(result);
  } catch (err) {
    console.error("List employees error:", err);
    res.status(500).json({ error: "Kh\xF4ng th\u1EC3 t\u1EA3i danh s\xE1ch nh\xE2n vi\xEAn." });
  }
});
app.get("/api/employees/export", requireAuth, async (req, res) => {
  const user = req.authUser;
  if (!canExportReports(user)) {
    res.status(403).json({ error: "B\u1EA1n kh\xF4ng c\xF3 quy\u1EC1n xu\u1EA5t Excel." });
    return;
  }
  try {
    const q = req.query;
    const result = await queryEmployees({
      search: typeof q["search"] === "string" ? q["search"] : void 0,
      departmentId: q["departmentId"] ? Number(q["departmentId"]) : null,
      workUnitId: q["workUnitId"] ? Number(q["workUnitId"]) : null,
      status: typeof q["status"] === "string" && q["status"] ? q["status"] : void 0,
      hireFrom: typeof q["hireFrom"] === "string" && q["hireFrom"] ? q["hireFrom"] : void 0,
      hireTo: typeof q["hireTo"] === "string" && q["hireTo"] ? q["hireTo"] : void 0,
      sortBy: typeof q["sortBy"] === "string" ? q["sortBy"] : "employee_code",
      sortDir: q["sortDir"] === "desc" ? "desc" : "asc",
      page: 1,
      pageSize: 200,
      scopeDepartmentId: getScopeDeptId(user)
    });
    const wb = new ExcelJS2.Workbook();
    const ws = wb.addWorksheet("Danh s\xE1ch nh\xE2n vi\xEAn");
    ws.columns = [
      { header: "M\xE3 NV", key: "employee_code", width: 14 },
      { header: "H\u1ECD v\xE0 t\xEAn", key: "full_name", width: 26 },
      { header: "Gi\u1EDBi t\xEDnh", key: "gender", width: 10 },
      { header: "Ng\xE0y sinh", key: "date_of_birth", width: 14 },
      { header: "S\u1ED1 \u0111i\u1EC7n tho\u1EA1i", key: "phone", width: 15 },
      { header: "S\u1ED1 CCCD (\u1EA8n)", key: "id_card_masked", width: 16 },
      { header: "Ph\xF2ng ban", key: "department_name", width: 26 },
      { header: "B\u1ED9 ph\u1EADn", key: "work_unit_name", width: 18 },
      { header: "Ch\u1EE9c v\u1EE5", key: "position_name", width: 18 },
      { header: "Ng\xE0y v\xE0o l\xE0m", key: "hire_date", width: 14 },
      { header: "Th\xE2m ni\xEAn", key: "tenure_label", width: 18 },
      { header: "Lo\u1EA1i h\u1EE3p \u0111\u1ED3ng", key: "contract_type", width: 24 },
      { header: "Tr\u1EA1ng th\xE1i", key: "work_status", width: 16 }
    ];
    ws.getRow(1).font = { bold: true };
    result.items.forEach((item) => ws.addRow(item));
    const buffer = await wb.xlsx.writeBuffer();
    await writeAuditLog({
      actor_user_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      action: "EXPORT_EXCEL",
      entity_table: "employees",
      summary: `Xu\u1EA5t danh s\xE1ch nh\xE2n vi\xEAn (${result.items.length} h\u1ED3 s\u01A1)`
    });
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    res.setHeader("Content-Disposition", 'attachment; filename="TungYang_NhanVien.xlsx"');
    res.send(Buffer.from(buffer));
  } catch (err) {
    console.error("Export employees error:", err);
    res.status(500).json({ error: "Kh\xF4ng th\u1EC3 xu\u1EA5t file Excel." });
  }
});
app.get("/api/employees/import-template", requireAuth, async (req, res) => {
  const user = req.authUser;
  if (!canWriteEmployees(user)) {
    res.status(403).json({ error: "B\u1EA1n kh\xF4ng c\xF3 quy\u1EC1n t\u1EA3i file m\u1EABu nh\u1EADp nh\xE2n vi\xEAn." });
    return;
  }
  try {
    const buffer = await buildEmployeeImportTemplateBuffer();
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="TungYang_Mau_Nhap_NhanVien.xlsx"'
    );
    res.send(buffer);
  } catch (err) {
    console.error("Import template error:", err);
    res.status(500).json({ error: "Kh\xF4ng th\u1EC3 t\u1EA1o file m\u1EABu Excel." });
  }
});
app.post(
  "/api/employees/import",
  requireAuth,
  express.raw({
    type: [
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/octet-stream"
    ],
    limit: "5mb"
  }),
  async (req, res) => {
    const user = req.authUser;
    if (!canWriteEmployees(user)) {
      res.status(403).json({ error: "B\u1EA1n kh\xF4ng c\xF3 quy\u1EC1n nh\u1EADp nh\xE2n vi\xEAn t\u1EEB Excel." });
      return;
    }
    try {
      const buf = req.body;
      if (!Buffer.isBuffer(buf) || buf.length < 4) {
        res.status(400).json({ error: "Vui l\xF2ng ch\u1ECDn file Excel (.xlsx) h\u1EE3p l\u1EC7." });
        return;
      }
      if (buf[0] !== 80 || buf[1] !== 75) {
        res.status(400).json({ error: "\u0110\u1ECBnh d\u1EA1ng file kh\xF4ng h\u1EE3p l\u1EC7. Ch\u1EC9 h\u1ED7 tr\u1EE3 file Excel (.xlsx)." });
        return;
      }
      const dryRun = req.query["dryRun"] === "true";
      const rawFileName = typeof req.query["fileName"] === "string" ? req.query["fileName"] : "import.xlsx";
      const result = await importEmployeesFromExcelBuffer(buf, user.full_name, dryRun);
      if (!dryRun && result.importedCount > 0) {
        await writeAuditLog({
          actor_user_id: user.id,
          actor_name: user.full_name,
          actor_role: user.role,
          action: "IMPORT_EXCEL",
          entity_table: "employees",
          summary: `Nh\u1EADp ${result.importedCount} h\u1ED3 s\u01A1 nh\xE2n vi\xEAn t\u1EEB file Excel (${rawFileName})`,
          changes_json: {
            fileName: rawFileName,
            totalRows: result.totalRows,
            importedCount: result.importedCount,
            errorCount: result.errorCount
          }
        });
      }
      res.json(result);
    } catch (err) {
      console.error("Import employees error:", err);
      res.status(400).json({
        error: err instanceof Error ? err.message : "Kh\xF4ng th\u1EC3 \u0111\u1ECDc d\u1EEF li\u1EC7u t\u1EEB file Excel."
      });
    }
  }
);
app.post("/api/employees", requireAuth, async (req, res) => {
  const user = req.authUser;
  if (!canWriteEmployees(user)) {
    res.status(403).json({ error: "B\u1EA1n kh\xF4ng c\xF3 quy\u1EC1n th\xEAm nh\xE2n vi\xEAn." });
    return;
  }
  try {
    const body = req.body;
    const requiredFields = [
      "employee_code",
      "full_name",
      "gender",
      "date_of_birth",
      "id_card_number",
      "phone",
      "hire_date",
      "department_id",
      "work_unit_id",
      "position_id",
      "work_status"
    ];
    for (const f of requiredFields) {
      if (!body[f]) {
        res.status(400).json({ error: `Thi\u1EBFu th\xF4ng tin b\u1EAFt bu\u1ED9c: ${f}` });
        return;
      }
    }
    const empId = await createEmployeeRecord(
      {
        employee_code: String(body["employee_code"]),
        full_name: String(body["full_name"]),
        gender: String(body["gender"]),
        date_of_birth: String(body["date_of_birth"]),
        place_of_birth: body["place_of_birth"] ? String(body["place_of_birth"]) : null,
        nationality: body["nationality"] ? String(body["nationality"]) : "Vi\u1EC7t Nam",
        ethnicity: body["ethnicity"] ? String(body["ethnicity"]) : null,
        hometown: body["hometown"] ? String(body["hometown"]) : null,
        education_level: body["education_level"] ? String(body["education_level"]) : null,
        professional_level: body["professional_level"] ? String(body["professional_level"]) : null,
        major: body["major"] ? String(body["major"]) : null,
        school_name: body["school_name"] ? String(body["school_name"]) : null,
        id_card_number: String(body["id_card_number"]),
        id_card_issue_date: body["id_card_issue_date"] ? String(body["id_card_issue_date"]) : null,
        id_card_issue_place: body["id_card_issue_place"] ? String(body["id_card_issue_place"]) : null,
        permanent_address: body["permanent_address"] ? String(body["permanent_address"]) : null,
        current_address: body["current_address"] ? String(body["current_address"]) : null,
        phone: String(body["phone"]),
        email: body["email"] ? String(body["email"]) : null,
        marital_status: body["marital_status"] ? String(body["marital_status"]) : null,
        hire_date: String(body["hire_date"]),
        department_id: Number(body["department_id"]),
        work_unit_id: Number(body["work_unit_id"]),
        position_id: Number(body["position_id"]),
        job_position: body["job_position"] ? String(body["job_position"]) : null,
        direct_manager_name: body["direct_manager_name"] ? String(body["direct_manager_name"]) : null,
        employee_type: body["employee_type"] ? String(body["employee_type"]) : "Ch\xEDnh th\u1EE9c",
        work_status: String(body["work_status"]),
        probation_end_date: body["probation_end_date"] ? String(body["probation_end_date"]) : null
      },
      user.full_name
    );
    await writeAuditLog({
      actor_user_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      action: "CREATE",
      entity_table: "employees",
      entity_id: empId,
      employee_id: empId,
      summary: `Th\xEAm h\u1ED3 s\u01A1 nh\xE2n vi\xEAn ${String(body["employee_code"]).toUpperCase()} - ${String(body["full_name"])}`
    });
    res.status(201).json({ id: empId });
  } catch (err) {
    console.error("Create employee error:", err);
    res.status(400).json({ error: "Kh\xF4ng th\u1EC3 t\u1EA1o nh\xE2n vi\xEAn (ki\u1EC3m tra m\xE3 nh\xE2n vi\xEAn kh\xF4ng b\u1ECB tr\xF9ng)." });
  }
});
app.post("/api/employees/bulk", requireAuth, async (req, res) => {
  const user = req.authUser;
  if (!canWriteEmployees(user)) {
    res.status(403).json({ error: "B\u1EA1n kh\xF4ng c\xF3 quy\u1EC1n th\u1EF1c hi\u1EC7n thao t\xE1c h\xE0ng lo\u1EA1t." });
    return;
  }
  try {
    const { employeeIds, action, work_status, department_id, work_unit_id } = req.body;
    if (!Array.isArray(employeeIds) || employeeIds.length === 0) {
      res.status(400).json({ error: "Vui l\xF2ng ch\u1ECDn \xEDt nh\u1EA5t m\u1ED9t nh\xE2n vi\xEAn." });
      return;
    }
    for (const empId of employeeIds) {
      if (action === "status_change" && work_status) {
        await updateEmployeeRecord(Number(empId), { work_status }, user.full_name);
      } else if (action === "transfer" && department_id && work_unit_id) {
        await updateEmployeeRecord(
          Number(empId),
          { department_id: Number(department_id), work_unit_id: Number(work_unit_id) },
          user.full_name
        );
      }
    }
    await writeAuditLog({
      actor_user_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      action: "BULK_UPDATE",
      entity_table: "employees",
      summary: `Thao t\xE1c h\xE0ng lo\u1EA1t (${action}) cho ${employeeIds.length} nh\xE2n vi\xEAn`,
      changes_json: { employeeIds, action, work_status, department_id, work_unit_id }
    });
    res.json({ ok: true, count: employeeIds.length });
  } catch (err) {
    console.error("Bulk update error:", err);
    res.status(500).json({ error: "Kh\xF4ng th\u1EC3 th\u1EF1c hi\u1EC7n thao t\xE1c h\xE0ng lo\u1EA1t." });
  }
});
app.get("/api/employees/:id", requireAuth, async (req, res) => {
  try {
    const user = req.authUser;
    const id = Number(req.params["id"]);
    const allowSensitive = canViewSensitive(user);
    const detail = await getEmployeeDetail(id, allowSensitive);
    if (!detail) {
      res.status(404).json({ error: "Kh\xF4ng t\xECm th\u1EA5y h\u1ED3 s\u01A1 nh\xE2n vi\xEAn." });
      return;
    }
    if (user.role === "department_manager" && detail.department_id !== user.department_id) {
      res.status(403).json({ error: "B\u1EA1n ch\u1EC9 \u0111\u01B0\u1EE3c xem nh\xE2n vi\xEAn thu\u1ED9c ph\xF2ng ban c\u1EE7a m\xECnh." });
      return;
    }
    const sub = await getEmployeeSubResources(id, allowSensitive);
    res.json({
      employee: detail,
      ...sub,
      permissions: {
        canEdit: canWriteEmployees(user),
        canViewSensitive: allowSensitive,
        canSoftDelete: user.role === "admin"
      }
    });
  } catch (err) {
    console.error("Employee detail error:", err);
    res.status(500).json({ error: "Kh\xF4ng th\u1EC3 t\u1EA3i chi ti\u1EBFt h\u1ED3 s\u01A1 nh\xE2n vi\xEAn." });
  }
});
app.put("/api/employees/:id", requireAuth, async (req, res) => {
  const user = req.authUser;
  if (!canWriteEmployees(user)) {
    res.status(403).json({ error: "B\u1EA1n kh\xF4ng c\xF3 quy\u1EC1n ch\u1EC9nh s\u1EEDa h\u1ED3 s\u01A1 nh\xE2n vi\xEAn." });
    return;
  }
  try {
    const id = Number(req.params["id"]);
    await updateEmployeeRecord(id, req.body, user.full_name);
    await writeAuditLog({
      actor_user_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      action: "UPDATE",
      entity_table: "employees",
      entity_id: id,
      employee_id: id,
      summary: `C\u1EADp nh\u1EADt h\u1ED3 s\u01A1 nh\xE2n vi\xEAn #${id}`
    });
    res.json({ ok: true });
  } catch (err) {
    console.error("Update employee error:", err);
    res.status(500).json({ error: "Kh\xF4ng th\u1EC3 c\u1EADp nh\u1EADt h\u1ED3 s\u01A1 nh\xE2n vi\xEAn." });
  }
});
app.delete("/api/employees/:id", requireAuth, async (req, res) => {
  const user = req.authUser;
  if (user.role !== "admin") {
    res.status(403).json({ error: "Ch\u1EC9 Admin m\u1EDBi c\xF3 quy\u1EC1n l\u01B0u tr\u1EEF/\u1EA9n h\u1ED3 s\u01A1 nh\xE2n vi\xEAn." });
    return;
  }
  try {
    const id = Number(req.params["id"]);
    const engine = getDbEngine();
    const table = engine === "mssql" ? "dbo.employees" : "employees";
    const nowExpr = engine === "mssql" ? "SYSUTCDATETIME()" : "datetime('now')";
    await dbQuery(
      `UPDATE ${table} SET is_deleted = 1, updated_by = @actor, updated_at = ${nowExpr} WHERE id = @id;`,
      [
        { name: "id", value: id },
        { name: "actor", value: user.full_name }
      ]
    );
    await writeAuditLog({
      actor_user_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      action: "SOFT_DELETE",
      entity_table: "employees",
      entity_id: id,
      employee_id: id,
      summary: `\u0110\u01B0a h\u1ED3 s\u01A1 nh\xE2n vi\xEAn #${id} v\xE0o tr\u1EA1ng th\xE1i l\u01B0u tr\u1EEF (kh\xF4ng x\xF3a c\u1EE9ng)`
    });
    res.json({ ok: true });
  } catch (err) {
    console.error("Soft delete error:", err);
    res.status(500).json({ error: "Kh\xF4ng th\u1EC3 l\u01B0u tr\u1EEF h\u1ED3 s\u01A1 nh\xE2n vi\xEAn." });
  }
});
app.post("/api/employees/:id/contracts", requireAuth, async (req, res) => {
  const user = req.authUser;
  if (!canWriteEmployees(user)) {
    res.status(403).json({ error: "Kh\xF4ng c\xF3 quy\u1EC1n qu\u1EA3n l\xFD h\u1EE3p \u0111\u1ED3ng." });
    return;
  }
  try {
    const empId = Number(req.params["id"]);
    const { contract_number, contract_type, signed_date, start_date, end_date, status, notes } = req.body;
    if (!contract_number || !contract_type || !signed_date || !start_date || !status) {
      res.status(400).json({ error: "Thi\u1EBFu th\xF4ng tin h\u1EE3p \u0111\u1ED3ng b\u1EAFt bu\u1ED9c." });
      return;
    }
    const id = await dbInsert(
      "employee_contracts",
      [
        "employee_id",
        "contract_number",
        "contract_type",
        "signed_date",
        "start_date",
        "end_date",
        "status",
        "notes",
        "created_by",
        "updated_by"
      ],
      [
        { name: "employee_id", value: empId },
        { name: "contract_number", value: contract_number.trim() },
        { name: "contract_type", value: contract_type },
        { name: "signed_date", value: signed_date },
        { name: "start_date", value: start_date },
        { name: "end_date", value: end_date || null },
        { name: "status", value: status },
        { name: "notes", value: notes || null },
        { name: "created_by", value: user.full_name },
        { name: "updated_by", value: user.full_name }
      ]
    );
    await writeAuditLog({
      actor_user_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      action: "CREATE",
      entity_table: "employee_contracts",
      entity_id: id,
      employee_id: empId,
      summary: `Th\xEAm h\u1EE3p \u0111\u1ED3ng ${contract_number} cho nh\xE2n vi\xEAn #${empId}`
    });
    res.status(201).json({ id });
  } catch (err) {
    console.error("Create contract error:", err);
    res.status(400).json({ error: "Kh\xF4ng th\u1EC3 t\u1EA1o h\u1EE3p \u0111\u1ED3ng (ki\u1EC3m tra s\u1ED1 h\u1EE3p \u0111\u1ED3ng kh\xF4ng tr\xF9ng)." });
  }
});
app.put("/api/contracts/:contractId", requireAuth, async (req, res) => {
  const user = req.authUser;
  if (!canWriteEmployees(user)) {
    res.status(403).json({ error: "Kh\xF4ng c\xF3 quy\u1EC1n c\u1EADp nh\u1EADt h\u1EE3p \u0111\u1ED3ng." });
    return;
  }
  try {
    const id = Number(req.params["contractId"]);
    const { contract_type, signed_date, start_date, end_date, status, notes } = req.body;
    const engine = getDbEngine();
    const table = engine === "mssql" ? "dbo.employee_contracts" : "employee_contracts";
    const nowExpr = engine === "mssql" ? "SYSUTCDATETIME()" : "datetime('now')";
    await dbQuery(
      `UPDATE ${table} SET contract_type = @contract_type, signed_date = @signed_date, start_date = @start_date, end_date = @end_date, status = @status, notes = @notes, updated_by = @updated_by, updated_at = ${nowExpr} WHERE id = @id;`,
      [
        { name: "id", value: id },
        { name: "contract_type", value: contract_type },
        { name: "signed_date", value: signed_date },
        { name: "start_date", value: start_date },
        { name: "end_date", value: end_date || null },
        { name: "status", value: status },
        { name: "notes", value: notes || null },
        { name: "updated_by", value: user.full_name }
      ]
    );
    await writeAuditLog({
      actor_user_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      action: "UPDATE",
      entity_table: "employee_contracts",
      entity_id: id,
      summary: `C\u1EADp nh\u1EADt h\u1EE3p \u0111\u1ED3ng #${id} (${status})`
    });
    res.json({ ok: true });
  } catch (err) {
    console.error("Update contract error:", err);
    res.status(500).json({ error: "Kh\xF4ng th\u1EC3 c\u1EADp nh\u1EADt h\u1EE3p \u0111\u1ED3ng." });
  }
});
app.post("/api/employees/:id/insurances", requireAuth, async (req, res) => {
  const user = req.authUser;
  if (!canWriteEmployees(user)) {
    res.status(403).json({ error: "Kh\xF4ng c\xF3 quy\u1EC1n c\u1EADp nh\u1EADt b\u1EA3o hi\u1EC3m." });
    return;
  }
  try {
    const empId = Number(req.params["id"]);
    const { social_insurance_number, start_date, status, notes } = req.body;
    if (!social_insurance_number || !status) {
      res.status(400).json({ error: "M\xE3 s\u1ED1 BHXH v\xE0 tr\u1EA1ng th\xE1i l\xE0 b\u1EAFt bu\u1ED9c." });
      return;
    }
    const id = await dbInsert(
      "employee_insurances",
      ["employee_id", "social_insurance_number", "start_date", "status", "notes", "created_by", "updated_by"],
      [
        { name: "employee_id", value: empId },
        { name: "social_insurance_number", value: social_insurance_number.trim() },
        { name: "start_date", value: start_date || null },
        { name: "status", value: status },
        { name: "notes", value: notes || null },
        { name: "created_by", value: user.full_name },
        { name: "updated_by", value: user.full_name }
      ]
    );
    await writeAuditLog({
      actor_user_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      action: "CREATE",
      entity_table: "employee_insurances",
      entity_id: id,
      employee_id: empId,
      summary: `C\u1EADp nh\u1EADt BHXH cho nh\xE2n vi\xEAn #${empId} (${status})`
    });
    res.status(201).json({ id });
  } catch (err) {
    console.error("Insurance error:", err);
    res.status(500).json({ error: "Kh\xF4ng th\u1EC3 l\u01B0u th\xF4ng tin b\u1EA3o hi\u1EC3m." });
  }
});
app.put("/api/insurances/:insuranceId", requireAuth, async (req, res) => {
  const user = req.authUser;
  if (!canWriteEmployees(user)) {
    res.status(403).json({ error: "Kh\xF4ng c\xF3 quy\u1EC1n c\u1EADp nh\u1EADt b\u1EA3o hi\u1EC3m." });
    return;
  }
  try {
    const id = Number(req.params["insuranceId"]);
    const { social_insurance_number, start_date, status, notes } = req.body;
    const engine = getDbEngine();
    const table = engine === "mssql" ? "dbo.employee_insurances" : "employee_insurances";
    const nowExpr = engine === "mssql" ? "SYSUTCDATETIME()" : "datetime('now')";
    await dbQuery(
      `UPDATE ${table} SET social_insurance_number = @num, start_date = @start_date, status = @status, notes = @notes, updated_by = @updated_by, updated_at = ${nowExpr} WHERE id = @id;`,
      [
        { name: "id", value: id },
        { name: "num", value: social_insurance_number.trim() },
        { name: "start_date", value: start_date || null },
        { name: "status", value: status },
        { name: "notes", value: notes || null },
        { name: "updated_by", value: user.full_name }
      ]
    );
    await writeAuditLog({
      actor_user_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      action: "UPDATE",
      entity_table: "employee_insurances",
      entity_id: id,
      summary: `C\u1EADp nh\u1EADt th\xF4ng tin BHXH #${id}`
    });
    res.json({ ok: true });
  } catch (err) {
    console.error("Update insurance error:", err);
    res.status(500).json({ error: "Kh\xF4ng th\u1EC3 c\u1EADp nh\u1EADt th\xF4ng tin BHXH." });
  }
});
app.post("/api/employees/:id/dependents", requireAuth, async (req, res) => {
  const user = req.authUser;
  if (!canWriteEmployees(user)) {
    res.status(403).json({ error: "Kh\xF4ng c\xF3 quy\u1EC1n c\u1EADp nh\u1EADt ng\u01B0\u1EDDi th\xE2n." });
    return;
  }
  try {
    const empId = Number(req.params["id"]);
    const {
      full_name,
      relationship,
      date_of_birth,
      phone,
      address,
      is_tax_dependent,
      tax_deduction_start,
      tax_deduction_end,
      notes
    } = req.body;
    if (!full_name || !relationship) {
      res.status(400).json({ error: "H\u1ECD t\xEAn v\xE0 m\u1ED1i quan h\u1EC7 l\xE0 b\u1EAFt bu\u1ED9c." });
      return;
    }
    const id = await dbInsert(
      "employee_dependents",
      [
        "employee_id",
        "full_name",
        "relationship",
        "date_of_birth",
        "phone",
        "address",
        "is_tax_dependent",
        "tax_deduction_start",
        "tax_deduction_end",
        "notes",
        "created_by",
        "updated_by"
      ],
      [
        { name: "employee_id", value: empId },
        { name: "full_name", value: String(full_name).trim() },
        { name: "relationship", value: String(relationship).trim() },
        { name: "date_of_birth", value: date_of_birth ? String(date_of_birth) : null },
        { name: "phone", value: phone ? String(phone) : null },
        { name: "address", value: address ? String(address) : null },
        { name: "is_tax_dependent", value: Boolean(is_tax_dependent) },
        { name: "tax_deduction_start", value: tax_deduction_start ? String(tax_deduction_start) : null },
        { name: "tax_deduction_end", value: tax_deduction_end ? String(tax_deduction_end) : null },
        { name: "notes", value: notes ? String(notes) : null },
        { name: "created_by", value: user.full_name },
        { name: "updated_by", value: user.full_name }
      ]
    );
    await writeAuditLog({
      actor_user_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      action: "CREATE",
      entity_table: "employee_dependents",
      entity_id: id,
      employee_id: empId,
      summary: `Th\xEAm ng\u01B0\u1EDDi th\xE2n / ng\u01B0\u1EDDi ph\u1EE5 thu\u1ED9c cho nh\xE2n vi\xEAn #${empId}`
    });
    res.status(201).json({ id });
  } catch (err) {
    console.error("Create dependent error:", err);
    res.status(500).json({ error: "Kh\xF4ng th\u1EC3 th\xEAm ng\u01B0\u1EDDi th\xE2n." });
  }
});
app.delete("/api/dependents/:dependentId", requireAuth, async (req, res) => {
  const user = req.authUser;
  if (!canWriteEmployees(user)) {
    res.status(403).json({ error: "Kh\xF4ng c\xF3 quy\u1EC1n x\xF3a ng\u01B0\u1EDDi ph\u1EE5 thu\u1ED9c." });
    return;
  }
  try {
    const id = Number(req.params["dependentId"]);
    const engine = getDbEngine();
    const table = engine === "mssql" ? "dbo.employee_dependents" : "employee_dependents";
    await dbQuery(`DELETE FROM ${table} WHERE id = @id;`, [{ name: "id", value: id }]);
    await writeAuditLog({
      actor_user_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      action: "DELETE",
      entity_table: "employee_dependents",
      entity_id: id,
      summary: `X\xF3a th\xF4ng tin ng\u01B0\u1EDDi th\xE2n #${id}`
    });
    res.json({ ok: true });
  } catch (err) {
    console.error("Delete dependent error:", err);
    res.status(500).json({ error: "Kh\xF4ng th\u1EC3 x\xF3a ng\u01B0\u1EDDi th\xE2n." });
  }
});
app.put("/api/employees/:id/checklist/:docId", requireAuth, async (req, res) => {
  const user = req.authUser;
  if (!canWriteEmployees(user)) {
    res.status(403).json({ error: "Kh\xF4ng c\xF3 quy\u1EC1n c\u1EADp nh\u1EADt t\xECnh tr\u1EA1ng h\u1ED3 s\u01A1 gi\u1EA5y." });
    return;
  }
  try {
    const empId = Number(req.params["id"]);
    const docId = Number(req.params["docId"]);
    const { status, received_date, confirmed_by, notes } = req.body;
    const allowedStatuses = ["Ch\u01B0a nh\u1EADn", "\u0110\xE3 nh\u1EADn", "C\u1EA7n b\u1ED5 sung", "Kh\xF4ng \xE1p d\u1EE5ng"];
    if (!allowedStatuses.includes(status)) {
      res.status(400).json({ error: "Tr\u1EA1ng th\xE1i h\u1ED3 s\u01A1 kh\xF4ng h\u1EE3p l\u1EC7." });
      return;
    }
    const engine = getDbEngine();
    const table = engine === "mssql" ? "dbo.employee_documents_checklist" : "employee_documents_checklist";
    const nowExpr = engine === "mssql" ? "SYSUTCDATETIME()" : "datetime('now')";
    await dbQuery(
      `UPDATE ${table}
       SET status = @status, received_date = @received_date, confirmed_by = @confirmed_by,
           notes = @notes, updated_by = @updated_by, updated_at = ${nowExpr}
       WHERE id = @docId AND employee_id = @empId;`,
      [
        { name: "docId", value: docId },
        { name: "empId", value: empId },
        { name: "status", value: status },
        { name: "received_date", value: received_date || null },
        { name: "confirmed_by", value: confirmed_by || (status === "\u0110\xE3 nh\u1EADn" ? user.full_name : null) },
        { name: "notes", value: notes || null },
        { name: "updated_by", value: user.full_name }
      ]
    );
    await writeAuditLog({
      actor_user_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      action: "UPDATE",
      entity_table: "employee_documents_checklist",
      entity_id: docId,
      employee_id: empId,
      summary: `C\u1EADp nh\u1EADt tr\u1EA1ng th\xE1i h\u1ED3 s\u01A1 gi\u1EA5y #${docId} sang "${status}"`
    });
    res.json({ ok: true });
  } catch (err) {
    console.error("Update checklist error:", err);
    res.status(500).json({ error: "Kh\xF4ng th\u1EC3 c\u1EADp nh\u1EADt h\u1ED3 s\u01A1 gi\u1EA5y." });
  }
});
app.post("/api/employees/:id/salaries", requireAuth, async (req, res) => {
  const user = req.authUser;
  if (!canWriteEmployees(user)) {
    res.status(403).json({ error: "Kh\xF4ng c\xF3 quy\u1EC1n c\u1EADp nh\u1EADt l\u1ECBch s\u1EED l\u01B0\u01A1ng." });
    return;
  }
  try {
    const empId = Number(req.params["id"]);
    const { effective_date, base_salary, allowance_amount, reason, notes } = req.body;
    if (!effective_date || base_salary === void 0) {
      res.status(400).json({ error: "Ng\xE0y hi\u1EC7u l\u1EF1c v\xE0 l\u01B0\u01A1ng c\u01A1 b\u1EA3n l\xE0 b\u1EAFt bu\u1ED9c." });
      return;
    }
    const id = await dbInsert(
      "employee_salary_histories",
      ["employee_id", "effective_date", "base_salary", "allowance_amount", "currency", "reason", "notes", "created_by"],
      [
        { name: "employee_id", value: empId },
        { name: "effective_date", value: String(effective_date) },
        { name: "base_salary", value: Number(base_salary) },
        { name: "allowance_amount", value: Number(allowance_amount || 0) },
        { name: "currency", value: "VND" },
        { name: "reason", value: reason ? String(reason) : null },
        { name: "notes", value: notes ? String(notes) : null },
        { name: "created_by", value: user.full_name }
      ]
    );
    await writeAuditLog({
      actor_user_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      action: "CREATE",
      entity_table: "employee_salary_histories",
      entity_id: id,
      employee_id: empId,
      summary: `\u0110i\u1EC1u ch\u1EC9nh l\u1ECBch s\u1EED l\u01B0\u01A1ng cho nh\xE2n vi\xEAn #${empId}`
    });
    res.status(201).json({ id });
  } catch (err) {
    console.error("Salary error:", err);
    res.status(500).json({ error: "Kh\xF4ng th\u1EC3 l\u01B0u l\u1ECBch s\u1EED l\u01B0\u01A1ng." });
  }
});
app.post("/api/employees/:id/notes", requireAuth, async (req, res) => {
  const user = req.authUser;
  if (!canWriteEmployees(user)) {
    res.status(403).json({ error: "Kh\xF4ng c\xF3 quy\u1EC1n th\xEAm ghi ch\xFA h\u1ED3 s\u01A1." });
    return;
  }
  try {
    const empId = Number(req.params["id"]);
    const { title, content, note_type } = req.body;
    if (!title?.trim() || !content?.trim()) {
      res.status(400).json({ error: "Ti\xEAu \u0111\u1EC1 v\xE0 n\u1ED9i dung ghi ch\xFA l\xE0 b\u1EAFt bu\u1ED9c." });
      return;
    }
    const id = await dbInsert(
      "employee_notes",
      ["employee_id", "title", "content", "note_type", "created_by", "updated_by"],
      [
        { name: "employee_id", value: empId },
        { name: "title", value: title.trim() },
        { name: "content", value: content.trim() },
        { name: "note_type", value: note_type || "Chung" },
        { name: "created_by", value: user.full_name },
        { name: "updated_by", value: user.full_name }
      ]
    );
    res.status(201).json({ id });
  } catch (err) {
    console.error("Create note error:", err);
    res.status(500).json({ error: "Kh\xF4ng th\u1EC3 th\xEAm ghi ch\xFA." });
  }
});
app.get("/api/reports", requireAuth, async (req, res) => {
  try {
    const user = req.authUser;
    const q = req.query;
    const result = await generateReportRows({
      reportType: typeof q["reportType"] === "string" ? q["reportType"] : "all",
      fromDate: typeof q["fromDate"] === "string" && q["fromDate"] ? q["fromDate"] : void 0,
      toDate: typeof q["toDate"] === "string" && q["toDate"] ? q["toDate"] : void 0,
      departmentId: q["departmentId"] ? Number(q["departmentId"]) : null,
      scopeDepartmentId: getScopeDeptId(user),
      allowSensitive: canViewSensitive(user)
    });
    res.json(result);
  } catch (err) {
    console.error("Report error:", err);
    res.status(500).json({ error: "Kh\xF4ng th\u1EC3 t\u1EA1o b\xE1o c\xE1o." });
  }
});
app.get("/api/reports/export", requireAuth, async (req, res) => {
  const user = req.authUser;
  if (!canExportReports(user)) {
    res.status(403).json({ error: "B\u1EA1n kh\xF4ng c\xF3 quy\u1EC1n xu\u1EA5t b\xE1o c\xE1o Excel." });
    return;
  }
  try {
    const q = req.query;
    const reportType = typeof q["reportType"] === "string" ? q["reportType"] : "all";
    const result = await generateReportRows({
      reportType,
      fromDate: typeof q["fromDate"] === "string" && q["fromDate"] ? q["fromDate"] : void 0,
      toDate: typeof q["toDate"] === "string" && q["toDate"] ? q["toDate"] : void 0,
      departmentId: q["departmentId"] ? Number(q["departmentId"]) : null,
      scopeDepartmentId: getScopeDeptId(user),
      allowSensitive: canViewSensitive(user)
    });
    const wb = new ExcelJS2.Workbook();
    const ws = wb.addWorksheet("B\xE1o c\xE1o TungYang HRM");
    ws.columns = result.columns.map((c) => ({
      header: c.label,
      key: c.key,
      width: Math.max(16, c.label.length + 6)
    }));
    ws.getRow(1).font = { bold: true };
    result.rows.forEach((r) => ws.addRow(r));
    const buffer = await wb.xlsx.writeBuffer();
    await writeAuditLog({
      actor_user_id: user.id,
      actor_name: user.full_name,
      actor_role: user.role,
      action: "EXPORT_REPORT",
      entity_table: "reports",
      summary: `Xu\u1EA5t b\xE1o c\xE1o Excel (${reportType}) - ${result.rows.length} d\xF2ng`
    });
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    res.setHeader("Content-Disposition", `attachment; filename="TungYang_BaoCao_${reportType}.xlsx"`);
    res.send(Buffer.from(buffer));
  } catch (err) {
    console.error("Report export error:", err);
    res.status(500).json({ error: "Kh\xF4ng th\u1EC3 xu\u1EA5t b\xE1o c\xE1o Excel." });
  }
});
app.get("/api/users", requireAuth, async (req, res) => {
  if (!canManageUsers(req.authUser)) {
    res.status(403).json({ error: "Ch\u1EC9 Admin m\u1EDBi \u0111\u01B0\u1EE3c xem danh s\xE1ch t\xE0i kho\u1EA3n." });
    return;
  }
  try {
    const users = await listUsers();
    res.json({ users });
  } catch (err) {
    console.error("List users error:", err);
    res.status(500).json({ error: "Kh\xF4ng th\u1EC3 t\u1EA3i danh s\xE1ch t\xE0i kho\u1EA3n." });
  }
});
app.post("/api/users", requireAuth, async (req, res) => {
  const actor = req.authUser;
  if (!canManageUsers(actor)) {
    res.status(403).json({ error: "Ch\u1EC9 Admin m\u1EDBi \u0111\u01B0\u1EE3c t\u1EA1o t\xE0i kho\u1EA3n." });
    return;
  }
  try {
    const { username, full_name, email, password, role, department_id, can_view_sensitive } = req.body;
    if (!username || !full_name || !email || !password || password.length < 6 || !role) {
      res.status(400).json({ error: "Vui l\xF2ng \u0111i\u1EC1n \u0111\u1EA7y \u0111\u1EE7 th\xF4ng tin t\xE0i kho\u1EA3n (m\u1EADt kh\u1EA9u >= 6 k\xFD t\u1EF1)." });
      return;
    }
    const id = await createUserAccount({
      username,
      full_name,
      email,
      password,
      role,
      department_id: department_id ?? null,
      can_view_sensitive: Boolean(can_view_sensitive)
    });
    await writeAuditLog({
      actor_user_id: actor.id,
      actor_name: actor.full_name,
      actor_role: actor.role,
      action: "CREATE_USER",
      entity_table: "users",
      entity_id: id,
      summary: `T\u1EA1o t\xE0i kho\u1EA3n ${username} (vai tr\xF2: ${role})`
    });
    res.status(201).json({ id });
  } catch (err) {
    console.error("Create user error:", err);
    res.status(400).json({ error: "Kh\xF4ng th\u1EC3 t\u1EA1o t\xE0i kho\u1EA3n (username ho\u1EB7c email \u0111\xE3 t\u1ED3n t\u1EA1i)." });
  }
});
app.put("/api/users/:id", requireAuth, async (req, res) => {
  const actor = req.authUser;
  if (!canManageUsers(actor)) {
    res.status(403).json({ error: "Ch\u1EC9 Admin m\u1EDBi \u0111\u01B0\u1EE3c ph\xE2n quy\u1EC1n t\xE0i kho\u1EA3n." });
    return;
  }
  try {
    const id = Number(req.params["id"]);
    const { full_name, role, department_id, can_view_sensitive, is_active, new_password } = req.body;
    await updateUserAccount(id, {
      full_name,
      role,
      department_id,
      can_view_sensitive,
      is_active,
      new_password
    });
    await writeAuditLog({
      actor_user_id: actor.id,
      actor_name: actor.full_name,
      actor_role: actor.role,
      action: "UPDATE_USER",
      entity_table: "users",
      entity_id: id,
      summary: `C\u1EADp nh\u1EADt ph\xE2n quy\u1EC1n t\xE0i kho\u1EA3n #${id} -> vai tr\xF2 ${role}`
    });
    res.json({ ok: true });
  } catch (err) {
    console.error("Update user error:", err);
    res.status(500).json({ error: "Kh\xF4ng th\u1EC3 c\u1EADp nh\u1EADt t\xE0i kho\u1EA3n." });
  }
});
app.get("/api/audit-logs", requireAuth, async (req, res) => {
  if (!canViewAuditLogs(req.authUser)) {
    res.status(403).json({ error: "Ch\u1EC9 Admin m\u1EDBi c\xF3 quy\u1EC1n xem nh\u1EADt k\xFD thao t\xE1c." });
    return;
  }
  try {
    const logs = await listAuditLogs(200);
    res.json({ logs });
  } catch (err) {
    console.error("Audit logs error:", err);
    res.status(500).json({ error: "Kh\xF4ng th\u1EC3 t\u1EA3i nh\u1EADt k\xFD thao t\xE1c." });
  }
});
var PORT = Number(process.env["PORT"] || 3e3);
async function startServer() {
  if (process.env["NODE_ENV"] !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path3.resolve(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path3.join(distPath, "index.html"));
    });
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`TungYang HRM server listening on http://0.0.0.0:${PORT} (DB: ${getDbEngine()})`);
  });
}
startServer();
