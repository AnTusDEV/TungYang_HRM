import React, { useEffect, useState } from 'react';
import { Download, FileSpreadsheet } from 'lucide-react';
import { apiFetch, downloadExcelFile } from '../lib/api.ts';
import type { AuthUser, Department } from '../types/hrm.ts';

interface ReportsViewProps {
  currentUser: AuthUser;
  departments: Department[];
  onNotify: (type: 'success' | 'error', msg: string) => void;
}

const REPORT_TYPES = [
  { key: 'all', label: 'Danh sách toàn bộ nhân viên' },
  { key: 'by_department', label: 'Danh sách nhân viên theo phòng ban' },
  { key: 'active', label: 'Danh sách nhân viên đang làm việc' },
  { key: 'resigned', label: 'Danh sách nhân viên nghỉ việc' },
  { key: 'expiring_contracts', label: 'Danh sách hợp đồng sắp hết hạn' },
  { key: 'missing_documents', label: 'Danh sách hồ sơ giấy còn thiếu' },
  { key: 'by_hire_date', label: 'Danh sách nhân viên theo thời gian vào làm' },
  { key: 'movement', label: 'Báo cáo biến động nhân sự theo tháng' },
];

export const ReportsView: React.FC<ReportsViewProps> = ({
  currentUser,
  departments,
  onNotify,
}) => {
  const canExport =
    currentUser.role === 'admin' ||
    currentUser.role === 'hcns' ||
    currentUser.role === 'department_manager';

  const [reportType, setReportType] = useState('all');
  const [departmentId, setDepartmentId] = useState(
    currentUser.role === 'department_manager' && currentUser.department_id
      ? String(currentUser.department_id)
      : '',
  );
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [columns, setColumns] = useState<{ key: string; label: string }[]>([]);
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [loading, setLoading] = useState(true);

  async function loadReport() {
    setLoading(true);
    try {
      const params = new URLSearchParams({ reportType });
      if (departmentId) params.set('departmentId', departmentId);
      if (fromDate) params.set('fromDate', fromDate);
      if (toDate) params.set('toDate', toDate);
      const res = await apiFetch<{
        columns: { key: string; label: string }[];
        rows: Record<string, unknown>[];
      }>(`/api/reports?${params.toString()}`);
      setColumns(res.columns);
      setRows(res.rows);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Không thể tải báo cáo.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadReport();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reportType, departmentId, fromDate, toDate]);

  async function handleExport() {
    try {
      const params = new URLSearchParams({ reportType });
      if (departmentId) params.set('departmentId', departmentId);
      if (fromDate) params.set('fromDate', fromDate);
      if (toDate) params.set('toDate', toDate);
      await downloadExcelFile(
        `/api/reports/export?${params.toString()}`,
        `TungYang_BaoCao_${reportType}.xlsx`,
      );
      onNotify('success', 'Đã xuất báo cáo Excel thành công.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Xuất Excel thất bại.');
    }
  }

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Báo cáo nhân sự tổng hợp</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Dữ liệu kết xuất trực tiếp từ cơ sở dữ liệu theo phân quyền tài khoản
            </p>
          </div>
          {canExport && (
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              Xuất báo cáo Excel (.xlsx)
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Loại báo cáo</label>
            <select
              value={reportType}
              onChange={(e) => setReportType(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {REPORT_TYPES.map((rt) => (
                <option key={rt.key} value={rt.key}>
                  {rt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Phòng ban</label>
            <select
              value={departmentId}
              disabled={currentUser.role === 'department_manager'}
              onChange={(e) => setDepartmentId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
            >
              <option value="">Tất cả phòng ban</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Từ ngày</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Đến ngày</label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
            />
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-800">
            <FileSpreadsheet className="w-4 h-4 text-blue-700" />
            {REPORT_TYPES.find((r) => r.key === reportType)?.label}
          </span>
          <span className="font-mono tabular-nums">{rows.length} dòng dữ liệu</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
              <tr>
                {columns.map((col) => (
                  <th key={col.key} className="py-3 px-4 whitespace-nowrap">
                    {col.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={Math.max(1, columns.length)} className="py-8 text-center text-xs text-slate-500">
                    Đang tổng hợp dữ liệu báo cáo...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={Math.max(1, columns.length)} className="py-10 text-center text-xs text-slate-500">
                    Không có dữ liệu phù hợp với điều kiện lọc đã chọn.
                  </td>
                </tr>
              ) : (
                rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/70">
                    {columns.map((col) => (
                      <td key={col.key} className="py-2.5 px-4 whitespace-nowrap text-xs text-slate-800">
                        {row[col.key] !== null && row[col.key] !== undefined && row[col.key] !== ''
                          ? String(row[col.key])
                          : '—'}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
