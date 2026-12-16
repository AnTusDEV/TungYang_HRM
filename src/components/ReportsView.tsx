import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkCheck,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Download,
  FileSpreadsheet,
  Filter,
  RotateCcw,
  ShieldAlert,
  SlidersHorizontal,
} from 'lucide-react';
import { apiFetch, downloadExcelPost } from '../lib/api.ts';
import {
  REPORT_DEFINITIONS,
  REPORT_GROUPS,
  getColumnsForReport,
  getDefaultColumnKeys,
  getReportDefinition,
  type ReportFilterKey,
} from '../lib/reportCatalog.ts';
import type {
  AuthUser,
  Department,
  Position,
  ReportFilterPayload,
  ReportGroupKey,
  ReportPreviewResponse,
  WorkUnit,
} from '../types/hrm.ts';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

interface ReportsViewProps {
  currentUser: AuthUser;
  departments: Department[];
  workUnits: WorkUnit[];
  positions: Position[];
  onNotify: (type: 'success' | 'error', msg: string) => void;
}

const AGE_PRESETS = [
  { key: '__all__', label: 'Tất cả độ tuổi', min: null, max: null },
  { key: 'under_25', label: 'Dưới 25 tuổi', min: 0, max: 24 },
  { key: '25_34', label: '25 – 34 tuổi', min: 25, max: 34 },
  { key: '35_44', label: '35 – 44 tuổi', min: 35, max: 44 },
  { key: '45_plus', label: 'Từ 45 tuổi trở lên', min: 45, max: 100 },
  { key: 'custom', label: 'Tùy chọn khoảng tuổi...', min: null, max: null },
];

const TAX_DEPENDENT_LABELS: Record<string, string> = {
  '': 'Tất cả trạng thái',
  active: 'Đang đăng ký giảm trừ',
  pending: 'Chờ đăng ký',
  ended: 'Đã kết thúc giảm trừ',
  none: 'Không đăng ký giảm trừ',
};

const HAS_DEP_LABELS: Record<string, string> = {
  '': 'Tất cả',
  yes: 'Có người phụ thuộc',
  no: 'Không có người phụ thuộc',
};

function formatCellDisplay(val: unknown, format?: string): string {
  if (val === null || val === undefined || val === '') return '—';
  if (format === 'date') {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(val));
    if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  }
  if (format === 'number' && typeof val === 'number') {
    return val.toLocaleString('vi-VN');
  }
  return String(val);
}

function presetStorageKey(userId: number, groupKey: ReportGroupKey): string {
  return `tungyang_report_cols_u${userId}_${groupKey}`;
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  currentUser,
  workUnits,
  positions,
  onNotify,
}) => {
  const isDeptManager = currentUser.role === 'department_manager';
  const lockedDeptId =
    isDeptManager && currentUser.department_id ? String(currentUser.department_id) : '';

  const [activeGroup, setActiveGroup] = useState<ReportGroupKey>('hr');
  const [groupSlideDir, setGroupSlideDir] = useState<'next' | 'prev'>('next');
  const [reportType, setReportType] = useState<string>('hr_all');

  // Filter state
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const departmentId = lockedDeptId;
  const [workUnitId, setWorkUnitId] = useState('');
  const [positionId, setPositionId] = useState('');
  const [workStatus, setWorkStatus] = useState('');
  const [gender, setGender] = useState('');
  const [agePreset, setAgePreset] = useState('');
  const [minAge, setMinAge] = useState('');
  const [maxAge, setMaxAge] = useState('');
  const [hireFromDate, setHireFromDate] = useState('');
  const [hireToDate, setHireToDate] = useState('');
  const [contractType, setContractType] = useState('');
  const [docStatus, setDocStatus] = useState('');
  const [hasDependents, setHasDependents] = useState<'' | 'yes' | 'no'>('');
  const [taxDependentStatus, setTaxDependentStatus] = useState<
    '' | 'active' | 'pending' | 'ended' | 'none'
  >('');

  // Server metadata & permissions
  const [contractTypes, setContractTypes] = useState<string[]>([]);
  const [serverPresets, setServerPresets] = useState<Record<string, string[]>>({});
  const [allowSensitive, setAllowSensitive] = useState(
    currentUser.role === 'admin' ||
      currentUser.role === 'hcns' ||
      Boolean(currentUser.can_view_sensitive),
  );
  const [canExport, setCanExport] = useState(
    currentUser.role === 'admin' ||
      currentUser.role === 'hcns' ||
      currentUser.role === 'department_manager',
  );

  // Column selection state
  const [showColumnPicker, setShowColumnPicker] = useState(true);
  const [selectedColumns, setSelectedColumns] = useState<string[]>(() =>
    getDefaultColumnKeys(
      'hr_all',
      currentUser.role === 'admin' ||
        currentUser.role === 'hcns' ||
        Boolean(currentUser.can_view_sensitive),
    ),
  );
  const [savingPreset, setSavingPreset] = useState(false);

  // Preview & pagination state
  const [page, setPage] = useState(1);
  const pageSize = 25;
  const [preview, setPreview] = useState<ReportPreviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  const filtersPanelRef = useRef<HTMLDivElement>(null);

  const reportDef = useMemo(() => getReportDefinition(reportType), [reportType]);
  const reportsInGroup = useMemo(
    () => REPORT_DEFINITIONS.filter((r) => r.group === activeGroup),
    [activeGroup],
  );
  const availableColumns = useMemo(
    () => getColumnsForReport(reportType, allowSensitive),
    [reportType, allowSensitive],
  );
  const columnGroups = useMemo(() => {
    const map = new Map<string, typeof availableColumns>();
    for (const col of availableColumns) {
      const list = map.get(col.group) || [];
      list.push(col);
      map.set(col.group, list);
    }
    return Array.from(map.entries());
  }, [availableColumns]);

  const filteredWorkUnits = useMemo(() => {
    const active = workUnits.filter((w) => w.is_active);
    if (!departmentId) return active;
    return active.filter((w) => w.department_id === Number(departmentId));
  }, [workUnits, departmentId]);

  const hasFilter = (key: ReportFilterKey) => reportDef.relevantFilters.includes(key);

  useEffect(() => {
    let mounted = true;
    apiFetch<{
      contractTypes: string[];
      presets: Record<string, string[]>;
      allowSensitive: boolean;
      canExport: boolean;
    }>('/api/reports/meta')
      .then((res) => {
        if (!mounted) return;
        setContractTypes(res.contractTypes);
        setServerPresets(res.presets || {});
        setAllowSensitive(res.allowSensitive);
        setCanExport(res.canExport);
      })
      .catch(() => {
        // handled cleanly with baseline defaults
      });
    return () => {
      mounted = false;
    };
  }, [currentUser.id]);

  function applyPresetOrDefaultForReport(nextType: string, sensitiveFlag: boolean) {
    const def = getReportDefinition(nextType);
    const allowedSet = new Set(getColumnsForReport(nextType, sensitiveFlag).map((c) => c.key));

    let saved: string[] | null = serverPresets[def.group] || null;
    if (!saved) {
      try {
        const raw = window.localStorage.getItem(presetStorageKey(currentUser.id, def.group));
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) saved = parsed.map(String);
        }
      } catch {
        // ignore
      }
    }
    if (saved) {
      const validSaved = saved.filter((k) => allowedSet.has(k));
      if (validSaved.length > 0) {
        setSelectedColumns(validSaved);
        return;
      }
    }
    setSelectedColumns(getDefaultColumnKeys(nextType, sensitiveFlag));
  }

  function handleSelectGroup(groupKey: ReportGroupKey) {
    const prevIdx = REPORT_GROUPS.findIndex((g) => g.key === activeGroup);
    const nextIdx = REPORT_GROUPS.findIndex((g) => g.key === groupKey);
    setGroupSlideDir(nextIdx >= prevIdx ? 'next' : 'prev');
    setActiveGroup(groupKey);
    const first = REPORT_DEFINITIONS.find((r) => r.group === groupKey);
    if (first) {
      setReportType(first.key);
      setPage(1);
      applyPresetOrDefaultForReport(first.key, allowSensitive);
    }
  }

  function handleSelectReportType(nextType: string) {
    setReportType(nextType);
    setPage(1);
    applyPresetOrDefaultForReport(nextType, allowSensitive);
  }

  function handleAgePresetChange(presetKey: string) {
    const normalized = presetKey === '__all__' ? '' : presetKey;
    setAgePreset(normalized);
    const found = AGE_PRESETS.find((p) => p.key === presetKey);
    if (!found || presetKey === 'custom') return;
    setMinAge(found.min !== null ? String(found.min) : '');
    setMaxAge(found.max !== null ? String(found.max) : '');
    setPage(1);
  }

  function resetFilters() {
    setFromDate('');
    setToDate('');
    setWorkUnitId('');
    setPositionId('');
    setWorkStatus('');
    setGender('');
    setAgePreset('');
    setMinAge('');
    setMaxAge('');
    setHireFromDate('');
    setHireToDate('');
    setContractType('');
    setDocStatus('');
    setHasDependents('');
    setTaxDependentStatus('');
    setPage(1);
  }

  function buildFilterPayload(): ReportFilterPayload {
    return {
      reportType,
      fromDate: fromDate || undefined,
      toDate: toDate || undefined,
      departmentId: departmentId ? Number(departmentId) : null,
      workUnitId: workUnitId ? Number(workUnitId) : null,
      positionId: positionId ? Number(positionId) : null,
      workStatus: workStatus || undefined,
      gender: gender || undefined,
      minAge: minAge !== '' ? Number(minAge) : null,
      maxAge: maxAge !== '' ? Number(maxAge) : null,
      hireFromDate: hireFromDate || undefined,
      hireToDate: hireToDate || undefined,
      contractType: contractType || undefined,
      docStatus: docStatus || undefined,
      hasDependents,
      taxDependentStatus,
    };
  }

  async function fetchPreview(targetPage = page) {
    if (selectedColumns.length === 0) {
      setPreview((prev) => (prev ? { ...prev, columns: [], previewRows: [] } : null));
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<ReportPreviewResponse>('/api/reports/preview', {
        method: 'POST',
        body: JSON.stringify({
          filters: buildFilterPayload(),
          selectedColumns,
          page: targetPage,
          pageSize,
        }),
      });
      setPreview(res);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Không thể xem trước báo cáo.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void fetchPreview(page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    reportType,
    fromDate,
    toDate,
    departmentId,
    workUnitId,
    positionId,
    workStatus,
    gender,
    minAge,
    maxAge,
    hireFromDate,
    hireToDate,
    contractType,
    docStatus,
    hasDependents,
    taxDependentStatus,
    selectedColumns,
    page,
  ]);

  function toggleColumn(key: string) {
    setSelectedColumns((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  }

  function toggleColumnGroup(keys: string[]) {
    const allSelected = keys.every((k) => selectedColumns.includes(k));
    if (allSelected) {
      setSelectedColumns((prev) => prev.filter((k) => !keys.includes(k)));
    } else {
      setSelectedColumns((prev) => {
        const next = new Set(prev);
        keys.forEach((k) => next.add(k));
        return Array.from(next);
      });
    }
  }

  function selectAllColumns() {
    setSelectedColumns(availableColumns.map((c) => c.key));
  }

  function clearAllColumns() {
    setSelectedColumns([]);
  }

  function restoreDefaultColumns() {
    setSelectedColumns(getDefaultColumnKeys(reportType, allowSensitive));
  }

  async function saveColumnPreset() {
    if (selectedColumns.length === 0) {
      onNotify('error', 'Vui lòng chọn ít nhất 1 cột trước khi lưu cấu hình.');
      return;
    }
    setSavingPreset(true);
    try {
      try {
        window.localStorage.setItem(
          presetStorageKey(currentUser.id, activeGroup),
          JSON.stringify(selectedColumns),
        );
      } catch {
        // ignore storage errors
      }
      setServerPresets((prev) => ({ ...prev, [activeGroup]: selectedColumns }));
      await apiFetch('/api/reports/presets', {
        method: 'PUT',
        body: JSON.stringify({
          reportGroup: activeGroup,
          columns: selectedColumns,
        }),
      });
      onNotify('success', 'Đã lưu cấu hình cột thường dùng cho tài khoản của bạn.');
    } catch {
      onNotify('success', 'Đã lưu cấu hình cột trên trình duyệt cho tài khoản của bạn.');
    } finally {
      setSavingPreset(false);
    }
  }

  async function handleExportExcel() {
    if (selectedColumns.length === 0) {
      onNotify('error', 'Vui lòng chọn ít nhất 1 cột dữ liệu để xuất Excel.');
      return;
    }
    setExporting(true);
    try {
      const todayTag = new Date().toISOString().slice(0, 10);
      await downloadExcelPost(
        '/api/reports/export',
        {
          filters: buildFilterPayload(),
          selectedColumns,
        },
        `TungYang_BaoCao_${reportDef.fileSlug}_${todayTag}.xlsx`,
      );
      onNotify('success', `Đã xuất file Excel "${reportDef.label}" thành công.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Xuất báo cáo Excel thất bại.');
    } finally {
      setExporting(false);
    }
  }

  const totalPages = preview ? Math.max(1, Math.ceil(preview.totalCount / preview.pageSize)) : 1;

  const workUnitLabel = workUnitId
    ? filteredWorkUnits.find((u) => String(u.id) === workUnitId)?.name || 'Tất cả bộ phận'
    : 'Tất cả bộ phận';
  const positionLabel = positionId
    ? positions.find((p) => String(p.id) === positionId)?.name || 'Tất cả chức vụ'
    : 'Tất cả chức vụ';
  const agePresetLabel =
    AGE_PRESETS.find((p) => p.key === (agePreset || '__all__'))?.label || 'Tất cả độ tuổi';

  return (
    <div className="space-y-4">
      {/* 1. Nhóm báo cáo & Loại báo cáo */}
      <Card>
        <CardContent className="p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-stone-900">
                Trung tâm Báo cáo &amp; Xuất Excel TungYang HRM
              </h2>
              <p className="text-xs text-stone-500 mt-0.5">
                Truy vấn dữ liệu trực tiếp theo thời gian thực, hỗ trợ lọc đa điều kiện, chọn cột tùy biến và phân quyền bảo mật.
              </p>
            </div>

            {canExport ? (
              <Button
                type="button"
                disabled={exporting || selectedColumns.length === 0}
                onClick={handleExportExcel}
                className="h-9 px-4 whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                {exporting ? 'Đang tạo file Excel...' : 'Xuất báo cáo Excel (.xlsx)'}
              </Button>
            ) : (
              <div className="inline-flex items-center gap-1.5 px-3 py-2 text-xs text-amber-900 bg-[#FEF3C7] border border-[#F4B400]/50 rounded-lg">
                <ShieldAlert className="w-4 h-4 shrink-0 text-[#B45309]" />
                Tài khoản Chỉ xem không có quyền xuất file Excel
              </div>
            )}
          </div>

          {/* 6 Report Group Tabs */}
          <div className="flex flex-wrap gap-1.5 border-b border-stone-200 pb-3">
            {REPORT_GROUPS.map((grp) => {
              const active = activeGroup === grp.key;
              return (
                <Button
                  key={grp.key}
                  type="button"
                  size="sm"
                  variant={active ? 'default' : 'secondary'}
                  onClick={() => handleSelectGroup(grp.key)}
                  className={
                    active
                      ? 'bg-[#991B1B] text-white hover:bg-[#7F1D1D]'
                      : 'bg-stone-100 text-stone-700 hover:bg-[#FEF3C7] hover:text-[#78350F]'
                  }
                >
                  {grp.label}
                </Button>
              );
            })}
          </div>

          {/* Sub-report selector within group */}
          <div className="overflow-x-hidden">
            <div
              key={activeGroup}
              className={`grid grid-cols-1 lg:grid-cols-12 gap-4 items-start ${
                groupSlideDir === 'next' ? 'animate-slide-next' : 'animate-slide-prev'
              }`}
            >
            <div className="lg:col-span-5">
              <Label className="block text-xs font-medium text-stone-600 mb-1.5">
                Chọn mẫu báo cáo trong nhóm ({reportsInGroup.length} mẫu)
              </Label>
              <Select value={reportType} onValueChange={(v) => v && handleSelectReportType(v)}>
                <SelectTrigger className="w-full h-10 bg-white font-medium text-stone-900">
                  <SelectValue>{reportDef.label}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {reportsInGroup.map((rt) => (
                    <SelectItem key={rt.key} value={rt.key}>
                      {rt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div
              key={reportType}
              className="lg:col-span-7 bg-[#FEF3C7]/40 border border-[#F4B400]/40 rounded-lg px-4 py-3 text-xs text-stone-700 animate-step-in"
            >
              <div className="font-semibold text-[#991B1B]">{reportDef.label}</div>
              <p className="mt-0.5">{reportDef.description}</p>
            </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 2. Bộ lọc kết hợp động theo loại báo cáo */}
      <Card ref={filtersPanelRef}>
        <CardContent className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-stone-900">
              <Filter className="w-4 h-4 text-[#991B1B]" />
              <span>Bộ lọc báo cáo kết hợp</span>
            </div>
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={resetFilters}>
                <RotateCcw className="w-3.5 h-3.5" />
                Đặt lại bộ lọc
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void fetchPreview(1)}
                className="bg-[#FEF3C7] text-[#78350F] border border-[#F4B400]/40 hover:bg-[#FDE68A]"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Làm mới xem trước
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
            {hasFilter('dateRange') && (
              <>
                <div>
                  <Label className="block text-xs font-medium text-stone-600 mb-1">
                    Từ ngày{' '}
                    {reportDef.dateRangeLabel
                      ? `(${reportDef.dateRangeLabel.split('(')[0].trim()})`
                      : ''}
                  </Label>
                  <Input
                    type="date"
                    value={fromDate}
                    onChange={(e) => {
                      setFromDate(e.target.value);
                      setPage(1);
                    }}
                    className="h-9 font-mono"
                  />
                </div>
                <div>
                  <Label className="block text-xs font-medium text-stone-600 mb-1">
                    Đến ngày
                  </Label>
                  <Input
                    type="date"
                    value={toDate}
                    onChange={(e) => {
                      setToDate(e.target.value);
                      setPage(1);
                    }}
                    className="h-9 font-mono"
                  />
                </div>
              </>
            )}

            {(hasFilter('workUnit') || hasFilter('department')) && (
              <div>
                <Label className="block text-xs font-medium text-stone-600 mb-1">Bộ phận</Label>
                <Select
                  value={workUnitId || '__all__'}
                  onValueChange={(v) => {
                    setWorkUnitId(v === '__all__' || !v ? '' : v);
                    setPage(1);
                  }}
                >
                  <SelectTrigger className="w-full h-9 bg-white">
                    <SelectValue>{workUnitLabel}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__all__">Tất cả bộ phận</SelectItem>
                    {filteredWorkUnits.map((u) => (
                      <SelectItem key={u.id} value={String(u.id)}>
                        {u.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {hasFilter('position') && (
              <div>
                <Label className="block text-xs font-medium text-stone-600 mb-1">Chức vụ</Label>
                <Select
                  value={positionId || '__all__'}
                  onValueChange={(v) => {
                    setPositionId(v === '__all__' || !v ? '' : v);
                    setPage(1);
                  }}
                >
                  <SelectTrigger className="w-full h-9 bg-white">
                    <SelectValue>{positionLabel}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__all__">Tất cả chức vụ</SelectItem>
                    {positions
                      .filter((p) => p.is_active)
                      .map((p) => (
                        <SelectItem key={p.id} value={String(p.id)}>
                          {p.name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {hasFilter('workStatus') && (
              <div>
                <Label className="block text-xs font-medium text-stone-600 mb-1">
                  Trạng thái làm việc
                </Label>
                <Select
                  value={workStatus || '__all__'}
                  onValueChange={(v) => {
                    setWorkStatus(v === '__all__' || !v ? '' : v);
                    setPage(1);
                  }}
                >
                  <SelectTrigger className="w-full h-9 bg-white">
                    <SelectValue>{workStatus || 'Tất cả trạng thái'}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__all__">Tất cả trạng thái</SelectItem>
                    <SelectItem value="Đang làm việc">Đang làm việc</SelectItem>
                    <SelectItem value="Thử việc">Thử việc</SelectItem>
                    <SelectItem value="Tạm nghỉ">Tạm nghỉ</SelectItem>
                    <SelectItem value="Nghỉ việc">Nghỉ việc</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}

            {hasFilter('gender') && (
              <div>
                <Label className="block text-xs font-medium text-stone-600 mb-1">Giới tính</Label>
                <Select
                  value={gender || '__all__'}
                  onValueChange={(v) => {
                    setGender(v === '__all__' || !v ? '' : v);
                    setPage(1);
                  }}
                >
                  <SelectTrigger className="w-full h-9 bg-white">
                    <SelectValue>{gender || 'Tất cả'}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__all__">Tất cả</SelectItem>
                    <SelectItem value="Nam">Nam</SelectItem>
                    <SelectItem value="Nữ">Nữ</SelectItem>
                    <SelectItem value="Khác">Khác</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}

            {hasFilter('age') && (
              <>
                <div>
                  <Label className="block text-xs font-medium text-stone-600 mb-1">Độ tuổi</Label>
                  <Select
                    value={agePreset || '__all__'}
                    onValueChange={(v) => v && handleAgePresetChange(v)}
                  >
                    <SelectTrigger className="w-full h-9 bg-white">
                      <SelectValue>{agePresetLabel}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {AGE_PRESETS.map((ap) => (
                        <SelectItem key={ap.key} value={ap.key}>
                          {ap.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {agePreset === 'custom' && (
                  <div className="flex gap-2">
                    <div className="flex-1">
                      <Label className="block text-xs font-medium text-stone-600 mb-1">
                        Từ tuổi
                      </Label>
                      <Input
                        type="number"
                        min={15}
                        max={90}
                        value={minAge}
                        onChange={(e) => {
                          setMinAge(e.target.value);
                          setPage(1);
                        }}
                        placeholder="18"
                        className="h-9 font-mono"
                      />
                    </div>
                    <div className="flex-1">
                      <Label className="block text-xs font-medium text-stone-600 mb-1">
                        Đến tuổi
                      </Label>
                      <Input
                        type="number"
                        min={15}
                        max={90}
                        value={maxAge}
                        onChange={(e) => {
                          setMaxAge(e.target.value);
                          setPage(1);
                        }}
                        placeholder="60"
                        className="h-9 font-mono"
                      />
                    </div>
                  </div>
                )}
              </>
            )}

            {hasFilter('hireDate') && (
              <>
                <div>
                  <Label className="block text-xs font-medium text-stone-600 mb-1">
                    Ngày vào làm (Từ)
                  </Label>
                  <Input
                    type="date"
                    value={hireFromDate}
                    onChange={(e) => {
                      setHireFromDate(e.target.value);
                      setPage(1);
                    }}
                    className="h-9 font-mono"
                  />
                </div>
                <div>
                  <Label className="block text-xs font-medium text-stone-600 mb-1">
                    Ngày vào làm (Đến)
                  </Label>
                  <Input
                    type="date"
                    value={hireToDate}
                    onChange={(e) => {
                      setHireToDate(e.target.value);
                      setPage(1);
                    }}
                    className="h-9 font-mono"
                  />
                </div>
              </>
            )}

            {hasFilter('contractType') && (
              <div>
                <Label className="block text-xs font-medium text-stone-600 mb-1">
                  Loại hợp đồng
                </Label>
                <Select
                  value={contractType || '__all__'}
                  onValueChange={(v) => {
                    setContractType(v === '__all__' || !v ? '' : v);
                    setPage(1);
                  }}
                >
                  <SelectTrigger className="w-full h-9 bg-white">
                    <SelectValue>{contractType || 'Tất cả loại hợp đồng'}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__all__">Tất cả loại hợp đồng</SelectItem>
                    {contractTypes.map((ct) => (
                      <SelectItem key={ct} value={ct}>
                        {ct}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {hasFilter('docStatus') && (
              <div>
                <Label className="block text-xs font-medium text-stone-600 mb-1">
                  Trạng thái hồ sơ giấy
                </Label>
                <Select
                  value={docStatus || '__all__'}
                  onValueChange={(v) => {
                    setDocStatus(v === '__all__' || !v ? '' : v);
                    setPage(1);
                  }}
                >
                  <SelectTrigger className="w-full h-9 bg-white">
                    <SelectValue>{docStatus || 'Tất cả tình trạng'}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__all__">Tất cả tình trạng</SelectItem>
                    <SelectItem value="Chưa nhận">Chưa nhận</SelectItem>
                    <SelectItem value="Đã nhận">Đã nhận</SelectItem>
                    <SelectItem value="Cần bổ sung">Cần bổ sung</SelectItem>
                    <SelectItem value="Không áp dụng">Không áp dụng</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}

            {hasFilter('hasDependents') && (
              <div>
                <Label className="block text-xs font-medium text-stone-600 mb-1">
                  Người phụ thuộc
                </Label>
                <Select
                  value={hasDependents || '__all__'}
                  onValueChange={(v) => {
                    setHasDependents((v === '__all__' || !v ? '' : v) as '' | 'yes' | 'no');
                    setPage(1);
                  }}
                >
                  <SelectTrigger className="w-full h-9 bg-white">
                    <SelectValue>{HAS_DEP_LABELS[hasDependents]}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__all__">Tất cả</SelectItem>
                    <SelectItem value="yes">Có người phụ thuộc</SelectItem>
                    <SelectItem value="no">Không có người phụ thuộc</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}

            {hasFilter('taxDependentStatus') && (
              <div>
                <Label className="block text-xs font-medium text-stone-600 mb-1">
                  Trạng thái đăng ký giảm trừ
                </Label>
                <Select
                  value={taxDependentStatus || '__all__'}
                  onValueChange={(v) => {
                    setTaxDependentStatus(
                      (v === '__all__' || !v ? '' : v) as
                        | ''
                        | 'active'
                        | 'pending'
                        | 'ended'
                        | 'none',
                    );
                    setPage(1);
                  }}
                >
                  <SelectTrigger className="w-full h-9 bg-white">
                    <SelectValue>{TAX_DEPENDENT_LABELS[taxDependentStatus]}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__all__">Tất cả trạng thái</SelectItem>
                    <SelectItem value="active">Đang đăng ký giảm trừ</SelectItem>
                    <SelectItem value="pending">Chờ đăng ký</SelectItem>
                    <SelectItem value="ended">Đã kết thúc giảm trừ</SelectItem>
                    <SelectItem value="none">Không đăng ký giảm trừ</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* 3. Chọn cột dữ liệu xuất */}
      <Card>
        <CardContent className="p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowColumnPicker((v) => !v)}
              className="inline-flex items-center gap-2 text-sm font-semibold text-stone-900 hover:text-[#991B1B]"
            >
              <Columns3 className="w-4 h-4 text-[#991B1B]" />
              <span>
                Chọn cột dữ liệu xuất ({selectedColumns.length}/{availableColumns.length} cột)
              </span>
            </button>

            <div className="flex flex-wrap items-center gap-1.5">
              <Button type="button" variant="outline" size="xs" onClick={selectAllColumns}>
                Chọn tất cả
              </Button>
              <Button type="button" variant="outline" size="xs" onClick={clearAllColumns}>
                Bỏ chọn tất cả
              </Button>
              <Button type="button" variant="outline" size="xs" onClick={restoreDefaultColumns}>
                Khôi phục mặc định
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="xs"
                disabled={savingPreset}
                onClick={saveColumnPreset}
                className="bg-[#FEF3C7] text-[#78350F] border border-[#F4B400]/50 hover:bg-[#FDE68A]"
              >
                <BookmarkCheck className="w-3.5 h-3.5" />
                {savingPreset ? 'Đang lưu...' : 'Lưu cấu hình cột'}
              </Button>
            </div>
          </div>

          {!allowSensitive && (
            <div className="text-xs text-amber-900 bg-[#FEF3C7] border border-[#F4B400]/50 rounded-lg px-3 py-2 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 text-[#B45309]" />
              <span>
                Tài khoản chưa được cấp quyền xem dữ liệu nhạy cảm: các trường CCCD đầy đủ, địa chỉ chi tiết, thông tin người phụ thuộc (ngày sinh, CCCD, MST) và số BHXH đầy đủ đã được ẩn khỏi danh sách xuất.
              </span>
            </div>
          )}

          {showColumnPicker && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 pt-1">
              {columnGroups.map(([groupName, cols]) => {
                const keys = cols.map((c) => c.key);
                const allChecked = keys.every((k) => selectedColumns.includes(k));
                return (
                  <div
                    key={groupName}
                    className="border border-stone-200 rounded-lg p-3 bg-stone-50/60 space-y-2"
                  >
                    <label className="flex items-center justify-between gap-2 pb-1.5 border-b border-stone-200 cursor-pointer">
                      <span className="text-xs font-semibold text-stone-800">{groupName}</span>
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#991B1B]">
                        <Checkbox
                          checked={allChecked}
                          onCheckedChange={() => toggleColumnGroup(keys)}
                        />
                        Chọn nhóm
                      </span>
                    </label>
                    <div className="grid grid-cols-1 gap-1.5">
                      {cols.map((col) => (
                        <label
                          key={col.key}
                          className="flex items-center gap-2 text-xs text-stone-700 cursor-pointer select-none"
                        >
                          <Checkbox
                            checked={selectedColumns.includes(col.key)}
                            onCheckedChange={() => toggleColumn(col.key)}
                          />
                          <span>{col.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 4. Bảng tổng hợp (nếu có) + Xem trước phân trang */}
      {preview?.summaryRows && preview.summaryRows.length > 0 && preview.summaryColumns && (
        <Card className="overflow-hidden py-0 gap-0">
          <div className="px-5 py-3 border-b border-stone-200 flex items-center justify-between text-xs bg-stone-50/70">
            <span className="font-semibold text-stone-900">
              Sheet Tổng hợp: {preview.summaryTitle || 'Tổng hợp số liệu'}
            </span>
            <span className="text-stone-500">
              Tự động đính kèm vào Sheet &quot;TongHop&quot; khi xuất Excel
            </span>
          </div>
          <Table>
            <TableHeader className="bg-stone-50">
              <TableRow>
                {preview.summaryColumns.map((col) => (
                  <TableHead key={col.key} className="px-4 text-xs whitespace-nowrap">
                    {col.label}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {preview.summaryRows.map((row, idx) => (
                <TableRow key={idx}>
                  {preview.summaryColumns!.map((col) => (
                    <TableCell key={col.key} className="px-4 text-xs text-stone-800">
                      {formatCellDisplay(row[col.key], col.format)}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      <Card className="overflow-hidden py-0 gap-0">
        <div className="px-5 py-3 border-b border-stone-200 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-600 bg-stone-50/60">
          <div className="flex items-center gap-2 font-medium text-stone-800">
            <FileSpreadsheet className="w-4 h-4 text-[#991B1B]" />
            <span>Xem trước dữ liệu: {reportDef.label}</span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-mono tabular-nums font-semibold text-[#991B1B]">
              Tổng số bản ghi: {preview?.totalCount ?? 0}
            </span>
            <span>·</span>
            <span>{selectedColumns.length} cột đang chọn</span>
          </div>
        </div>

        {preview && preview.appliedFilters.length > 0 && (
          <div className="px-5 py-2 bg-[#FEF3C7]/40 border-b border-stone-200 text-[11px] text-stone-700">
            <span className="font-semibold text-[#78350F]">Bộ lọc đang áp dụng: </span>
            {preview.appliedFilters.join(' · ')}
          </div>
        )}

        {selectedColumns.length === 0 ? (
          <div className="py-12 text-center text-xs text-amber-800 space-y-2">
            <p>
              Bạn đã bỏ chọn toàn bộ cột dữ liệu. Vui lòng chọn ít nhất 1 cột để xem trước và xuất Excel.
            </p>
            <Button type="button" variant="secondary" size="sm" onClick={restoreDefaultColumns}>
              Khôi phục cột mặc định
            </Button>
          </div>
        ) : (
          <Table>
            <TableHeader className="bg-stone-50">
              <TableRow>
                {(preview?.columns || []).map((col) => (
                  <TableHead key={col.key} className="px-4 text-xs whitespace-nowrap">
                    {col.label}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell
                    colSpan={Math.max(1, preview?.columns.length || 1)}
                    className="py-10 text-center text-xs text-stone-500"
                  >
                    Đang truy vấn dữ liệu từ cơ sở dữ liệu...
                  </TableCell>
                </TableRow>
              ) : !preview || preview.previewRows.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={Math.max(1, preview?.columns.length || 1)}
                    className="py-12 text-center text-xs text-stone-500"
                  >
                    <div className="space-y-2">
                      <div>Không có dữ liệu phù hợp với điều kiện lọc đã chọn.</div>
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={() =>
                          filtersPanelRef.current?.scrollIntoView({ behavior: 'smooth' })
                        }
                      >
                        Quay lại thay đổi bộ lọc
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                preview.previewRows.map((row, idx) => (
                  <TableRow key={idx}>
                    {preview.columns.map((col) => (
                      <TableCell
                        key={col.key}
                        className="px-4 whitespace-nowrap text-xs text-stone-800"
                      >
                        {formatCellDisplay(row[col.key], col.format)}
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        )}

        {preview && preview.totalCount > 0 && (
          <div className="px-5 py-3 border-t border-stone-200 flex flex-wrap items-center justify-between gap-3 text-xs text-stone-600">
            <span>
              Hiển thị {(preview.page - 1) * preview.pageSize + 1}–
              {Math.min(preview.totalCount, preview.page * preview.pageSize)} / {preview.totalCount}{' '}
              bản ghi mẫu (toàn bộ dữ liệu sẽ được kết xuất khi tải file Excel)
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Trước
              </Button>
              <span className="px-2 font-mono">
                Trang {page}/{totalPages}
              </span>
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={page >= totalPages || loading}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Sau
                <ChevronRight className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
};
