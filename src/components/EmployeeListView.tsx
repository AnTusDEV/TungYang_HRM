import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  Plus,
  Search,
  Upload,
  Users,
} from 'lucide-react';
import { apiFetch, downloadExcelFile } from '../lib/api.ts';
import type { AuthUser, Department, EmployeeListItem, Position, WorkUnit } from '../types/hrm.ts';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { EmployeeFormModal } from './EmployeeFormModal.tsx';
import { EmployeeImportModal } from './EmployeeImportModal.tsx';
import { NeutralAvatar, StatusLabel } from './StatusLabel.tsx';

interface EmployeeListViewProps {
  currentUser: AuthUser;
  departments: Department[];
  workUnits: WorkUnit[];
  positions: Position[];
  initialStatusFilter?: string;
  onOpenEmployee: (id: number) => void;
  onRefreshCatalogs?: () => void;
  onNotify: (type: 'success' | 'error', msg: string) => void;
}

export const EmployeeListView: React.FC<EmployeeListViewProps> = ({
  currentUser,
  departments,
  workUnits,
  positions,
  initialStatusFilter = '',
  onOpenEmployee,
  onRefreshCatalogs,
  onNotify,
}) => {
  const canEdit = currentUser.role === 'admin' || currentUser.role === 'hcns';
  const canExport =
    currentUser.role === 'admin' ||
    currentUser.role === 'hcns' ||
    currentUser.role === 'department_manager';

  const [items, setItems] = useState<EmployeeListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [departmentId, setDepartmentId] = useState<string>(
    currentUser.role === 'department_manager' && currentUser.department_id
      ? String(currentUser.department_id)
      : '',
  );
  const [workUnitId, setWorkUnitId] = useState<string>('');
  const [status, setStatus] = useState<string>(initialStatusFilter);
  const [hireFrom, setHireFrom] = useState('');
  const [hireTo, setHireTo] = useState('');
  const [sortBy, setSortBy] = useState('employee_code');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);

  // Bulk action states
  const [bulkAction, setBulkAction] = useState<'status_change' | 'transfer'>('status_change');
  const [bulkStatus, setBulkStatus] = useState('Đang làm việc');
  const [bulkDeptId, setBulkDeptId] = useState<number>(departments[0]?.id || 1);
  const [bulkUnitId, setBulkUnitId] = useState<number>(workUnits[0]?.id || 1);
  const [confirmBulkOpen, setConfirmBulkOpen] = useState(false);
  const [bulkLoading, setBulkLoading] = useState(false);

  useEffect(() => {
    setStatus(initialStatusFilter);
    setPage(1);
  }, [initialStatusFilter]);

  const availableUnits = useMemo(() => {
    if (!departmentId) return workUnits;
    return workUnits.filter((w) => w.department_id === Number(departmentId));
  }, [workUnits, departmentId]);

  const bulkUnits = useMemo(
    () => workUnits.filter((w) => w.department_id === bulkDeptId && w.is_active),
    [workUnits, bulkDeptId],
  );

  async function loadEmployees() {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (departmentId) params.set('departmentId', departmentId);
      if (workUnitId) params.set('workUnitId', workUnitId);
      if (status) params.set('status', status);
      if (hireFrom) params.set('hireFrom', hireFrom);
      if (hireTo) params.set('hireTo', hireTo);
      params.set('sortBy', sortBy);
      params.set('sortDir', sortDir);
      params.set('page', String(page));
      params.set('pageSize', String(pageSize));

      const res = await apiFetch<{ items: EmployeeListItem[]; total: number }>(
        `/api/employees?${params.toString()}`,
      );
      setItems(res.items);
      setTotal(res.total);
      setSelectedIds([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách nhân viên.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadEmployees();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, departmentId, workUnitId, status, hireFrom, hireTo, sortBy, sortDir, page, pageSize]);

  function toggleSort(column: string) {
    if (sortBy === column) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(column);
      setSortDir('asc');
    }
  }

  function toggleSelectAll() {
    if (selectedIds.length === items.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(items.map((i) => i.id));
    }
  }

  function toggleSelectOne(id: number) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function handleExportExcel() {
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (departmentId) params.set('departmentId', departmentId);
      if (workUnitId) params.set('workUnitId', workUnitId);
      if (status) params.set('status', status);
      if (hireFrom) params.set('hireFrom', hireFrom);
      if (hireTo) params.set('hireTo', hireTo);
      await downloadExcelFile(`/api/employees/export?${params.toString()}`, 'TungYang_NhanVien.xlsx');
      onNotify('success', 'Đã xuất danh sách nhân viên ra file Excel.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Xuất Excel thất bại.');
    }
  }

  async function executeBulkAction() {
    setBulkLoading(true);
    try {
      const effectiveUnitId = bulkUnits.some((u) => u.id === bulkUnitId)
        ? bulkUnitId
        : bulkUnits[0]?.id;
      await apiFetch('/api/employees/bulk', {
        method: 'POST',
        body: JSON.stringify({
          employeeIds: selectedIds,
          action: bulkAction,
          work_status: bulkStatus,
          department_id: bulkDeptId,
          work_unit_id: effectiveUnitId,
        }),
      });
      onNotify('success', `Đã cập nhật hàng loạt cho ${selectedIds.length} nhân viên.`);
      setConfirmBulkOpen(false);
      await loadEmployees();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Thao tác hàng loạt thất bại.');
    } finally {
      setBulkLoading(false);
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="space-y-4">
      {/* Toolbar & Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[260px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Tìm theo mã NV, họ và tên, số điện thoại..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {canExport && (
              <button
                type="button"
                onClick={handleExportExcel}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                Xuất Excel
              </button>
            )}
            {canEdit && (
              <>
                <button
                  type="button"
                  onClick={() => setShowImportModal(true)}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                >
                  <Upload className="w-4 h-4" />
                  Nhập Excel
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddModal(true)}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  Thêm nhân viên
                </button>
              </>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <select
            value={departmentId}
            disabled={currentUser.role === 'department_manager'}
            onChange={(e) => {
              setDepartmentId(e.target.value);
              setWorkUnitId('');
              setPage(1);
            }}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
          >
            <option value="">Tất cả phòng ban</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>

          <select
            value={workUnitId}
            onChange={(e) => {
              setWorkUnitId(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="">Tất cả bộ phận</option>
            {availableUnits.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>

          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="">Tất cả trạng thái</option>
            <option value="Đang làm việc">Đang làm việc</option>
            <option value="Thử việc">Thử việc</option>
            <option value="Tạm nghỉ">Tạm nghỉ</option>
            <option value="Nghỉ việc">Nghỉ việc</option>
          </select>

          <input
            type="date"
            value={hireFrom}
            onChange={(e) => {
              setHireFrom(e.target.value);
              setPage(1);
            }}
            title="Vào làm từ ngày"
            className="px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
          />

          <input
            type="date"
            value={hireTo}
            onChange={(e) => {
              setHireTo(e.target.value);
              setPage(1);
            }}
            title="Vào làm đến ngày"
            className="px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
          />
        </div>
      </div>

      {/* Bulk Action Bar */}
      {canEdit && selectedIds.length > 0 && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm font-medium text-blue-900">
            Đã chọn <strong className="font-mono tabular-nums">{selectedIds.length}</strong> nhân viên
          </span>
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={bulkAction}
              onChange={(e) => setBulkAction(e.target.value as 'status_change' | 'transfer')}
              className="px-3 py-1.5 text-sm border border-blue-200 rounded-lg bg-white"
            >
              <option value="status_change">Đổi trạng thái làm việc</option>
              <option value="transfer">Điều chuyển phòng ban / bộ phận</option>
            </select>

            {bulkAction === 'status_change' ? (
              <select
                value={bulkStatus}
                onChange={(e) => setBulkStatus(e.target.value)}
                className="px-3 py-1.5 text-sm border border-blue-200 rounded-lg bg-white"
              >
                <option value="Đang làm việc">Đang làm việc</option>
                <option value="Thử việc">Thử việc</option>
                <option value="Tạm nghỉ">Tạm nghỉ</option>
                <option value="Nghỉ việc">Nghỉ việc</option>
              </select>
            ) : (
              <>
                <select
                  value={bulkDeptId}
                  onChange={(e) => setBulkDeptId(Number(e.target.value))}
                  className="px-3 py-1.5 text-sm border border-blue-200 rounded-lg bg-white"
                >
                  {departments
                    .filter((d) => d.is_active)
                    .map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                </select>
                <select
                  value={bulkUnits.some((u) => u.id === bulkUnitId) ? bulkUnitId : bulkUnits[0]?.id || ''}
                  onChange={(e) => setBulkUnitId(Number(e.target.value))}
                  className="px-3 py-1.5 text-sm border border-blue-200 rounded-lg bg-white"
                >
                  {bulkUnits.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </>
            )}

            <button
              type="button"
              onClick={() => setConfirmBulkOpen(true)}
              className="px-3.5 py-1.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
            >
              Áp dụng hàng loạt
            </button>
          </div>
        </div>
      )}

      {/* Employee Data Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {error ? (
          <div className="p-8 text-center text-sm text-rose-700">{error}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                  {canEdit && (
                    <th className="py-3 pl-4 pr-2 w-10">
                      <input
                        type="checkbox"
                        checked={items.length > 0 && selectedIds.length === items.length}
                        onChange={toggleSelectAll}
                        aria-label="Chọn tất cả"
                        className="rounded border-slate-300"
                      />
                    </th>
                  )}
                  <th className="py-3 px-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('employee_code')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 whitespace-nowrap"
                    >
                      Mã NV <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('full_name')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 whitespace-nowrap"
                    >
                      Họ và tên <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-3 whitespace-nowrap">Giới tính</th>
                  <th className="py-3 px-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('date_of_birth')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 whitespace-nowrap"
                    >
                      Ngày sinh <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-3 whitespace-nowrap">Điện thoại</th>
                  <th className="py-3 px-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('department_name')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 whitespace-nowrap"
                    >
                      Phòng ban / Bộ phận <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-3 whitespace-nowrap">Chức vụ</th>
                  <th className="py-3 px-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('hire_date')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 whitespace-nowrap"
                    >
                      Ngày vào làm <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-3 whitespace-nowrap">Loại hợp đồng</th>
                  <th className="py-3 px-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('work_status')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 whitespace-nowrap"
                    >
                      Trạng thái <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 pr-4 pl-2 text-right whitespace-nowrap">Chi tiết</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {loading ? (
                  Array.from({ length: 6 }).map((_, idx) => (
                    <tr key={idx}>
                      <td colSpan={12} className="py-3 px-4">
                        <div className="h-6 bg-slate-100 rounded animate-pulse" />
                      </td>
                    </tr>
                  ))
                ) : items.length === 0 ? (
                  <tr>
                    <td colSpan={12} className="py-12 text-center">
                      <Users className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                      <p className="text-sm font-medium text-slate-700">
                        Không tìm thấy nhân viên phù hợp
                      </p>
                      <p className="text-xs text-slate-500 mt-1">
                        Thử điều chỉnh từ khóa tìm kiếm hoặc bộ lọc phòng ban / trạng thái
                      </p>
                    </td>
                  </tr>
                ) : (
                  items.map((emp) => (
                    <tr
                      key={emp.id}
                      className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                      onClick={() => onOpenEmployee(emp.id)}
                    >
                      {canEdit && (
                        <td
                          className="py-2.5 pl-4 pr-2"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(emp.id)}
                            onChange={() => toggleSelectOne(emp.id)}
                            aria-label={`Chọn ${emp.full_name}`}
                            className="rounded border-slate-300"
                          />
                        </td>
                      )}
                      <td className="py-2.5 px-3 font-mono text-xs font-semibold text-slate-700 whitespace-nowrap">
                        {emp.employee_code}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-2.5">
                          <NeutralAvatar name={emp.full_name} size="sm" />
                          <div className="min-w-0">
                            <div className="font-medium text-slate-900 truncate">
                              {emp.full_name}
                            </div>
                            <div className="text-xs font-mono text-slate-400">
                              CCCD: {emp.id_card_masked}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">{emp.gender}</td>
                      <td className="py-2.5 px-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                        {emp.date_of_birth}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-xs text-slate-700 whitespace-nowrap">
                        {emp.phone}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="text-slate-900 font-medium whitespace-nowrap">
                          {emp.department_name}
                        </div>
                        <div className="text-xs text-slate-500 whitespace-nowrap">
                          {emp.work_unit_name}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                        {emp.position_name}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-mono text-xs text-slate-700">{emp.hire_date}</div>
                        {emp.tenure_label && (
                          <div className="text-[11px] text-slate-500">TN: {emp.tenure_label}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-xs text-slate-700 whitespace-nowrap">
                        <div>{emp.contract_type || 'Chưa có HĐ'}</div>
                        {emp.expiring_contract_days !== null &&
                          emp.expiring_contract_days !== undefined && (
                            <div className="text-rose-700 font-mono">
                              Hết hạn sau {emp.expiring_contract_days} ngày
                            </div>
                          )}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <StatusLabel status={emp.work_status} />
                      </td>
                      <td
                        className="py-2.5 pr-4 pl-2 text-right"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenEmployee(emp.id);
                        }}
                      >
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded-md whitespace-nowrap"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Xem
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        <div className="px-4 py-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <span>
              Hiển thị <strong className="font-mono tabular-nums text-slate-900">{items.length}</strong> /{' '}
              <strong className="font-mono tabular-nums text-slate-900">{total}</strong> nhân viên
            </span>
            <span aria-hidden="true">·</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="px-2 py-1 border border-slate-300 rounded bg-white text-xs"
            >
              <option value={15}>15 / trang</option>
              <option value={30}>30 / trang</option>
              <option value={50}>50 / trang</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="p-1.5 border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40"
              aria-label="Trang trước"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="font-mono tabular-nums px-2">
              Trang {page} / {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="p-1.5 border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40"
              aria-label="Trang sau"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      <EmployeeFormModal
        open={showAddModal}
        departments={departments}
        workUnits={workUnits}
        positions={positions}
        onClose={() => setShowAddModal(false)}
        onCreated={(newId) => {
          setShowAddModal(false);
          onOpenEmployee(newId);
        }}
        onNotify={onNotify}
      />

      <EmployeeImportModal
        open={showImportModal}
        onClose={() => setShowImportModal(false)}
        onImported={() => {
          setShowImportModal(false);
          onRefreshCatalogs?.();
          void loadEmployees();
        }}
        onNotify={onNotify}
      />

      <ConfirmDialog
        open={confirmBulkOpen}
        title="Xác nhận thao tác hàng loạt"
        message={`Bạn chuẩn bị áp dụng thay đổi cho ${selectedIds.length} hồ sơ nhân viên đã chọn. Thao tác này sẽ được ghi vào lịch sử công tác và nhật ký hệ thống.`}
        confirmLabel="Xác nhận áp dụng"
        loading={bulkLoading}
        onConfirm={executeBulkAction}
        onCancel={() => setConfirmBulkOpen(false)}
      />
    </div>
  );
};
