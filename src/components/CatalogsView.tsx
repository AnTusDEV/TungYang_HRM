import React, { useState } from 'react';
import { Plus, Power } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { AuthUser, Department, Position, WorkUnit } from '../types/hrm.ts';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { StatusLabel } from './StatusLabel.tsx';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

interface CatalogsViewProps {
  currentUser: AuthUser;
  departments: Department[];
  workUnits: WorkUnit[];
  positions: Position[];
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error', msg: string) => void;
}

const CATALOG_TAB_ORDER: ('units' | 'departments' | 'positions')[] = [
  'units',
  'departments',
  'positions',
];

export const CatalogsView: React.FC<CatalogsViewProps> = ({
  currentUser,
  departments,
  workUnits,
  positions,
  onRefresh,
  onNotify,
}) => {
  const canManage = currentUser.role === 'admin';
  const [activeTab, setActiveTab] = useState<'departments' | 'units' | 'positions'>('units');
  const [slideDir, setSlideDir] = useState<'next' | 'prev'>('next');

  function handleTabChange(nextTab: 'departments' | 'units' | 'positions') {
    const prevIdx = CATALOG_TAB_ORDER.indexOf(activeTab);
    const nextIdx = CATALOG_TAB_ORDER.indexOf(nextTab);
    setSlideDir(nextIdx >= prevIdx ? 'next' : 'prev');
    setActiveTab(nextTab);
  }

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

  const activeDepartments = departments.filter((d) => d.is_active);
  const selectedDeptName =
    activeDepartments.find((d) => d.id === unitDeptId)?.name || 'Chọn phòng ban';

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
      <Card className="overflow-hidden py-0 gap-0">
        <Tabs
          value={activeTab}
          onValueChange={(v) => handleTabChange(v as 'departments' | 'units' | 'positions')}
          className="gap-0"
        >
          <div className="border-b border-stone-200 px-5 pt-2 pb-1 bg-stone-50/50">
            <TabsList
              variant="line"
              className="h-auto min-h-12 w-full flex-wrap justify-start gap-2 bg-transparent p-0"
            >
              <TabsTrigger
                value="units"
                className="flex-none h-11 px-4 py-3 text-sm font-medium rounded-none whitespace-nowrap data-active:text-[#991B1B] after:bg-[#991B1B] after:bottom-0"
              >
                Bộ phận / Tổ sản xuất ({workUnits.length})
              </TabsTrigger>
              <TabsTrigger
                value="departments"
                className="flex-none h-11 px-4 py-3 text-sm font-medium rounded-none whitespace-nowrap data-active:text-[#991B1B] after:bg-[#991B1B] after:bottom-0"
              >
                Phòng ban ({departments.length})
              </TabsTrigger>
              <TabsTrigger
                value="positions"
                className="flex-none h-11 px-4 py-3 text-sm font-medium rounded-none whitespace-nowrap data-active:text-[#991B1B] after:bg-[#991B1B] after:bottom-0"
              >
                Chức vụ &amp; Vị trí công việc ({positions.length})
              </TabsTrigger>
            </TabsList>
          </div>

          <CardContent className="p-6 overflow-x-hidden">
            <TabsContent
              value="units"
              className={`space-y-6 mt-0 ${slideDir === 'next' ? 'animate-slide-next' : 'animate-slide-prev'}`}
            >
              {canManage && (
                <form
                  onSubmit={addWorkUnit}
                  className="p-4 rounded-xl bg-stone-50 border border-stone-200 grid grid-cols-1 sm:grid-cols-4 gap-3 text-sm"
                >
                  <Select
                    value={String(unitDeptId)}
                    onValueChange={(val) => val && setUnitDeptId(Number(val))}
                  >
                    <SelectTrigger className="w-full h-9 bg-white">
                      <SelectValue>{selectedDeptName}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {activeDepartments.map((d) => (
                        <SelectItem key={d.id} value={String(d.id)}>
                          {d.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input
                    type="text"
                    required
                    value={unitCode}
                    onChange={(e) => setUnitCode(e.target.value)}
                    placeholder="Mã bộ phận (VD: BP-QC2)"
                    className="h-9 bg-white font-mono"
                  />
                  <Input
                    type="text"
                    required
                    value={unitName}
                    onChange={(e) => setUnitName(e.target.value)}
                    placeholder="Tên bộ phận"
                    className="h-9 bg-white"
                  />
                  <Button type="submit" className="h-9 w-full">
                    <Plus className="w-4 h-4" />
                    Thêm bộ phận
                  </Button>
                </form>
              )}

              <div className="border border-stone-200 rounded-lg overflow-hidden">
                <Table>
                  <TableHeader className="bg-stone-50">
                    <TableRow>
                      <TableHead className="px-4">Mã bộ phận</TableHead>
                      <TableHead className="px-4">Tên bộ phận</TableHead>
                      <TableHead className="px-4">Thuộc phòng ban</TableHead>
                      <TableHead className="px-4 text-right">Nhân sự hiện tại</TableHead>
                      <TableHead className="px-4">Trạng thái</TableHead>
                      {canManage && <TableHead className="px-4 text-right">Thao tác</TableHead>}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {workUnits.map((u) => (
                      <TableRow key={u.id}>
                        <TableCell className="px-4 font-mono text-xs font-semibold text-[#991B1B]">
                          {u.code}
                        </TableCell>
                        <TableCell className="px-4 font-medium text-stone-900">{u.name}</TableCell>
                        <TableCell className="px-4 text-stone-600">{u.department_name}</TableCell>
                        <TableCell className="px-4 text-right font-mono tabular-nums">
                          {u.employee_count ?? 0}
                        </TableCell>
                        <TableCell className="px-4">
                          <StatusLabel status={u.is_active ? 'Hoạt động' : 'Ngừng sử dụng'} />
                        </TableCell>
                        {canManage && (
                          <TableCell className="px-4 text-right">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                setToggleTarget({
                                  kind: 'work-units',
                                  id: u.id,
                                  name: u.name,
                                  nextActive: !u.is_active,
                                  payload: { department_id: u.department_id, name: u.name },
                                })
                              }
                              className="h-7 text-xs text-stone-600 hover:text-[#991B1B]"
                            >
                              <Power className="w-3.5 h-3.5" />
                              {u.is_active ? 'Ngừng dùng' : 'Kích hoạt'}
                            </Button>
                          </TableCell>
                        )}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </TabsContent>

            <TabsContent
              value="departments"
              className={`space-y-6 mt-0 ${slideDir === 'next' ? 'animate-slide-next' : 'animate-slide-prev'}`}
            >
              {canManage && (
                <form
                  onSubmit={addDepartment}
                  className="p-4 rounded-xl bg-stone-50 border border-stone-200 grid grid-cols-1 sm:grid-cols-4 gap-3 text-sm"
                >
                  <Input
                    type="text"
                    required
                    value={deptCode}
                    onChange={(e) => setDeptCode(e.target.value)}
                    placeholder="Mã phòng ban (VD: PB-CN)"
                    className="h-9 bg-white font-mono"
                  />
                  <Input
                    type="text"
                    required
                    value={deptName}
                    onChange={(e) => setDeptName(e.target.value)}
                    placeholder="Tên phòng ban"
                    className="h-9 bg-white"
                  />
                  <Input
                    type="text"
                    value={deptDesc}
                    onChange={(e) => setDeptDesc(e.target.value)}
                    placeholder="Mô tả chức năng..."
                    className="h-9 bg-white"
                  />
                  <Button type="submit" className="h-9 w-full">
                    <Plus className="w-4 h-4" />
                    Thêm phòng ban
                  </Button>
                </form>
              )}

              <div className="border border-stone-200 rounded-lg overflow-hidden">
                <Table>
                  <TableHeader className="bg-stone-50">
                    <TableRow>
                      <TableHead className="px-4">Mã PB</TableHead>
                      <TableHead className="px-4">Tên phòng ban</TableHead>
                      <TableHead className="px-4">Mô tả</TableHead>
                      <TableHead className="px-4 text-right">Nhân sự</TableHead>
                      <TableHead className="px-4">Trạng thái</TableHead>
                      {canManage && <TableHead className="px-4 text-right">Thao tác</TableHead>}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {departments.map((d) => (
                      <TableRow key={d.id}>
                        <TableCell className="px-4 font-mono text-xs font-semibold text-[#991B1B]">
                          {d.code}
                        </TableCell>
                        <TableCell className="px-4 font-medium text-stone-900">{d.name}</TableCell>
                        <TableCell className="px-4 text-xs text-stone-600">
                          {d.description || '—'}
                        </TableCell>
                        <TableCell className="px-4 text-right font-mono tabular-nums">
                          {d.employee_count ?? 0}
                        </TableCell>
                        <TableCell className="px-4">
                          <StatusLabel status={d.is_active ? 'Hoạt động' : 'Ngừng sử dụng'} />
                        </TableCell>
                        {canManage && (
                          <TableCell className="px-4 text-right">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                setToggleTarget({
                                  kind: 'departments',
                                  id: d.id,
                                  name: d.name,
                                  nextActive: !d.is_active,
                                  payload: { name: d.name, description: d.description },
                                })
                              }
                              className="h-7 text-xs text-stone-600 hover:text-[#991B1B]"
                            >
                              <Power className="w-3.5 h-3.5" />
                              {d.is_active ? 'Ngừng dùng' : 'Kích hoạt'}
                            </Button>
                          </TableCell>
                        )}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </TabsContent>

            <TabsContent
              value="positions"
              className={`space-y-6 mt-0 ${slideDir === 'next' ? 'animate-slide-next' : 'animate-slide-prev'}`}
            >
              {canManage && (
                <form
                  onSubmit={addPosition}
                  className="p-4 rounded-xl bg-stone-50 border border-stone-200 grid grid-cols-1 sm:grid-cols-5 gap-3 text-sm"
                >
                  <Input
                    type="text"
                    required
                    value={posCode}
                    onChange={(e) => setPosCode(e.target.value)}
                    placeholder="Mã chức vụ"
                    className="h-9 bg-white font-mono"
                  />
                  <Input
                    type="text"
                    required
                    value={posName}
                    onChange={(e) => setPosName(e.target.value)}
                    placeholder="Tên chức vụ"
                    className="h-9 bg-white"
                  />
                  <Input
                    type="text"
                    required
                    value={posJobTitle}
                    onChange={(e) => setPosJobTitle(e.target.value)}
                    placeholder="Vị trí công việc"
                    className="h-9 bg-white"
                  />
                  <Input
                    type="number"
                    min={1}
                    max={10}
                    value={posLevel}
                    onChange={(e) => setPosLevel(Number(e.target.value))}
                    placeholder="Cấp bậc"
                    className="h-9 bg-white font-mono"
                  />
                  <Button type="submit" className="h-9 w-full">
                    <Plus className="w-4 h-4" />
                    Thêm chức vụ
                  </Button>
                </form>
              )}

              <div className="border border-stone-200 rounded-lg overflow-hidden">
                <Table>
                  <TableHeader className="bg-stone-50">
                    <TableRow>
                      <TableHead className="px-4">Mã chức vụ</TableHead>
                      <TableHead className="px-4">Chức vụ</TableHead>
                      <TableHead className="px-4">Vị trí công việc</TableHead>
                      <TableHead className="px-4 text-right">Cấp bậc</TableHead>
                      <TableHead className="px-4">Trạng thái</TableHead>
                      {canManage && <TableHead className="px-4 text-right">Thao tác</TableHead>}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {positions.map((p) => (
                      <TableRow key={p.id}>
                        <TableCell className="px-4 font-mono text-xs font-semibold text-[#991B1B]">
                          {p.code}
                        </TableCell>
                        <TableCell className="px-4 font-medium text-stone-900">{p.name}</TableCell>
                        <TableCell className="px-4 text-stone-600">{p.job_title}</TableCell>
                        <TableCell className="px-4 text-right font-mono tabular-nums">
                          {p.level}
                        </TableCell>
                        <TableCell className="px-4">
                          <StatusLabel status={p.is_active ? 'Hoạt động' : 'Ngừng sử dụng'} />
                        </TableCell>
                        {canManage && (
                          <TableCell className="px-4 text-right">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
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
                              className="h-7 text-xs text-stone-600 hover:text-[#991B1B]"
                            >
                              <Power className="w-3.5 h-3.5" />
                              {p.is_active ? 'Ngừng dùng' : 'Kích hoạt'}
                            </Button>
                          </TableCell>
                        )}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </TabsContent>
          </CardContent>
        </Tabs>
      </Card>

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
