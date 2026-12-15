import React, { useState } from 'react';
import { Plus, Power } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { AuthUser, Department, Position, WorkUnit } from '../types/hrm.ts';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { StatusLabel } from './StatusLabel.tsx';

interface CatalogsViewProps {
  currentUser: AuthUser;
  departments: Department[];
  workUnits: WorkUnit[];
  positions: Position[];
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error', msg: string) => void;
}

export const CatalogsView: React.FC<CatalogsViewProps> = ({
  currentUser,
  departments,
  workUnits,
  positions,
  onRefresh,
  onNotify,
}) => {
  const canManage = currentUser.role === 'admin' || currentUser.role === 'hcns';
  const [activeTab, setActiveTab] = useState<'departments' | 'units' | 'positions'>('units');

  // Department form
  const [deptCode, setDeptCode] = useState('');
  const [deptName, setDeptName] = useState('');
  const [deptDesc, setDeptDesc] = useState('');

  // Work unit form
  const [unitDeptId, setUnitDeptId] = useState<number>(departments[0]?.id || 1);
  const [unitCode, setUnitCode] = useState('');
  const [unitName, setUnitName] = useState('');

  // Position form
  const [posCode, setPosCode] = useState('');
  const [posName, setPosName] = useState('');
  const [posJobTitle, setPosJobTitle] = useState('');
  const [posLevel, setPosLevel] = useState(1);

  const [toggleTarget, setToggleTarget] = useState<{
    kind: 'departments' | 'work-units' | 'positions';
    id: number;
    name: string;
    nextActive: boolean;
    payload: Record<string, unknown>;
  } | null>(null);

  async function addDepartment(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/departments', {
        method: 'POST',
        body: JSON.stringify({ code: deptCode, name: deptName, description: deptDesc }),
      });
      setDeptCode('');
      setDeptName('');
      setDeptDesc('');
      onNotify('success', 'Đã thêm phòng ban mới.');
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Thêm phòng ban thất bại.');
    }
  }

  async function addWorkUnit(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/work-units', {
        method: 'POST',
        body: JSON.stringify({ department_id: unitDeptId, code: unitCode, name: unitName }),
      });
      setUnitCode('');
      setUnitName('');
      onNotify('success', 'Đã thêm bộ phận mới.');
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Thêm bộ phận thất bại.');
    }
  }

  async function addPosition(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/positions', {
        method: 'POST',
        body: JSON.stringify({
          code: posCode,
          name: posName,
          job_title: posJobTitle,
          level: posLevel,
        }),
      });
      setPosCode('');
      setPosName('');
      setPosJobTitle('');
      onNotify('success', 'Đã thêm chức vụ mới.');
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Thêm chức vụ thất bại.');
    }
  }

  async function confirmToggle() {
    if (!toggleTarget) return;
    try {
      await apiFetch(`/api/${toggleTarget.kind}/${toggleTarget.id}`, {
        method: 'PUT',
        body: JSON.stringify({ ...toggleTarget.payload, is_active: toggleTarget.nextActive }),
      });
      onNotify(
        'success',
        `Đã ${toggleTarget.nextActive ? 'kích hoạt lại' : 'ngừng sử dụng'} "${toggleTarget.name}".`,
      );
      setToggleTarget(null);
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Cập nhật thất bại.');
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="border-b border-slate-200 px-4 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('units')}
            className={`px-4 py-3.5 text-sm font-medium border-b-2 whitespace-nowrap ${
              activeTab === 'units'
                ? 'border-blue-700 text-blue-700'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Bộ phận / Tổ sản xuất ({workUnits.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('departments')}
            className={`px-4 py-3.5 text-sm font-medium border-b-2 whitespace-nowrap ${
              activeTab === 'departments'
                ? 'border-blue-700 text-blue-700'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Phòng ban ({departments.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('positions')}
            className={`px-4 py-3.5 text-sm font-medium border-b-2 whitespace-nowrap ${
              activeTab === 'positions'
                ? 'border-blue-700 text-blue-700'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Chức vụ & Vị trí công việc ({positions.length})
          </button>
        </div>

        <div className="p-6 space-y-6">
          {/* TAB: WORK UNITS */}
          {activeTab === 'units' && (
            <>
              {canManage && (
                <form
                  onSubmit={addWorkUnit}
                  className="p-4 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-4 gap-3 text-sm"
                >
                  <select
                    value={unitDeptId}
                    onChange={(e) => setUnitDeptId(Number(e.target.value))}
                    className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {departments
                      .filter((d) => d.is_active)
                      .map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                  </select>
                  <input
                    type="text"
                    required
                    value={unitCode}
                    onChange={(e) => setUnitCode(e.target.value)}
                    placeholder="Mã bộ phận (VD: BP-QC2)"
                    className="px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono"
                  />
                  <input
                    type="text"
                    required
                    value={unitName}
                    onChange={(e) => setUnitName(e.target.value)}
                    placeholder="Tên bộ phận"
                    className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                  >
                    <Plus className="w-4 h-4" />
                    Thêm bộ phận
                  </button>
                </form>
              )}

              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                    <tr>
                      <th className="py-3 px-4">Mã bộ phận</th>
                      <th className="py-3 px-4">Tên bộ phận</th>
                      <th className="py-3 px-4">Thuộc phòng ban</th>
                      <th className="py-3 px-4 text-right">Nhân sự hiện tại</th>
                      <th className="py-3 px-4">Trạng thái</th>
                      {canManage && <th className="py-3 px-4 text-right">Thao tác</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {workUnits.map((u) => (
                      <tr key={u.id}>
                        <td className="py-2.5 px-4 font-mono text-xs font-semibold text-slate-700">
                          {u.code}
                        </td>
                        <td className="py-2.5 px-4 font-medium text-slate-900">{u.name}</td>
                        <td className="py-2.5 px-4 text-slate-600">{u.department_name}</td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                          {u.employee_count ?? 0}
                        </td>
                        <td className="py-2.5 px-4">
                          <StatusLabel status={u.is_active ? 'Hoạt động' : 'Ngừng sử dụng'} />
                        </td>
                        {canManage && (
                          <td className="py-2.5 px-4 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                setToggleTarget({
                                  kind: 'work-units',
                                  id: u.id,
                                  name: u.name,
                                  nextActive: !u.is_active,
                                  payload: { department_id: u.department_id, name: u.name },
                                })
                              }
                              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                            >
                              <Power className="w-3.5 h-3.5" />
                              {u.is_active ? 'Ngừng dùng' : 'Kích hoạt'}
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* TAB: DEPARTMENTS */}
          {activeTab === 'departments' && (
            <>
              {canManage && (
                <form
                  onSubmit={addDepartment}
                  className="p-4 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-4 gap-3 text-sm"
                >
                  <input
                    type="text"
                    required
                    value={deptCode}
                    onChange={(e) => setDeptCode(e.target.value)}
                    placeholder="Mã phòng ban (VD: PB-CN)"
                    className="px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono"
                  />
                  <input
                    type="text"
                    required
                    value={deptName}
                    onChange={(e) => setDeptName(e.target.value)}
                    placeholder="Tên phòng ban"
                    className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  />
                  <input
                    type="text"
                    value={deptDesc}
                    onChange={(e) => setDeptDesc(e.target.value)}
                    placeholder="Mô tả chức năng..."
                    className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                  >
                    <Plus className="w-4 h-4" />
                    Thêm phòng ban
                  </button>
                </form>
              )}

              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                    <tr>
                      <th className="py-3 px-4">Mã PB</th>
                      <th className="py-3 px-4">Tên phòng ban</th>
                      <th className="py-3 px-4">Mô tả</th>
                      <th className="py-3 px-4 text-right">Nhân sự</th>
                      <th className="py-3 px-4">Trạng thái</th>
                      {canManage && <th className="py-3 px-4 text-right">Thao tác</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {departments.map((d) => (
                      <tr key={d.id}>
                        <td className="py-2.5 px-4 font-mono text-xs font-semibold text-slate-700">
                          {d.code}
                        </td>
                        <td className="py-2.5 px-4 font-medium text-slate-900">{d.name}</td>
                        <td className="py-2.5 px-4 text-xs text-slate-600">
                          {d.description || '—'}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                          {d.employee_count ?? 0}
                        </td>
                        <td className="py-2.5 px-4">
                          <StatusLabel status={d.is_active ? 'Hoạt động' : 'Ngừng sử dụng'} />
                        </td>
                        {canManage && (
                          <td className="py-2.5 px-4 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                setToggleTarget({
                                  kind: 'departments',
                                  id: d.id,
                                  name: d.name,
                                  nextActive: !d.is_active,
                                  payload: { name: d.name, description: d.description },
                                })
                              }
                              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                            >
                              <Power className="w-3.5 h-3.5" />
                              {d.is_active ? 'Ngừng dùng' : 'Kích hoạt'}
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* TAB: POSITIONS */}
          {activeTab === 'positions' && (
            <>
              {canManage && (
                <form
                  onSubmit={addPosition}
                  className="p-4 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-5 gap-3 text-sm"
                >
                  <input
                    type="text"
                    required
                    value={posCode}
                    onChange={(e) => setPosCode(e.target.value)}
                    placeholder="Mã chức vụ"
                    className="px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono"
                  />
                  <input
                    type="text"
                    required
                    value={posName}
                    onChange={(e) => setPosName(e.target.value)}
                    placeholder="Tên chức vụ"
                    className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  />
                  <input
                    type="text"
                    required
                    value={posJobTitle}
                    onChange={(e) => setPosJobTitle(e.target.value)}
                    placeholder="Vị trí công việc"
                    className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  />
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={posLevel}
                    onChange={(e) => setPosLevel(Number(e.target.value))}
                    placeholder="Cấp bậc"
                    className="px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                  >
                    <Plus className="w-4 h-4" />
                    Thêm chức vụ
                  </button>
                </form>
              )}

              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                    <tr>
                      <th className="py-3 px-4">Mã chức vụ</th>
                      <th className="py-3 px-4">Chức vụ</th>
                      <th className="py-3 px-4">Vị trí công việc</th>
                      <th className="py-3 px-4 text-right">Cấp bậc</th>
                      <th className="py-3 px-4">Trạng thái</th>
                      {canManage && <th className="py-3 px-4 text-right">Thao tác</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {positions.map((p) => (
                      <tr key={p.id}>
                        <td className="py-2.5 px-4 font-mono text-xs font-semibold text-slate-700">
                          {p.code}
                        </td>
                        <td className="py-2.5 px-4 font-medium text-slate-900">{p.name}</td>
                        <td className="py-2.5 px-4 text-slate-600">{p.job_title}</td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums">{p.level}</td>
                        <td className="py-2.5 px-4">
                          <StatusLabel status={p.is_active ? 'Hoạt động' : 'Ngừng sử dụng'} />
                        </td>
                        {canManage && (
                          <td className="py-2.5 px-4 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                setToggleTarget({
                                  kind: 'positions',
                                  id: p.id,
                                  name: p.name,
                                  nextActive: !p.is_active,
                                  payload: {
                                    name: p.name,
                                    job_title: p.job_title,
                                    level: p.level,
                                  },
                                })
                              }
                              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                            >
                              <Power className="w-3.5 h-3.5" />
                              {p.is_active ? 'Ngừng dùng' : 'Kích hoạt'}
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        title="Xác nhận thay đổi trạng thái danh mục"
        message={
          toggleTarget
            ? `Bạn muốn ${toggleTarget.nextActive ? 'kích hoạt lại' : 'ngừng sử dụng'} mục "${toggleTarget.name}"?`
            : ''
        }
        confirmLabel="Xác nhận"
        onConfirm={confirmToggle}
        onCancel={() => setToggleTarget(null)}
      />
    </div>
  );
};
