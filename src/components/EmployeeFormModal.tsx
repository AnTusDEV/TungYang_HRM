import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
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
  const activeDepts = useMemo(() => departments.filter((d) => d.is_active), [departments]);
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
  const [departmentId, setDepartmentId] = useState<number>(activeDepts[0]?.id || 0);
  const [workUnitId, setWorkUnitId] = useState<number>(0);
  const [positionId, setPositionId] = useState<number>(activePositions[0]?.id || 0);
  const [jobPosition, setJobPosition] = useState('');
  const [employeeType, setEmployeeType] = useState('Thử việc');
  const [workStatus, setWorkStatus] = useState('Thử việc');
  const [probationEndDate, setProbationEndDate] = useState('');
  const [saving, setSaving] = useState(false);

  const filteredUnits = useMemo(() => {
    const dId = departmentId || activeDepts[0]?.id;
    return workUnits.filter((w) => w.is_active && w.department_id === dId);
  }, [workUnits, departmentId, activeDepts]);

  if (!open) return null;

  const selectedDeptId = departmentId || activeDepts[0]?.id || 0;
  const selectedUnitId =
    filteredUnits.some((u) => u.id === workUnitId) ? workUnitId : filteredUnits[0]?.id || 0;
  const selectedPosId = positionId || activePositions[0]?.id || 0;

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
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-xl max-w-3xl w-full p-6 shadow-xl my-8">
        <div className="flex items-center justify-between pb-4 border-b border-slate-200">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Thêm hồ sơ nhân viên mới</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Hệ thống tự động khởi tạo danh mục theo dõi 8 loại hồ sơ giấy khi lưu
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"
            aria-label="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Mã nhân viên *
              </label>
              <input
                type="text"
                required
                value={employeeCode}
                onChange={(e) => setEmployeeCode(e.target.value)}
                placeholder="TY-0025"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Họ và tên *</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Nguyễn Văn A"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Giới tính *</label>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value as 'Nam' | 'Nữ' | 'Khác')}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Nam">Nam</option>
                <option value="Nữ">Nữ</option>
                <option value="Khác">Khác</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Ngày sinh *</label>
              <input
                type="date"
                required
                value={dateOfBirth}
                onChange={(e) => setDateOfBirth(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Số CCCD *</label>
              <input
                type="text"
                required
                value={idCardNumber}
                onChange={(e) => setIdCardNumber(e.target.value)}
                placeholder="027095001234"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Số điện thoại *
              </label>
              <input
                type="text"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0912345678"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nhanvien@tungyang.vn"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Địa chỉ thường trú
              </label>
              <input
                type="text"
                value={permanentAddress}
                onChange={(e) => setPermanentAddress(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Địa chỉ hiện tại
              </label>
              <input
                type="text"
                value={currentAddress}
                onChange={(e) => setCurrentAddress(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Phòng ban *</label>
              <select
                value={selectedDeptId}
                onChange={(e) => {
                  const nextDept = Number(e.target.value);
                  setDepartmentId(nextDept);
                  const firstUnit = workUnits.find((w) => w.is_active && w.department_id === nextDept);
                  setWorkUnitId(firstUnit?.id || 0);
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {activeDepts.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Bộ phận *</label>
              <select
                value={selectedUnitId}
                onChange={(e) => setWorkUnitId(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {filteredUnits.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Chức vụ *</label>
              <select
                value={selectedPosId}
                onChange={(e) => setPositionId(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {activePositions.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Vị trí công việc
              </label>
              <input
                type="text"
                value={jobPosition}
                onChange={(e) => setJobPosition(e.target.value)}
                placeholder="Công nhân vận hành"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Ngày vào làm *
              </label>
              <input
                type="date"
                required
                value={hireDate}
                onChange={(e) => setHireDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Trạng thái làm việc *
              </label>
              <select
                value={workStatus}
                onChange={(e) => {
                  setWorkStatus(e.target.value);
                  setEmployeeType(e.target.value === 'Thử việc' ? 'Thử việc' : 'Chính thức');
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Đang làm việc">Đang làm việc</option>
                <option value="Thử việc">Thử việc</option>
                <option value="Tạm nghỉ">Tạm nghỉ</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Hết hạn thử việc
              </label>
              <input
                type="date"
                value={probationEndDate}
                onChange={(e) => setProbationEndDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-60"
            >
              {saving ? 'Đang lưu...' : 'Lưu hồ sơ nhân viên'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
