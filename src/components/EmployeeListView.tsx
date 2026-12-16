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
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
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
  const departmentId =
    currentUser.role === 'department_manager' && currentUser.department_id
      ? String(currentUser.department_id)
      : '';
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
    () =>
      workUnits.filter(
        (w) => w.is_active && (!departmentId || w.department_id === Number(departmentId)),
      ),
    [workUnits, departmentId],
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
      const selectedBulkUnit =
        bulkUnits.find((u) => u.id === bulkUnitId) || bulkUnits[0];
      await apiFetch('/api/employees/bulk', {
        method: 'POST',
        body: JSON.stringify({
          employeeIds: selectedIds,
          action: bulkAction,
          work_status: bulkStatus,
          department_id: selectedBulkUnit?.department_id,
          work_unit_id: selectedBulkUnit?.id,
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
  const selectedUnitLabel =
    workUnitId
      ? availableUnits.find((u) => String(u.id) === workUnitId)?.name || 'Tất cả bộ phận'
      : 'Tất cả bộ phận';
  const effectiveBulkUnit = bulkUnits.find((u) => u.id === bulkUnitId) || bulkUnits[0];

  return (
    <div className="space-y-4">
      {/* Toolbar & Filters */}
      <Card className="p-4 gap-3">
        <CardContent className="p-0 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[260px]">
              <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Tìm theo mã NV, họ và tên, số điện thoại..."
                className="pl-9 h-9"
              />
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {canExport && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleExportExcel}
                  className="h-9 px-3.5"
                >
                  <Download className="w-4 h-4" />
                  Xuất Excel
                </Button>
              )}
              {canEdit && (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setShowImportModal(true)}
                    className="h-9 px-3.5"
                  >
                    <Upload className="w-4 h-4" />
                    Nhập Excel
                  </Button>
                  <Button
                    type="button"
                    variant="default"
                    onClick={() => setShowAddModal(true)}
                    className="h-9 px-4"
                  >
                    <Plus className="w-4 h-4" />
                    Thêm nhân viên
                  </Button>
                </>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <Select
              value={workUnitId || '__all__'}
              onValueChange={(val) => {
                setWorkUnitId(val === '__all__' || !val ? '' : val);
                setPage(1);
              }}
            >
              <SelectTrigger className="w-full h-9 bg-background">
                <SelectValue>{selectedUnitLabel}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">Tất cả bộ phận</SelectItem>
                {availableUnits.map((u) => (
                  <SelectItem key={u.id} value={String(u.id)}>
                    {u.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={status || '__all__'}
              onValueChange={(val) => {
                setStatus(val === '__all__' || !val ? '' : val);
                setPage(1);
              }}
            >
              <SelectTrigger className="w-full h-9 bg-background">
                <SelectValue>{status || 'Tất cả trạng thái'}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">Tất cả trạng thái</SelectItem>
                <SelectItem value="Đang làm việc">Đang làm việc</SelectItem>
                <SelectItem value="Thử việc">Thử việc</SelectItem>
                <SelectItem value="Tạm nghỉ">Tạm nghỉ</SelectItem>
                <SelectItem value="Nghỉ việc">Nghỉ việc</SelectItem>
              </SelectContent>
            </Select>

            <Input
              type="date"
              value={hireFrom}
              onChange={(e) => {
                setHireFrom(e.target.value);
                setPage(1);
              }}
              title="Vào làm từ ngày"
              className="h-9 font-mono"
            />

            <Input
              type="date"
              value={hireTo}
              onChange={(e) => {
                setHireTo(e.target.value);
                setPage(1);
              }}
              title="Vào làm đến ngày"
              className="h-9 font-mono"
            />
          </div>
        </CardContent>
      </Card>

      {/* Bulk Action Bar */}
      {canEdit && selectedIds.length > 0 && (
        <div className="bg-[#FEF3C7]/50 border border-[#F4B400]/60 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm font-medium text-foreground">
            Đã chọn <strong className="font-mono tabular-nums text-[#991B1B]">{selectedIds.length}</strong> nhân viên
          </span>
          <div className="flex flex-wrap items-center gap-2.5">
            <Select
              value={bulkAction}
              onValueChange={(val) => setBulkAction((val as 'status_change' | 'transfer') || 'status_change')}
            >
              <SelectTrigger className="h-8 bg-background min-w-[200px]">
                <SelectValue>
                  {bulkAction === 'status_change'
                    ? 'Đổi trạng thái làm việc'
                    : 'Điều chuyển bộ phận'}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="status_change">Đổi trạng thái làm việc</SelectItem>
                <SelectItem value="transfer">Điều chuyển bộ phận</SelectItem>
              </SelectContent>
            </Select>

            {bulkAction === 'status_change' ? (
              <Select
                value={bulkStatus}
                onValueChange={(val) => val && setBulkStatus(val)}
              >
                <SelectTrigger className="h-8 bg-background min-w-[150px]">
                  <SelectValue>{bulkStatus}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Đang làm việc">Đang làm việc</SelectItem>
                  <SelectItem value="Thử việc">Thử việc</SelectItem>
                  <SelectItem value="Tạm nghỉ">Tạm nghỉ</SelectItem>
                  <SelectItem value="Nghỉ việc">Nghỉ việc</SelectItem>
                </SelectContent>
              </Select>
            ) : (
              <Select
                value={String(effectiveBulkUnit?.id || '')}
                onValueChange={(val) => val && setBulkUnitId(Number(val))}
              >
                <SelectTrigger className="h-8 bg-background min-w-[170px]">
                  <SelectValue>{effectiveBulkUnit?.name || 'Chọn bộ phận'}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {bulkUnits.map((u) => (
                    <SelectItem key={u.id} value={String(u.id)}>
                      {u.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}

            <Button
              type="button"
              size="sm"
              onClick={() => setConfirmBulkOpen(true)}
            >
              Áp dụng hàng loạt
            </Button>
          </div>
        </div>
      )}

      {/* Employee Data Table */}
      <Card className="p-0 gap-0">
        {error ? (
          <div className="p-8 text-center text-sm text-rose-700">{error}</div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/60 hover:bg-muted/60 text-xs">
                {canEdit && (
                  <TableHead className="pl-4 pr-2 w-10">
                    <Checkbox
                      checked={items.length > 0 && selectedIds.length === items.length}
                      onCheckedChange={toggleSelectAll}
                      aria-label="Chọn tất cả"
                    />
                  </TableHead>
                )}
                <TableHead className="px-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('employee_code')}
                    className="inline-flex items-center gap-1 hover:text-foreground whitespace-nowrap font-semibold text-muted-foreground"
                  >
                    Mã NV <ArrowUpDown className="w-3 h-3" />
                  </button>
                </TableHead>
                <TableHead className="px-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('full_name')}
                    className="inline-flex items-center gap-1 hover:text-foreground whitespace-nowrap font-semibold text-muted-foreground"
                  >
                    Họ và tên <ArrowUpDown className="w-3 h-3" />
                  </button>
                </TableHead>
                <TableHead className="px-3 text-muted-foreground font-semibold">Giới tính</TableHead>
                <TableHead className="px-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('date_of_birth')}
                    className="inline-flex items-center gap-1 hover:text-foreground whitespace-nowrap font-semibold text-muted-foreground"
                  >
                    Ngày sinh <ArrowUpDown className="w-3 h-3" />
                  </button>
                </TableHead>
                <TableHead className="px-3 text-muted-foreground font-semibold">Điện thoại</TableHead>
                <TableHead className="px-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('work_unit_name')}
                    className="inline-flex items-center gap-1 hover:text-foreground whitespace-nowrap font-semibold text-muted-foreground"
                  >
                    Bộ phận <ArrowUpDown className="w-3 h-3" />
                  </button>
                </TableHead>
                <TableHead className="px-3 text-muted-foreground font-semibold">Chức vụ</TableHead>
                <TableHead className="px-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('hire_date')}
                    className="inline-flex items-center gap-1 hover:text-foreground whitespace-nowrap font-semibold text-muted-foreground"
                  >
                    Ngày vào làm <ArrowUpDown className="w-3 h-3" />
                  </button>
                </TableHead>
                <TableHead className="px-3 text-muted-foreground font-semibold">Loại hợp đồng</TableHead>
                <TableHead className="px-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('work_status')}
                    className="inline-flex items-center gap-1 hover:text-foreground whitespace-nowrap font-semibold text-muted-foreground"
                  >
                    Trạng thái <ArrowUpDown className="w-3 h-3" />
                  </button>
                </TableHead>
                <TableHead className="pr-4 pl-2 text-right text-muted-foreground font-semibold">
                  Chi tiết
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <TableRow key={idx}>
                    <TableCell colSpan={canEdit ? 12 : 11} className="py-3 px-4">
                      <Skeleton className="h-6 w-full" />
                    </TableCell>
                  </TableRow>
                ))
              ) : items.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={canEdit ? 12 : 11} className="py-12 text-center">
                    <Users className="w-8 h-8 text-muted-foreground/40 mx-auto mb-2" />
                    <p className="text-sm font-medium text-foreground">
                      Không tìm thấy nhân viên phù hợp
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Thử điều chỉnh từ khóa tìm kiếm hoặc bộ lọc bộ phận / trạng thái
                    </p>
                  </TableCell>
                </TableRow>
              ) : (
                items.map((emp) => (
                  <TableRow
                    key={emp.id}
                    className="cursor-pointer"
                    onClick={() => onOpenEmployee(emp.id)}
                  >
                    {canEdit && (
                      <TableCell
                        className="py-2.5 pl-4 pr-2"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Checkbox
                          checked={selectedIds.includes(emp.id)}
                          onCheckedChange={() => toggleSelectOne(emp.id)}
                          aria-label={`Chọn ${emp.full_name}`}
                        />
                      </TableCell>
                    )}
                    <TableCell className="py-2.5 px-3 font-mono text-xs font-semibold text-[#991B1B]">
                      {emp.employee_code}
                    </TableCell>
                    <TableCell className="py-2.5 px-3">
                      <div className="flex items-center gap-2.5">
                        <NeutralAvatar name={emp.full_name} size="sm" />
                        <div className="min-w-0">
                          <div className="font-medium text-foreground truncate">
                            {emp.full_name}
                          </div>
                          <div className="text-xs font-mono text-muted-foreground">
                            CCCD: {emp.id_card_masked}
                          </div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="py-2.5 px-3 text-muted-foreground">{emp.gender}</TableCell>
                    <TableCell className="py-2.5 px-3 font-mono text-xs text-muted-foreground">
                      {emp.date_of_birth}
                    </TableCell>
                    <TableCell className="py-2.5 px-3 font-mono text-xs text-foreground">
                      {emp.phone}
                    </TableCell>
                    <TableCell className="py-2.5 px-3 text-foreground font-medium">
                      {emp.work_unit_name}
                    </TableCell>
                    <TableCell className="py-2.5 px-3 text-foreground/80">
                      {emp.position_name}
                    </TableCell>
                    <TableCell className="py-2.5 px-3">
                      <div className="font-mono text-xs text-foreground">{emp.hire_date}</div>
                      {emp.tenure_label && (
                        <div className="text-[11px] text-muted-foreground">TN: {emp.tenure_label}</div>
                      )}
                    </TableCell>
                    <TableCell className="py-2.5 px-3 text-xs text-foreground/80">
                      <div>{emp.contract_type || 'Chưa có HĐ'}</div>
                      {emp.expiring_contract_days !== null &&
                        emp.expiring_contract_days !== undefined && (
                          <div className="text-[#991B1B] font-mono">
                            Hết hạn sau {emp.expiring_contract_days} ngày
                          </div>
                        )}
                    </TableCell>
                    <TableCell className="py-2.5 px-3">
                      <StatusLabel status={emp.work_status} />
                    </TableCell>
                    <TableCell
                      className="py-2.5 pr-4 pl-2 text-right"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenEmployee(emp.id);
                      }}
                    >
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        className="text-[#991B1B] hover:text-[#7F1D1D] hover:bg-[#FEF2F2]"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Xem
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        )}

        {/* Pagination */}
        <div className="px-4 py-3 border-t border-border flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
          <div className="flex items-center gap-2">
            <span>
              Hiển thị <strong className="font-mono tabular-nums text-foreground">{items.length}</strong> /{' '}
              <strong className="font-mono tabular-nums text-foreground">{total}</strong> nhân viên
            </span>
            <span aria-hidden="true">·</span>
            <Select
              value={String(pageSize)}
              onValueChange={(val) => {
                if (val) {
                  setPageSize(Number(val));
                  setPage(1);
                }
              }}
            >
              <SelectTrigger size="sm" className="bg-background">
                <SelectValue>{pageSize} / trang</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="15">15 / trang</SelectItem>
                <SelectItem value="30">30 / trang</SelectItem>
                <SelectItem value="50">50 / trang</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              aria-label="Trang trước"
            >
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <span className="font-mono tabular-nums px-2 text-foreground">
              Trang {page} / {totalPages}
            </span>
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              aria-label="Trang sau"
            >
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </Card>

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
