import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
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
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) handleClose();
      }}
    >
      <DialogContent className="sm:max-w-4xl max-h-[90vh] overflow-y-auto p-6">
        <DialogHeader className="pb-4 border-b border-border">
          <DialogTitle className="text-lg font-semibold">
            Nhập danh sách nhân viên từ Excel
          </DialogTitle>
          <DialogDescription>
            Đọc trực tiếp dữ liệu từ file .xlsx vào cơ sở dữ liệu (không lưu tệp trên máy chủ)
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          {/* Step 1: Template & Instructions */}
          <Card className="bg-muted/50 p-4 flex-row flex-wrap items-center justify-between gap-3">
            <div className="space-y-1 flex-1 min-w-[240px]">
              <div className="text-sm font-medium text-foreground">
                Bước 1: Chuẩn bị file Excel theo mẫu TungYang HRM
              </div>
              <p className="text-xs text-muted-foreground">
                Hỗ trợ file theo mẫu chuẩn (MÃ NV, Họ tên, Phòng, Vị trí công việc, CMTND, Quê quán, Trình độ, Thời gian vào, Hợp đồng...). Hệ thống tự tính <strong className="text-foreground">Thâm niên</strong> từ ngày vào tới hiện tại.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              disabled={downloadingTemplate}
              onClick={handleDownloadTemplate}
              className="border-[#991B1B]/30 text-[#991B1B] hover:bg-[#FEF2F2]"
            >
              <Download className="w-4 h-4" />
              {downloadingTemplate ? 'Đang tạo file mẫu...' : 'Tải file mẫu (.xlsx)'}
            </Button>
          </Card>

          {/* Step 2: File Selection */}
          <div>
            <div className="text-sm font-medium text-foreground mb-2">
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
                  ? 'border-[#991B1B] bg-[#FEF2F2]/60'
                  : 'border-border hover:border-[#991B1B]/60 hover:bg-muted/40'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                className="hidden"
                onChange={(e) => void handlePickFile(e.target.files?.[0] || null)}
              />
              <FileSpreadsheet className="w-8 h-8 text-[#991B1B] mx-auto mb-2" />
              {selectedFile ? (
                <div className="space-y-1">
                  <div className="text-sm font-medium text-foreground">{selectedFile.name}</div>
                  <div className="text-xs font-mono text-muted-foreground">
                    {(selectedFile.size / 1024).toFixed(1)} KB · Nhấn để chọn lại file khác
                  </div>
                </div>
              ) : (
                <div className="space-y-1">
                  <div className="text-sm font-medium text-foreground">
                    Kéo thả file Excel vào đây hoặc nhấn để chọn file
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Hỗ trợ định dạng .xlsx (tối đa 1.000 dòng / lần, 5 MB)
                  </div>
                </div>
              )}
            </div>
          </div>

          {validating && (
            <div className="p-4 bg-muted/50 border border-border rounded-xl text-sm text-muted-foreground flex items-center gap-2.5">
              <div className="w-4 h-4 border-2 border-[#991B1B] border-t-transparent rounded-full animate-spin" />
              Đang đọc và đối chiếu dữ liệu với danh mục bộ phận...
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
                <Card className="p-3.5 bg-muted/40 gap-1">
                  <div className="text-xs text-muted-foreground">Tổng số dòng đọc được</div>
                  <div className="text-lg font-mono font-semibold tabular-nums text-foreground">
                    {preview.totalRows}
                  </div>
                </Card>
                <Card className="p-3.5 bg-emerald-50/70 ring-emerald-200 gap-1">
                  <div className="text-xs text-emerald-700">Dòng hợp lệ (sẵn sàng nhập)</div>
                  <div className="text-lg font-mono font-semibold tabular-nums text-emerald-800">
                    {preview.validCount}
                  </div>
                </Card>
                <Card
                  className={`p-3.5 gap-1 ${
                    preview.errorCount > 0
                      ? 'bg-rose-50/70 ring-rose-200'
                      : 'bg-muted/40'
                  }`}
                >
                  <div
                    className={`text-xs ${
                      preview.errorCount > 0 ? 'text-rose-700' : 'text-muted-foreground'
                    }`}
                  >
                    Dòng lỗi / trùng mã
                  </div>
                  <div
                    className={`text-lg font-mono font-semibold tabular-nums ${
                      preview.errorCount > 0 ? 'text-rose-800' : 'text-foreground'
                    }`}
                  >
                    {preview.errorCount}
                  </div>
                </Card>
              </div>

              {preview.previewRows.length === 0 ? (
                <div className="p-6 text-center text-sm text-muted-foreground border border-border rounded-xl">
                  File Excel chưa có dòng dữ liệu nào bên dưới dòng tiêu đề.
                </div>
              ) : (
                <Card className="p-0 overflow-hidden">
                  <div className="max-h-64 overflow-auto">
                    <Table className="text-xs">
                      <TableHeader className="sticky top-0 bg-muted/80 z-10">
                        <TableRow>
                          <TableHead className="px-3">Dòng</TableHead>
                          <TableHead className="px-3">Mã NV</TableHead>
                          <TableHead className="px-3">Họ và tên</TableHead>
                          <TableHead className="px-3">Bộ phận</TableHead>
                          <TableHead className="px-3">Vị trí / Chức vụ</TableHead>
                          <TableHead className="px-3">Ngày vào & Thâm niên</TableHead>
                          <TableHead className="px-3">Hợp đồng</TableHead>
                          <TableHead className="px-3">Kiểm tra</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {preview.previewRows.map((row) => (
                          <TableRow
                            key={row.rowNumber}
                            className={row.valid ? '' : 'bg-rose-50/50'}
                          >
                            <TableCell className="py-2 px-3 font-mono text-muted-foreground">
                              {row.rowNumber}
                            </TableCell>
                            <TableCell className="py-2 px-3 font-mono font-semibold text-[#991B1B]">
                              {row.employee_code}
                            </TableCell>
                            <TableCell className="py-2 px-3 text-foreground font-medium">
                              {row.full_name}
                            </TableCell>
                            <TableCell className="py-2 px-3 text-foreground/80">
                              {row.work_unit_name || row.department_name}
                            </TableCell>
                            <TableCell className="py-2 px-3 text-foreground/80">
                              {row.position_name}
                            </TableCell>
                            <TableCell className="py-2 px-3">
                              <div className="font-mono text-foreground">{row.hire_date}</div>
                              {row.tenure_label && row.tenure_label !== '—' && (
                                <div className="text-[11px] text-[#991B1B]">{row.tenure_label}</div>
                              )}
                            </TableCell>
                            <TableCell className="py-2 px-3 text-foreground/80">
                              {row.contract_type || '—'}
                            </TableCell>
                            <TableCell className="py-2 px-3">
                              {row.valid ? (
                                <span className="inline-flex items-center gap-1 text-emerald-700 font-medium whitespace-nowrap">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Hợp lệ
                                </span>
                              ) : (
                                <span className="inline-flex items-start gap-1 text-rose-700 whitespace-normal">
                                  <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                                  <span>{row.error}</span>
                                </span>
                              )}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </Card>
              )}
            </div>
          )}

          <DialogFooter className="-mx-6 -mb-6 px-6 py-4 mt-2">
            <Button
              type="button"
              variant="outline"
              onClick={handleClose}
              disabled={importing || validating}
            >
              Đóng
            </Button>
            <Button
              type="button"
              disabled={!preview || preview.validCount === 0 || importing || validating}
              onClick={handleConfirmImport}
            >
              <Upload className="w-4 h-4" />
              {importing
                ? 'Đang nhập dữ liệu...'
                : preview && preview.validCount > 0
                  ? `Nhập ${preview.validCount} nhân viên hợp lệ`
                  : 'Xác nhận nhập Excel'}
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
};
