import React, { useEffect, useState } from 'react';
import { Copy, Database, Plus, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { AuditLog, AuthUser, Department, UserRole } from '../types/hrm.ts';
import { ROLE_LABELS, StatusLabel } from './StatusLabel.tsx';

interface AdminViewProps {
  section: 'users' | 'audit' | 'sql';
  departments: Department[];
  onNotify: (type: 'success' | 'error', msg: string) => void;
}

export const AdminView: React.FC<AdminViewProps> = ({ section, departments, onNotify }) => {
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [sqlSetup, setSqlSetup] = useState<{
    dbInfo: {
      engine: string;
      server: string | null;
      port: number;
      database: string;
    };
    sqlScript: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);

  // New user form
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('hcns');
  const [deptId, setDeptId] = useState<string>('');
  const [canSensitive, setCanSensitive] = useState(true);

  async function loadData() {
    setLoading(true);
    try {
      if (section === 'users') {
        const res = await apiFetch<{ users: AuthUser[] }>('/api/users');
        setUsers(res.users);
      } else if (section === 'audit') {
        const res = await apiFetch<{ logs: AuditLog[] }>('/api/audit-logs');
        setLogs(res.logs);
      } else {
        const res = await apiFetch<{
          dbInfo: { engine: string; server: string | null; port: number; database: string };
          sqlScript: string;
        }>('/api/system/sql-setup');
        setSqlSetup(res);
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Không thể tải dữ liệu.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section]);

  async function createUser(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/users', {
        method: 'POST',
        body: JSON.stringify({
          username,
          full_name: fullName,
          email,
          password,
          role,
          department_id: role === 'department_manager' && deptId ? Number(deptId) : null,
          can_view_sensitive: role === 'admin' || role === 'hcns' ? true : canSensitive,
        }),
      });
      setUsername('');
      setFullName('');
      setEmail('');
      setPassword('');
      onNotify('success', 'Đã tạo tài khoản và phân quyền mới.');
      await loadData();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Tạo tài khoản thất bại.');
    }
  }

  async function updateUserRole(u: AuthUser, nextRole: UserRole, nextActive: boolean, nextSensitive: boolean) {
    try {
      await apiFetch(`/api/users/${u.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          full_name: u.full_name,
          role: nextRole,
          department_id: u.department_id,
          can_view_sensitive: nextSensitive,
          is_active: nextActive,
        }),
      });
      onNotify('success', `Đã cập nhật quyền cho ${u.username}.`);
      await loadData();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Cập nhật thất bại.');
    }
  }

  async function copySql() {
    if (!sqlSetup?.sqlScript) return;
    await navigator.clipboard.writeText(sqlSetup.sqlScript);
    onNotify('success', 'Đã sao chép toàn bộ câu lệnh SQL Server vào bộ nhớ tạm.');
  }

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 animate-pulse h-64" />
    );
  }

  if (section === 'users') {
    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="text-base font-semibold text-slate-900 mb-1">
            Tạo tài khoản & Phân quyền vai trò (RBAC)
          </h2>
          <p className="text-xs text-slate-500 mb-4">
            Mọi quyền hạn được kiểm tra trực tiếp tại Backend API (Admin, HCNS, Quản lý phòng ban, Người xem).
          </p>

          <form onSubmit={createUser} className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
            <input
              type="text"
              required
              minLength={3}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Tên đăng nhập *"
              className="px-3 py-2 border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Họ và tên *"
              className="px-3 py-2 border border-slate-300 rounded-lg"
            />
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email *"
              className="px-3 py-2 border border-slate-300 rounded-lg"
            />
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Mật khẩu (>= 6 ký tự) *"
              className="px-3 py-2 border border-slate-300 rounded-lg"
            />
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              <option value="hcns">HCNS (Chỉnh sửa hồ sơ, HĐ, BHXH)</option>
              <option value="department_manager">Quản lý phòng ban (Xem theo phòng)</option>
              <option value="viewer">Người xem (Chỉ xem không nhạy cảm)</option>
              <option value="admin">Admin (Toàn quyền hệ thống)</option>
            </select>
            {role === 'department_manager' ? (
              <select
                required
                value={deptId}
                onChange={(e) => setDeptId(e.target.value)}
                className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Chọn phòng ban quản lý *</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            ) : (
              <label className="flex items-center gap-2 text-xs text-slate-700 px-2">
                <input
                  type="checkbox"
                  checked={role === 'admin' || role === 'hcns' ? true : canSensitive}
                  disabled={role === 'admin' || role === 'hcns'}
                  onChange={(e) => setCanSensitive(e.target.checked)}
                />
                Cho phép xem dữ liệu nhạy cảm (CCCD, lương, người thân)
              </label>
            )}
            <div className="sm:col-span-3 flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
              >
                <Plus className="w-4 h-4" />
                Tạo tài khoản
              </button>
            </div>
          </form>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <tr>
                  <th className="py-3 px-4">Tên đăng nhập</th>
                  <th className="py-3 px-4">Họ và tên / Email</th>
                  <th className="py-3 px-4">Vai trò</th>
                  <th className="py-3 px-4">Phạm vi phòng ban</th>
                  <th className="py-3 px-4">Dữ liệu nhạy cảm</th>
                  <th className="py-3 px-4">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900">
                      {u.username}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{u.full_name}</div>
                      <div className="text-xs text-slate-500">{u.email}</div>
                    </td>
                    <td className="py-3 px-4">
                      <select
                        value={u.role}
                        onChange={(e) =>
                          updateUserRole(u, e.target.value as UserRole, u.is_active, u.can_view_sensitive)
                        }
                        className="px-2.5 py-1 text-xs border border-slate-300 rounded bg-white"
                      >
                        <option value="admin">{ROLE_LABELS['admin']}</option>
                        <option value="hcns">{ROLE_LABELS['hcns']}</option>
                        <option value="department_manager">{ROLE_LABELS['department_manager']}</option>
                        <option value="viewer">{ROLE_LABELS['viewer']}</option>
                      </select>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">
                      {u.department_name || 'Toàn công ty'}
                    </td>
                    <td className="py-3 px-4">
                      <label className="inline-flex items-center gap-1.5 text-xs">
                        <input
                          type="checkbox"
                          checked={u.can_view_sensitive}
                          onChange={(e) =>
                            updateUserRole(u, u.role, u.is_active, e.target.checked)
                          }
                        />
                        <span>{u.can_view_sensitive ? 'Được phép' : 'Bị ẩn'}</span>
                      </label>
                    </td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => updateUserRole(u, u.role, !u.is_active, u.can_view_sensitive)}
                        className="hover:underline"
                      >
                        <StatusLabel status={u.is_active ? 'Hoạt động' : 'Ngừng sử dụng'} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  if (section === 'audit') {
    return (
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Nhật ký thao tác hệ thống</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Ghi nhận tự động các thao tác thêm, sửa, lưu trữ, phân quyền và xuất báo cáo Excel
            </p>
          </div>
          <ShieldCheck className="w-5 h-5 text-slate-400" />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-3 px-4">Thời gian (UTC)</th>
                <th className="py-3 px-4">Người thực hiện</th>
                <th className="py-3 px-4">Vai trò</th>
                <th className="py-3 px-4">Hành động</th>
                <th className="py-3 px-4">Bảng dữ liệu</th>
                <th className="py-3 px-4">Nội dung</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="py-2.5 px-4 font-mono text-slate-500 whitespace-nowrap">
                    {l.created_at.replace('T', ' ').slice(0, 19)}
                  </td>
                  <td className="py-2.5 px-4 font-medium text-slate-900">{l.actor_name}</td>
                  <td className="py-2.5 px-4 text-slate-600">
                    {ROLE_LABELS[l.actor_role] || l.actor_role}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-blue-700 font-semibold">{l.action}</td>
                  <td className="py-2.5 px-4 font-mono text-slate-600">{l.entity_table}</td>
                  <td className="py-2.5 px-4 text-slate-700">{l.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Cấu hình Microsoft SQL Server trên Windows Server
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Chế độ hiện tại:{' '}
                <strong className="font-mono text-slate-800">
                  {sqlSetup?.dbInfo.engine === 'mssql'
                    ? `SQL Server (${sqlSetup.dbInfo.server}:${sqlSetup.dbInfo.port} / ${sqlSetup.dbInfo.database})`
                    : 'SQLite cục bộ xem trước (chưa cấu hình DB_SERVER)'}
                </strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={copySql}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
          >
            <Copy className="w-3.5 h-3.5" />
            Sao chép Script SQL
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-4">
          <div>
            <div className="font-semibold text-slate-900 mb-1.5">
              Bước 1: Tạo Database trên SQL Server Management Studio (SSMS)
            </div>
            <p className="leading-relaxed">
              Mở SSMS trên Windows Server, sao chép toàn bộ nội dung script T-SQL bên dưới (hoặc file{' '}
              <code className="font-mono bg-white px-1 py-0.5 rounded border border-slate-200">
                sql/tungyang_hrm_sqlserver.sql
              </code>
              ) và nhấn <strong>Execute</strong> để tạo 13 bảng nghiệp vụ, khóa chính, khóa ngoại, index và 20 bộ phận ban đầu.
            </p>
          </div>
          <div>
            <div className="font-semibold text-slate-900 mb-1.5">
              Bước 2: Cấu hình file <code className="font-mono">.env</code> trên Windows Server
            </div>
            <pre className="font-mono bg-white p-2.5 rounded border border-slate-200 text-[11px] overflow-x-auto">
{`DB_TYPE=mssql
DB_SERVER=localhost
DB_PORT=1433
DB_NAME=TungYang_HRM
DB_USER=tungyang_app
DB_PASSWORD=MatKhauManhCuaBan
DB_ENCRYPT=false
DB_TRUST_SERVER_CERTIFICATE=true`}
            </pre>
          </div>
        </div>

        <div>
          <div className="text-xs font-semibold text-slate-700 mb-2">
            Nội dung script T-SQL (<span className="font-mono">sql/tungyang_hrm_sqlserver.sql</span>)
          </div>
          <pre className="font-mono text-[11px] leading-relaxed bg-slate-950 text-slate-100 p-4 rounded-xl overflow-x-auto max-h-[480px]">
            {sqlSetup?.sqlScript}
          </pre>
        </div>
      </div>
    </div>
  );
};
