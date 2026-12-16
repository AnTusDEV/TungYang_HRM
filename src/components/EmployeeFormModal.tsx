import React, { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { apiFetch } from '../lib/api.ts';
import type { Department, Position, WorkUnit } from '../types/hrm.ts';

interface EmployeeFormModalProps {
  open: boolean;
  departments: Department[];
  workUnits: WorkUnit[];
  positions: Position[];
  onClose: () => void;
  onCreated: (newId: number) => void;
  onNotify: (type: 'success' | 'error', msg: string) => void;
}

export const EmployeeFormModal: React.FC<EmployeeFormModalProps> = ({
  open,
  departments,
  workUnits,
  positions,
  onClose,
  onCreated,
  onNotify,
}) => {
  const activeUnits = useMemo(() => workUnits.filter((w) => w.is_active), [workUnits]);
  const activePositions = useMemo(() => positions.filter((p) => p.is_active), [positions]);

  const [employeeCode, setEmployeeCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [gender, setGender] = useState<'Nam' | 'Nữ' | 'Khác'>('Nam');
  const [dateOfBirth, setDateOfBirth] = useState('1995-01-01');
  const [idCardNumber, setIdCardNumber] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [permanentAddress, setPermanentAddress] = useState('');
  const [currentAddress, setCurrentAddress] = useState('');
  const [hireDate, setHireDate] = useState(new Date().toISOString().slice(0, 10));
  const [workUnitId, setWorkUnitId] = useState<number>(activeUnits[0]?.id || 0);
  const [positionId, setPositionId] = useState<number>(activePositions[0]?.id || 0);
  const [jobPosition, setJobPosition] = useState('');
  const [employeeType, setEmployeeType] = useState('Thử việc');
  const [workStatus, setWorkStatus] = useState('Thử việc');
  const [probationEndDate, setProbationEndDate] = useState('');
  const [saving, setSaving] = useState(false);

  const selectedUnit =
    activeUnits.find((u) => u.id === workUnitId) || activeUnits[0];
  const selectedUnitId = selectedUnit?.id || 0;
  const selectedDeptId = selectedUnit?.department_id || departments.find((d) => d.is_active)?.id || 0;
  const selectedPos =
    activePositions.find((p) => p.id === positionId) || activePositions[0];
  const selectedPosId = selectedPos?.id || 0;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch<{ id: number }>('/api/employees', {
        method: 'POST',
        body: JSON.stringify({
          employee_code: employeeCode,
          full_name: fullName,
          gender,
          date_of_birth: dateOfBirth,
          id_card_number: idCardNumber,
          phone,
          email: email || null,
          permanent_address: permanentAddress || null,
          current_address: currentAddress || null,
          hire_date: hireDate,
          department_id: selectedDeptId,
          work_unit_id: selectedUnitId,
          position_id: selectedPosId,
          job_position: jobPosition || null,
          employee_type: employeeType,
          work_status: workStatus,
          probation_end_date: probationEndDate || null,
        }),
      });
      onNotify('success', `Đã thêm nhân viên ${employeeCode.toUpperCase()} - ${fullName}.`);
      onCreated(res.id);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Không thể thêm nhân viên.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !saving) onClose();
      }}
    >
      <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto p-6">
        <DialogHeader className="pb-4 border-b border-border">
          <DialogTitle className="text-lg font-semibold">Thêm hồ sơ nhân viên mới</DialogTitle>
          <DialogDescription>
            Hệ thống tự động khởi tạo danh mục theo dõi 8 loại hồ sơ giấy khi lưu
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="emp-code" className="text-xs">Mã nhân viên *</Label>
              <Input
                id="emp-code"
                type="text"
                required
                value={employeeCode}
                onChange={(e) => setEmployeeCode(e.target.value)}
                placeholder="TY-0025"
                className="h-9 font-mono"
              />
            </div>
            <div className="sm:col-span-2 space-y-1.5">
              <Label htmlFor="emp-name" className="text-xs">Họ và tên *</Label>
              <Input
                id="emp-name"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Nguyễn Văn A"
                className="h-9"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs">Giới tính *</Label>
              <Select
                value={gender}
                onValueChange={(v) => v && setGender(v as 'Nam' | 'Nữ' | 'Khác')}
              >
                <SelectTrigger className="w-full h-9 bg-background">
                  <SelectValue>{gender}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Nam">Nam</SelectItem>
                  <SelectItem value="Nữ">Nữ</SelectItem>
                  <SelectItem value="Khác">Khác</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="emp-dob" className="text-xs">Ngày sinh *</Label>
              <Input
                id="emp-dob"
                type="date"
                required
                value={dateOfBirth}
                onChange={(e) => setDateOfBirth(e.target.value)}
                className="h-9 font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="emp-cccd" className="text-xs">Số CCCD *</Label>
              <Input
                id="emp-cccd"
                type="text"
                required
                value={idCardNumber}
                onChange={(e) => setIdCardNumber(e.target.value)}
                placeholder="027095001234"
                className="h-9 font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="emp-phone" className="text-xs">Số điện thoại *</Label>
              <Input
                id="emp-phone"
                type="text"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0912345678"
                className="h-9 font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="emp-email" className="text-xs">Email</Label>
              <Input
                id="emp-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nhanvien@tungyang.vn"
                className="h-9"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="emp-perm-addr" className="text-xs">Địa chỉ thường trú</Label>
              <Input
                id="emp-perm-addr"
                type="text"
                value={permanentAddress}
                onChange={(e) => setPermanentAddress(e.target.value)}
                className="h-9"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="emp-curr-addr" className="text-xs">Địa chỉ hiện tại</Label>
              <Input
                id="emp-curr-addr"
                type="text"
                value={currentAddress}
                onChange={(e) => setCurrentAddress(e.target.value)}
                className="h-9"
              />
            </div>
          </div>

          <Separator />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs">Bộ phận *</Label>
              <Select
                value={String(selectedUnitId)}
                onValueChange={(v) => v && setWorkUnitId(Number(v))}
              >
                <SelectTrigger className="w-full h-9 bg-background">
                  <SelectValue>{selectedUnit?.name || 'Chọn bộ phận'}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {activeUnits.map((u) => (
                    <SelectItem key={u.id} value={String(u.id)}>
                      {u.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Chức vụ *</Label>
              <Select
                value={String(selectedPosId)}
                onValueChange={(v) => v && setPositionId(Number(v))}
              >
                <SelectTrigger className="w-full h-9 bg-background">
                  <SelectValue>{selectedPos?.name || 'Chọn chức vụ'}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {activePositions.map((p) => (
                    <SelectItem key={p.id} value={String(p.id)}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="emp-job-pos" className="text-xs">Vị trí công việc</Label>
              <Input
                id="emp-job-pos"
                type="text"
                value={jobPosition}
                onChange={(e) => setJobPosition(e.target.value)}
                placeholder="Công nhân vận hành"
                className="h-9"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="emp-hire" className="text-xs">Ngày vào làm *</Label>
              <Input
                id="emp-hire"
                type="date"
                required
                value={hireDate}
                onChange={(e) => setHireDate(e.target.value)}
                className="h-9 font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Trạng thái làm việc *</Label>
              <Select
                value={workStatus}
                onValueChange={(val) => {
                  if (!val) return;
                  setWorkStatus(val);
                  setEmployeeType(val === 'Thử việc' ? 'Thử việc' : 'Chính thức');
                }}
              >
                <SelectTrigger className="w-full h-9 bg-background">
                  <SelectValue>{workStatus}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Đang làm việc">Đang làm việc</SelectItem>
                  <SelectItem value="Thử việc">Thử việc</SelectItem>
                  <SelectItem value="Tạm nghỉ">Tạm nghỉ</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="emp-probation" className="text-xs">Hết hạn thử việc</Label>
              <Input
                id="emp-probation"
                type="date"
                value={probationEndDate}
                onChange={(e) => setProbationEndDate(e.target.value)}
                className="h-9 font-mono"
              />
            </div>
          </div>

          <DialogFooter className="-mx-6 -mb-6 px-6 py-4 mt-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
              Hủy
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Đang lưu...' : 'Lưu hồ sơ nhân viên'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
