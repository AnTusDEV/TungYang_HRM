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

interface ReportsViewProps {
  currentUser: AuthUser;
  departments: Department[];
  workUnits: WorkUnit[];
  positions: Position[];
  onNotify: (type: 'success' | 'error', msg: string) => void;
}

const AGE_PRESETS = [
  { key: '', label: 'Tất cả độ tuổi', min: null, max: null },
  { key: 'under_25', label: 'Dưới 25 tuổi', min: 0, max: 24 },
  { key: '25_34', label: '25 – 34 tuổi', min: 25, max: 34 },
  { key: '35_44', label: '35 – 44 tuổi', min: 35, max: 44 },
  { key: '45_plus', label: 'Từ 45 tuổi trở lên', min: 45, max: 100 },
  { key: 'custom', label: 'Tùy chọn khoảng tuổi...', min: null, max: null },
];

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
  departments,
  workUnits,
  positions,
  onNotify,
}) => {
  const isDeptManager = currentUser.role === 'department_manager';
  const lockedDeptId =
    isDeptManager && currentUser.department_id ? String(currentUser.department_id) : '';

  const [activeGroup, setActiveGroup] = useState<ReportGroupKey>('hr');
  const [reportType, setReportType] = useState<string>('hr_all');

  // Filter state
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [departmentId, setDepartmentId] = useState(lockedDeptId);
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

  // Load DB metadata (contract types, saved per-account presets, RBAC flags)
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

  // Resolve initial/saved columns when reportType or presets change
  function applyPresetOrDefaultForReport(nextType: string, sensitiveFlag: boolean) {
    const def = getReportDefinition(nextType);
    const allowedSet = new Set(getColumnsForReport(nextType, sensitiveFlag).map((c) => c.key));

    // Check server preset -> localStorage preset -> default columns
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
    setAgePreset(presetKey);
    const found = AGE_PRESETS.find((p) => p.key === presetKey);
    if (!found || presetKey === 'custom') return;
    setMinAge(found.min !== null ? String(found.min) : '');
    setMaxAge(found.max !== null ? String(found.max) : '');
    setPage(1);
  }

  function resetFilters() {
    setFromDate('');
    setToDate('');
    setDepartmentId(lockedDeptId);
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
      setPreview((prev) =>
        prev
          ? { ...prev, columns: [], previewRows: [] }
          : null,
      );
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

  return (
    <div className="space-y-4">
      {/* 1. Nhóm báo cáo & Loại báo cáo */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Trung tâm Báo cáo & Xuất Excel TungYang HRM
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Truy vấn dữ liệu trực tiếp theo thời gian thực, hỗ trợ lọc đa điều kiện, chọn cột tùy biến và phân quyền bảo mật.
            </p>
          </div>

          {canExport ? (
            <button
              type="button"
              disabled={exporting || selectedColumns.length === 0}
              onClick={handleExportExcel}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              {exporting ? 'Đang tạo file Excel...' : 'Xuất báo cáo Excel (.xlsx)'}
            </button>
          ) : (
            <div className="inline-flex items-center gap-1.5 px-3 py-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              Tài khoản Chỉ xem không có quyền xuất file Excel
            </div>
          )}
        </div>

        {/* 6 Report Group Tabs */}
        <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-3">
          {REPORT_GROUPS.map((grp) => {
            const active = activeGroup === grp.key;
            return (
              <button
                key={grp.key}
                type="button"
                onClick={() => handleSelectGroup(grp.key)}
                className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-700 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {grp.label}
              </button>
            );
          })}
        </div>

        {/* Sub-report selector within group */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-5">
            <label className="block text-xs font-medium text-slate-600 mb-1.5">
              Chọn mẫu báo cáo trong nhóm ({reportsInGroup.length} mẫu)
            </label>
            <select
              value={reportType}
              onChange={(e) => handleSelectReportType(e.target.value)}
              className="w-full px-3 py-2.5 text-sm font-medium border border-slate-300 rounded-lg bg-white text-slate-900"
            >
              {reportsInGroup.map((rt) => (
                <option key={rt.key} value={rt.key}>
                  {rt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-7 bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 text-xs text-slate-600">
            <div className="font-semibold text-slate-800">{reportDef.label}</div>
            <p className="mt-0.5">{reportDef.description}</p>
          </div>
        </div>
      </div>

      {/* 2. Bộ lọc kết hợp động theo loại báo cáo */}
      <div
        ref={filtersPanelRef}
        className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Filter className="w-4 h-4 text-blue-700" />
            <span>Bộ lọc báo cáo kết hợp</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Đặt lại bộ lọc
            </button>
            <button
              type="button"
              onClick={() => void fetchPreview(1)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Làm mới xem trước
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
          {hasFilter('dateRange') && (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Từ ngày {reportDef.dateRangeLabel ? `(${reportDef.dateRangeLabel.split('(')[0].trim()})` : ''}
                </label>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => {
                    setFromDate(e.target.value);
                    setPage(1);
                  }}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Đến ngày</label>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => {
                    setToDate(e.target.value);
                    setPage(1);
                  }}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
            </>
          )}

          {hasFilter('department') && (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Phòng ban</label>
              <select
                value={departmentId}
                disabled={isDeptManager}
                onChange={(e) => {
                  setDepartmentId(e.target.value);
                  setWorkUnitId('');
                  setPage(1);
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
              >
                <option value="">Tất cả phòng ban</option>
                {departments
                  .filter((d) => d.is_active)
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
              </select>
            </div>
          )}

          {hasFilter('workUnit') && (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Bộ phận</label>
              <select
                value={workUnitId}
                onChange={(e) => {
                  setWorkUnitId(e.target.value);
                  setPage(1);
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Tất cả bộ phận</option>
                {filteredWorkUnits.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {hasFilter('position') && (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Chức vụ</label>
              <select
                value={positionId}
                onChange={(e) => {
                  setPositionId(e.target.value);
                  setPage(1);
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Tất cả chức vụ</option>
                {positions
                  .filter((p) => p.is_active)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </select>
            </div>
          )}

          {hasFilter('workStatus') && (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Trạng thái làm việc
              </label>
              <select
                value={workStatus}
                onChange={(e) => {
                  setWorkStatus(e.target.value);
                  setPage(1);
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Tất cả trạng thái</option>
                <option value="Đang làm việc">Đang làm việc</option>
                <option value="Thử việc">Thử việc</option>
                <option value="Tạm nghỉ">Tạm nghỉ</option>
                <option value="Nghỉ việc">Nghỉ việc</option>
              </select>
            </div>
          )}

          {hasFilter('gender') && (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Giới tính</label>
              <select
                value={gender}
                onChange={(e) => {
                  setGender(e.target.value);
                  setPage(1);
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Tất cả</option>
                <option value="Nam">Nam</option>
                <option value="Nữ">Nữ</option>
                <option value="Khác">Khác</option>
              </select>
            </div>
          )}

          {hasFilter('age') && (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Độ tuổi</label>
                <select
                  value={agePreset}
                  onChange={(e) => handleAgePresetChange(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {AGE_PRESETS.map((ap) => (
                    <option key={ap.key} value={ap.key}>
                      {ap.label}
                    </option>
                  ))}
                </select>
              </div>
              {agePreset === 'custom' && (
                <div className="flex gap-2">
                  <div className="flex-1">
                    <label className="block text-xs font-medium text-slate-600 mb-1">Từ tuổi</label>
                    <input
                      type="number"
                      min={15}
                      max={90}
                      value={minAge}
                      onChange={(e) => {
                        setMinAge(e.target.value);
                        setPage(1);
                      }}
                      placeholder="18"
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="flex-1">
                    <label className="block text-xs font-medium text-slate-600 mb-1">Đến tuổi</label>
                    <input
                      type="number"
                      min={15}
                      max={90}
                      value={maxAge}
                      onChange={(e) => {
                        setMaxAge(e.target.value);
                        setPage(1);
                      }}
                      placeholder="60"
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
              )}
            </>
          )}

          {hasFilter('hireDate') && (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Ngày vào làm (Từ)
                </label>
                <input
                  type="date"
                  value={hireFromDate}
                  onChange={(e) => {
                    setHireFromDate(e.target.value);
                    setPage(1);
                  }}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Ngày vào làm (Đến)
                </label>
                <input
                  type="date"
                  value={hireToDate}
                  onChange={(e) => {
                    setHireToDate(e.target.value);
                    setPage(1);
                  }}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
            </>
          )}

          {hasFilter('contractType') && (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Loại hợp đồng</label>
              <select
                value={contractType}
                onChange={(e) => {
                  setContractType(e.target.value);
                  setPage(1);
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Tất cả loại hợp đồng</option>
                {contractTypes.map((ct) => (
                  <option key={ct} value={ct}>
                    {ct}
                  </option>
                ))}
              </select>
            </div>
          )}

          {hasFilter('docStatus') && (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Trạng thái hồ sơ giấy
              </label>
              <select
                value={docStatus}
                onChange={(e) => {
                  setDocStatus(e.target.value);
                  setPage(1);
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Tất cả tình trạng</option>
                <option value="Chưa nhận">Chưa nhận</option>
                <option value="Đã nhận">Đã nhận</option>
                <option value="Cần bổ sung">Cần bổ sung</option>
                <option value="Không áp dụng">Không áp dụng</option>
              </select>
            </div>
          )}

          {hasFilter('hasDependents') && (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Người phụ thuộc (NPT)
              </label>
              <select
                value={hasDependents}
                onChange={(e) => {
                  setHasDependents(e.target.value as '' | 'yes' | 'no');
                  setPage(1);
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Tất cả</option>
                <option value="yes">Có người phụ thuộc</option>
                <option value="no">Không có người phụ thuộc</option>
              </select>
            </div>
          )}

          {hasFilter('taxDependentStatus') && (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Trạng thái đăng ký giảm trừ
              </label>
              <select
                value={taxDependentStatus}
                onChange={(e) => {
                  setTaxDependentStatus(
                    e.target.value as '' | 'active' | 'pending' | 'ended' | 'none',
                  );
                  setPage(1);
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Tất cả trạng thái</option>
                <option value="active">Đang đăng ký giảm trừ</option>
                <option value="pending">Chờ đăng ký</option>
                <option value="ended">Đã kết thúc giảm trừ</option>
                <option value="none">Không đăng ký giảm trừ</option>
              </select>
            </div>
          )}
        </div>
      </div>

      {/* 3. Chọn cột dữ liệu xuất */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowColumnPicker((v) => !v)}
            className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900"
          >
            <Columns3 className="w-4 h-4 text-blue-700" />
            <span>
              Chọn cột dữ liệu xuất ({selectedColumns.length}/{availableColumns.length} cột)
            </span>
          </button>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={selectAllColumns}
              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Chọn tất cả
            </button>
            <button
              type="button"
              onClick={clearAllColumns}
              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Bỏ chọn tất cả
            </button>
            <button
              type="button"
              onClick={restoreDefaultColumns}
              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Khôi phục mặc định
            </button>
            <button
              type="button"
              disabled={savingPreset}
              onClick={saveColumnPreset}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 disabled:opacity-50"
            >
              <BookmarkCheck className="w-3.5 h-3.5" />
              {savingPreset ? 'Đang lưu...' : 'Lưu cấu hình cột'}
            </button>
          </div>
        </div>

        {!allowSensitive && (
          <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>
              Tài khoản chưa được cấp quyền xem dữ liệu nhạy cảm: các trường CCCD đầy đủ, địa chỉ chi tiết, SĐT/ngày sinh NPT và số BHXH đầy đủ đã được ẩn khỏi danh sách xuất.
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
                  className="border border-slate-200 rounded-lg p-3 bg-slate-50/60 space-y-2"
                >
                  <label className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-200 cursor-pointer">
                    <span className="text-xs font-semibold text-slate-800">{groupName}</span>
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-blue-700">
                      <input
                        type="checkbox"
                        checked={allChecked}
                        onChange={() => toggleColumnGroup(keys)}
                        className="rounded border-slate-300 text-blue-700"
                      />
                      Chọn nhóm
                    </span>
                  </label>
                  <div className="grid grid-cols-1 gap-1.5">
                    {cols.map((col) => (
                      <label
                        key={col.key}
                        className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none"
                      >
                        <input
                          type="checkbox"
                          checked={selectedColumns.includes(col.key)}
                          onChange={() => toggleColumn(col.key)}
                          className="rounded border-slate-300 text-blue-700"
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
      </div>

      {/* 4. Bảng tổng hợp (nếu có) + Xem trước phân trang */}
      {preview?.summaryRows && preview.summaryRows.length > 0 && preview.summaryColumns && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-900">
              Sheet Tổng hợp: {preview.summaryTitle || 'Tổng hợp số liệu'}
            </span>
            <span className="text-slate-500">Tự động đính kèm vào Sheet "TongHop" khi xuất Excel</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  {preview.summaryColumns.map((col) => (
                    <th key={col.key} className="py-2.5 px-4 whitespace-nowrap">
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {preview.summaryRows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/70">
                    {preview.summaryColumns!.map((col) => (
                      <td key={col.key} className="py-2 px-4 whitespace-nowrap text-slate-800">
                        {formatCellDisplay(row[col.key], col.format)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <div className="flex items-center gap-2 font-medium text-slate-800">
            <FileSpreadsheet className="w-4 h-4 text-blue-700" />
            <span>Xem trước dữ liệu: {reportDef.label}</span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-mono tabular-nums font-semibold text-slate-900">
              Tổng số bản ghi: {preview?.totalCount ?? 0}
            </span>
            <span>·</span>
            <span>{selectedColumns.length} cột đang chọn</span>
          </div>
        </div>

        {preview && preview.appliedFilters.length > 0 && (
          <div className="px-5 py-2 bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600">
            <span className="font-semibold text-slate-700">Bộ lọc đang áp dụng: </span>
            {preview.appliedFilters.join(' · ')}
          </div>
        )}

        {selectedColumns.length === 0 ? (
          <div className="py-12 text-center text-xs text-amber-700 space-y-2">
            <p>Bạn đã bỏ chọn toàn bộ cột dữ liệu. Vui lòng chọn ít nhất 1 cột để xem trước và xuất Excel.</p>
            <button
              type="button"
              onClick={restoreDefaultColumns}
              className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg"
            >
              Khôi phục cột mặc định
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <tr>
                  {(preview?.columns || []).map((col) => (
                    <th key={col.key} className="py-3 px-4 whitespace-nowrap">
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td
                      colSpan={Math.max(1, preview?.columns.length || 1)}
                      className="py-10 text-center text-xs text-slate-500"
                    >
                      Đang truy vấn dữ liệu từ cơ sở dữ liệu...
                    </td>
                  </tr>
                ) : !preview || preview.previewRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={Math.max(1, preview?.columns.length || 1)}
                      className="py-12 text-center text-xs text-slate-500 space-y-2"
                    >
                      <div>Không có dữ liệu phù hợp với điều kiện lọc đã chọn.</div>
                      <button
                        type="button"
                        onClick={() =>
                          filtersPanelRef.current?.scrollIntoView({ behavior: 'smooth' })
                        }
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
                      >
                        Quay lại thay đổi bộ lọc
                      </button>
                    </td>
                  </tr>
                ) : (
                  preview.previewRows.map((row, idx) => (
                    <tr key={idx} className="hover:bg-slate-50/70">
                      {preview.columns.map((col) => (
                        <td
                          key={col.key}
                          className="py-2.5 px-4 whitespace-nowrap text-xs text-slate-800"
                        >
                          {formatCellDisplay(row[col.key], col.format)}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {preview && preview.totalCount > 0 && (
          <div className="px-5 py-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
            <span>
              Hiển thị {(preview.page - 1) * preview.pageSize + 1}–
              {Math.min(preview.totalCount, preview.page * preview.pageSize)} / {preview.totalCount}{' '}
              bản ghi mẫu (toàn bộ dữ liệu sẽ được kết xuất khi tải file Excel)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-300 rounded-lg disabled:opacity-40 hover:bg-slate-50"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Trước
              </button>
              <span className="px-2 font-mono">
                Trang {page}/{totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages || loading}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-300 rounded-lg disabled:opacity-40 hover:bg-slate-50"
              >
                Sau
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
