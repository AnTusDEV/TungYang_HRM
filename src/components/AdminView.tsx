import React, { useEffect, useState } from 'react';
import { Plus, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { AuditLog, AuthUser, Department, UserRole } from '../types/hrm.ts';
import { ROLE_LABELS, RoleAvatar, StatusLabel } from './StatusLabel.tsx';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

interface AdminViewProps {
  section: 'users' | 'audit';
  departments: Department[];
  onNotify: (type: 'success' | 'error', msg: string) => void;
}

const CREATE_ROLE_LABELS: Record<UserRole, string> = {
  hcns: 'HCNS (Chỉnh sửa hồ sơ, HĐ, BHXH)',
  department_manager: 'Quản lý phòng ban (Xem theo phòng)',
  viewer: 'Người xem (Chỉ xem không nhạy cảm)',
  admin: 'Admin (Toàn quyền hệ thống)',
};

export const AdminView: React.FC<AdminViewProps> = ({ section, departments, onNotify }) => {
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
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
      } else {
        const res = await apiFetch<{ logs: AuditLog[] }>('/api/audit-logs');
        setLogs(res.logs);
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
    if (role === 'department_manager' && !deptId) {
      onNotify('error', 'Vui lòng chọn phòng ban quản lý.');
      return;
    }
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

  async function updateUserRole(
    u: AuthUser,
    nextRole: UserRole,
    nextActive: boolean,
    nextSensitive: boolean,
  ) {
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

  if (loading) {
    return (
      <Card>
        <CardContent className="p-6 space-y-3">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-48 w-full" />
        </CardContent>
      </Card>
    );
  }

  if (section === 'users') {
    const selectedDeptLabel = deptId
      ? departments.find((d) => String(d.id) === deptId)?.name || 'Chọn phòng ban quản lý *'
      : 'Chọn phòng ban quản lý *';

    return (
      <div className="space-y-6">
        <Card>
          <CardHeader className="pb-4">
            <CardTitle className="text-base font-semibold text-stone-900">
              Tạo tài khoản &amp; Phân quyền vai trò (RBAC)
            </CardTitle>
            <CardDescription className="text-xs text-stone-500">
              Mọi quyền hạn được kiểm tra trực tiếp tại Backend API (Admin, HCNS, Quản lý phòng ban, Người xem).
            </CardDescription>
          </CardHeader>

          <CardContent>
            <form onSubmit={createUser} className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
              <Input
                type="text"
                required
                minLength={3}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Tên đăng nhập *"
                className="h-9"
              />
              <Input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Họ và tên *"
                className="h-9"
              />
              <Input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email *"
                className="h-9"
              />
              <Input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Mật khẩu (>= 6 ký tự) *"
                className="h-9"
              />
              <Select value={role} onValueChange={(v) => v && setRole(v as UserRole)}>
                <SelectTrigger className="w-full h-9 bg-white">
                  <SelectValue>{CREATE_ROLE_LABELS[role]}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="hcns">{CREATE_ROLE_LABELS.hcns}</SelectItem>
                  <SelectItem value="department_manager">
                    {CREATE_ROLE_LABELS.department_manager}
                  </SelectItem>
                  <SelectItem value="viewer">{CREATE_ROLE_LABELS.viewer}</SelectItem>
                  <SelectItem value="admin">{CREATE_ROLE_LABELS.admin}</SelectItem>
                </SelectContent>
              </Select>
              {role === 'department_manager' ? (
                <Select value={deptId || '__none__'} onValueChange={(v) => setDeptId(v === '__none__' || !v ? '' : v)}>
                  <SelectTrigger className="w-full h-9 bg-white">
                    <SelectValue>{selectedDeptLabel}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">Chọn phòng ban quản lý *</SelectItem>
                    {departments.map((d) => (
                      <SelectItem key={d.id} value={String(d.id)}>
                        {d.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <label className="flex items-center gap-2 text-xs text-stone-700 px-2 cursor-pointer">
                  <Checkbox
                    checked={role === 'admin' || role === 'hcns' ? true : canSensitive}
                    disabled={role === 'admin' || role === 'hcns'}
                    onCheckedChange={(checked) => setCanSensitive(Boolean(checked))}
                  />
                  <span>Cho phép xem dữ liệu nhạy cảm (CCCD, địa chỉ, người phụ thuộc)</span>
                </label>
              )}
              <div className="sm:col-span-3 flex justify-end pt-1">
                <Button type="submit">
                  <Plus className="w-4 h-4" />
                  Tạo tài khoản
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card className="overflow-hidden py-0 gap-0">
          <Table>
            <TableHeader className="bg-stone-50">
              <TableRow>
                <TableHead className="px-4">Tên đăng nhập</TableHead>
                <TableHead className="px-4">Họ và tên / Email</TableHead>
                <TableHead className="px-4">Vai trò</TableHead>
                <TableHead className="px-4">Phạm vi phòng ban</TableHead>
                <TableHead className="px-4">Dữ liệu nhạy cảm</TableHead>
                <TableHead className="px-4">Trạng thái</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.map((u) => (
                <TableRow key={u.id}>
                  <TableCell className="px-4 font-mono text-xs font-semibold text-[#991B1B]">
                    {u.username}
                  </TableCell>
                  <TableCell className="px-4">
                    <div className="flex items-center gap-2.5">
                      <RoleAvatar role={u.role} size="sm" />
                      <div>
                        <div className="font-medium text-stone-900">{u.full_name}</div>
                        <div className="text-xs text-stone-500">{u.email}</div>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="px-4">
                    <Select
                      value={u.role}
                      onValueChange={(v) =>
                        v &&
                        updateUserRole(u, v as UserRole, u.is_active, u.can_view_sensitive)
                      }
                    >
                      <SelectTrigger size="sm" className="w-44 bg-white text-xs">
                        <SelectValue>{ROLE_LABELS[u.role] || u.role}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="admin">{ROLE_LABELS['admin']}</SelectItem>
                        <SelectItem value="hcns">{ROLE_LABELS['hcns']}</SelectItem>
                        <SelectItem value="department_manager">
                          {ROLE_LABELS['department_manager']}
                        </SelectItem>
                        <SelectItem value="viewer">{ROLE_LABELS['viewer']}</SelectItem>
                      </SelectContent>
                    </Select>
                  </TableCell>
                  <TableCell className="px-4 text-xs text-stone-600">
                    {u.department_name || 'Toàn công ty'}
                  </TableCell>
                  <TableCell className="px-4">
                    <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                      <Checkbox
                        checked={u.can_view_sensitive}
                        onCheckedChange={(checked) =>
                          updateUserRole(u, u.role, u.is_active, Boolean(checked))
                        }
                      />
                      <span>{u.can_view_sensitive ? 'Được phép' : 'Bị ẩn'}</span>
                    </label>
                  </TableCell>
                  <TableCell className="px-4">
                    <button
                      type="button"
                      onClick={() => updateUserRole(u, u.role, !u.is_active, u.can_view_sensitive)}
                      className="hover:opacity-80 transition-opacity"
                    >
                      <StatusLabel status={u.is_active ? 'Hoạt động' : 'Ngừng sử dụng'} />
                    </button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      </div>
    );
  }

  return (
    <Card className="overflow-hidden py-0 gap-0">
      <div className="px-6 py-4 border-b border-stone-200 flex items-center justify-between bg-stone-50/60">
        <div>
          <h2 className="text-base font-semibold text-stone-900">Nhật ký thao tác hệ thống</h2>
          <p className="text-xs text-stone-500 mt-0.5">
            Ghi nhận tự động các thao tác thêm, sửa, lưu trữ, phân quyền và xuất báo cáo Excel
          </p>
        </div>
        <div className="w-9 h-9 rounded-lg bg-[#FEF3C7] text-[#991B1B] border border-[#F4B400]/40 flex items-center justify-center">
          <ShieldCheck className="w-5 h-5" />
        </div>
      </div>
      <Table>
        <TableHeader className="bg-stone-50">
          <TableRow>
            <TableHead className="px-4 text-xs">Thời gian (UTC)</TableHead>
            <TableHead className="px-4 text-xs">Người thực hiện</TableHead>
            <TableHead className="px-4 text-xs">Vai trò</TableHead>
            <TableHead className="px-4 text-xs">Hành động</TableHead>
            <TableHead className="px-4 text-xs">Bảng dữ liệu</TableHead>
            <TableHead className="px-4 text-xs">Nội dung</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {logs.map((l) => (
            <TableRow key={l.id}>
              <TableCell className="px-4 font-mono text-xs text-stone-500">
                {l.created_at.replace('T', ' ').slice(0, 19)}
              </TableCell>
              <TableCell className="px-4 text-xs font-medium text-stone-900">
                {l.actor_name}
              </TableCell>
              <TableCell className="px-4 text-xs text-stone-600">
                {ROLE_LABELS[l.actor_role] || l.actor_role}
              </TableCell>
              <TableCell className="px-4 font-mono text-xs text-[#991B1B] font-semibold">
                {l.action}
              </TableCell>
              <TableCell className="px-4 font-mono text-xs text-stone-600">
                {l.entity_table}
              </TableCell>
              <TableCell className="px-4 text-xs text-stone-700 whitespace-normal min-w-[240px]">
                {l.summary}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  );
};
