import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
  X,
} from 'lucide-react';
import { downloadExcelFile, uploadExcelImportFile } from '../lib/api.ts';
import type { EmployeeImportResult } from '../types/hrm.ts';

interface EmployeeImportModalProps {
  open: boolean;
  onClose: () => void;
  onImported: () => void;
  onNotify: (type: 'success' | 'error', msg: string) => void;
}

export const EmployeeImportModal: React.FC<EmployeeImportModalProps> = ({
  open,
  onClose,
  onImported,
  onNotify,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [validating, setValidating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [downloadingTemplate, setDownloadingTemplate] = useState(false);
  const [preview, setPreview] = useState<EmployeeImportResult | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);

  if (!open) return null;

  function resetState() {
    setSelectedFile(null);
    setPreview(null);
    setParseError(null);
    setValidating(false);
    setImporting(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  function handleClose() {
    if (importing || validating) return;
    resetState();
    onClose();
  }

  async function handleDownloadTemplate() {
    setDownloadingTemplate(true);
    try {
      await downloadExcelFile(
        '/api/employees/import-template',
        'TungYang_Mau_Nhap_NhanVien.xlsx',
      );
      onNotify('success', 'Đã tải file mẫu nhập nhân viên (.xlsx).');
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Không thể tải file mẫu Excel.',
      );
    } finally {
      setDownloadingTemplate(false);
    }
  }

  async function handlePickFile(file: File | null) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.xlsx')) {
      setParseError('Chỉ hỗ trợ file định dạng Excel (.xlsx).');
      setSelectedFile(null);
      setPreview(null);
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setParseError('Dung lượng file vượt quá giới hạn 5 MB.');
      setSelectedFile(null);
      setPreview(null);
      return;
    }

    setSelectedFile(file);
    setParseError(null);
    setPreview(null);
    setValidating(true);

    try {
      const res = await uploadExcelImportFile<EmployeeImportResult>(file, true);
      setPreview(res);
    } catch (err) {
      setParseError(
        err instanceof Error ? err.message : 'Không thể kiểm tra file Excel.',
      );
    } finally {
      setValidating(false);
    }
  }

  async function handleConfirmImport() {
    if (!selectedFile || !preview || preview.validCount === 0) return;
    setImporting(true);
    setParseError(null);
    try {
      const res = await uploadExcelImportFile<EmployeeImportResult>(selectedFile, false);
      if (res.importedCount > 0) {
        onNotify(
          'success',
          `Đã nhập thành công ${res.importedCount} nhân viên từ file Excel${
            res.errorCount > 0 ? ` (bỏ qua ${res.errorCount} dòng lỗi)` : ''
          }.`,
        );
        resetState();
        onImported();
      } else {
        setPreview(res);
        setParseError('Không có dòng hợp lệ nào được nhập vào cơ sở dữ liệu.');
      }
    } catch (err) {
      setParseError(
        err instanceof Error ? err.message : 'Nhập dữ liệu Excel thất bại.',
      );
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-xl max-w-4xl w-full p-6 shadow-xl my-8">
        <div className="flex items-center justify-between pb-4 border-b border-slate-200">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Nhập danh sách nhân viên từ Excel
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Đọc trực tiếp dữ liệu từ file .xlsx vào cơ sở dữ liệu (không lưu tệp trên máy chủ)
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"
            aria-label="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-5 space-y-5">
          {/* Step 1: Template & Instructions */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="text-sm font-medium text-slate-900">
                Bước 1: Chuẩn bị file Excel theo mẫu TungYang HRM
              </div>
              <p className="text-xs text-slate-600">
                Hỗ trợ file theo mẫu chuẩn (MÃ NV, Họ tên, Phòng, Vị trí công việc, CMTND, Quê quán, Trình độ, Thời gian vào, Hợp đồng...). Hệ thống tự tính <strong className="text-slate-800">Thâm niên</strong> từ ngày vào tới hiện tại.
              </p>
            </div>
            <button
              type="button"
              disabled={downloadingTemplate}
              onClick={handleDownloadTemplate}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-blue-700 bg-white border border-blue-200 hover:bg-blue-50 rounded-lg whitespace-nowrap disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              {downloadingTemplate ? 'Đang tạo file mẫu...' : 'Tải file mẫu (.xlsx)'}
            </button>
          </div>

          {/* Step 2: File Selection */}
          <div>
            <div className="text-sm font-medium text-slate-900 mb-2">
              Bước 2: Chọn file Excel (.xlsx) để kiểm tra dữ liệu
            </div>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                const file = e.dataTransfer.files?.[0] || null;
                void handlePickFile(file);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-colors ${
                dragActive
                  ? 'border-blue-600 bg-blue-50/50'
                  : 'border-slate-300 hover:border-blue-500 hover:bg-slate-50/70'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                className="hidden"
                onChange={(e) => void handlePickFile(e.target.files?.[0] || null)}
              />
              <FileSpreadsheet className="w-8 h-8 text-blue-700 mx-auto mb-2" />
              {selectedFile ? (
                <div className="space-y-1">
                  <div className="text-sm font-medium text-slate-900">{selectedFile.name}</div>
                  <div className="text-xs font-mono text-slate-500">
                    {(selectedFile.size / 1024).toFixed(1)} KB · Nhấn để chọn lại file khác
                  </div>
                </div>
              ) : (
                <div className="space-y-1">
                  <div className="text-sm font-medium text-slate-700">
                    Kéo thả file Excel vào đây hoặc nhấn để chọn file
                  </div>
                  <div className="text-xs text-slate-500">
                    Hỗ trợ định dạng .xlsx (tối đa 1.000 dòng / lần, 5 MB)
                  </div>
                </div>
              )}
            </div>
          </div>

          {validating && (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-600 flex items-center gap-2.5">
              <div className="w-4 h-4 border-2 border-blue-700 border-t-transparent rounded-full animate-spin" />
              Đang đọc và đối chiếu dữ liệu với danh mục phòng ban / bộ phận...
            </div>
          )}

          {parseError && (
            <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-sm text-rose-800 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-rose-600" />
              <span>{parseError}</span>
            </div>
          )}

          {/* Step 3: Preview & Validation Result */}
          {preview && !validating && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="border border-slate-200 rounded-lg px-3.5 py-2.5 bg-slate-50">
                  <div className="text-xs text-slate-500">Tổng số dòng đọc được</div>
                  <div className="text-lg font-mono font-semibold tabular-nums text-slate-900">
                    {preview.totalRows}
                  </div>
                </div>
                <div className="border border-emerald-200 rounded-lg px-3.5 py-2.5 bg-emerald-50/70">
                  <div className="text-xs text-emerald-700">Dòng hợp lệ (sẵn sàng nhập)</div>
                  <div className="text-lg font-mono font-semibold tabular-nums text-emerald-800">
                    {preview.validCount}
                  </div>
                </div>
                <div
                  className={`border rounded-lg px-3.5 py-2.5 ${
                    preview.errorCount > 0
                      ? 'border-rose-200 bg-rose-50/70'
                      : 'border-slate-200 bg-slate-50'
                  }`}
                >
                  <div
                    className={`text-xs ${
                      preview.errorCount > 0 ? 'text-rose-700' : 'text-slate-500'
                    }`}
                  >
                    Dòng lỗi / trùng mã
                  </div>
                  <div
                    className={`text-lg font-mono font-semibold tabular-nums ${
                      preview.errorCount > 0 ? 'text-rose-800' : 'text-slate-900'
                    }`}
                  >
                    {preview.errorCount}
                  </div>
                </div>
              </div>

              {preview.previewRows.length === 0 ? (
                <div className="p-6 text-center text-sm text-slate-500 border border-slate-200 rounded-xl">
                  File Excel chưa có dòng dữ liệu nào bên dưới dòng tiêu đề.
                </div>
              ) : (
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <div className="max-h-64 overflow-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                        <tr>
                          <th className="py-2.5 px-3">Dòng</th>
                          <th className="py-2.5 px-3">Mã NV</th>
                          <th className="py-2.5 px-3">Họ và tên</th>
                          <th className="py-2.5 px-3">Phòng / Bộ phận</th>
                          <th className="py-2.5 px-3">Vị trí / Chức vụ</th>
                          <th className="py-2.5 px-3">Ngày vào & Thâm niên</th>
                          <th className="py-2.5 px-3">Hợp đồng</th>
                          <th className="py-2.5 px-3">Kiểm tra</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {preview.previewRows.map((row) => (
                          <tr
                            key={row.rowNumber}
                            className={row.valid ? 'bg-white' : 'bg-rose-50/40'}
                          >
                            <td className="py-2 px-3 font-mono text-slate-500">
                              {row.rowNumber}
                            </td>
                            <td className="py-2 px-3 font-mono font-semibold text-slate-800 whitespace-nowrap">
                              {row.employee_code}
                            </td>
                            <td className="py-2 px-3 text-slate-900 font-medium whitespace-nowrap">
                              {row.full_name}
                            </td>
                            <td className="py-2 px-3 text-slate-700">
                              <div>{row.department_name}</div>
                              <div className="text-[11px] text-slate-500">{row.work_unit_name}</div>
                            </td>
                            <td className="py-2 px-3 text-slate-700 whitespace-nowrap">
                              {row.position_name}
                            </td>
                            <td className="py-2 px-3 whitespace-nowrap">
                              <div className="font-mono text-slate-700">{row.hire_date}</div>
                              {row.tenure_label && row.tenure_label !== '—' && (
                                <div className="text-[11px] text-blue-700">{row.tenure_label}</div>
                              )}
                            </td>
                            <td className="py-2 px-3 text-slate-700 whitespace-nowrap">
                              {row.contract_type || '—'}
                            </td>
                            <td className="py-2 px-3">
                              {row.valid ? (
                                <span className="inline-flex items-center gap-1 text-emerald-700 font-medium whitespace-nowrap">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Hợp lệ
                                </span>
                              ) : (
                                <span className="inline-flex items-start gap-1 text-rose-700">
                                  <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                                  <span>{row.error}</span>
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2.5 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={handleClose}
              disabled={importing || validating}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50"
            >
              Đóng
            </button>
            <button
              type="button"
              disabled={!preview || preview.validCount === 0 || importing || validating}
              onClick={handleConfirmImport}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-50"
            >
              <Upload className="w-4 h-4" />
              {importing
                ? 'Đang nhập dữ liệu...'
                : preview && preview.validCount > 0
                  ? `Nhập ${preview.validCount} nhân viên hợp lệ`
                  : 'Xác nhận nhập Excel'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
