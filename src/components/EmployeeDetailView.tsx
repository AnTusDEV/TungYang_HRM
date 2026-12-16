import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  Check,
  Edit3,
  Plus,
  ShieldAlert,
  Trash2,
  UserX,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type {
  Department,
  DocumentStatus,
  EmployeeContract,
  EmployeeDependent,
  EmployeeDetail,
  EmployeeDocumentChecklist,
  EmployeeHistory,
  EmployeeInsurance,
  EmployeeNote,
  Position,
  WorkUnit,
} from '../types/hrm.ts';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { NeutralAvatar, StatusLabel } from './StatusLabel.tsx';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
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
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';

export type DetailTabKey =
  | 'personal'
  | 'work'
  | 'contract'
  | 'insurance'
  | 'dependents'
  | 'checklist';

interface EmployeeDetailResponse {
  employee: EmployeeDetail;
  contracts: EmployeeContract[];
  insurances: EmployeeInsurance[];
  dependents: EmployeeDependent[];
  checklist: EmployeeDocumentChecklist[];
  histories: EmployeeHistory[];
  notes: EmployeeNote[];
  permissions: {
    canEdit: boolean;
    canViewSensitive: boolean;
    canSoftDelete: boolean;
  };
}

interface EmployeeDetailViewProps {
  employeeId: number;
  initialTab?: DetailTabKey;
  departments: Department[];
  workUnits: WorkUnit[];
  positions: Position[];
  onBack: () => void;
  onNotify: (type: 'success' | 'error', msg: string) => void;
}

const DETAIL_TAB_ORDER: DetailTabKey[] = [
  'personal',
  'work',
  'contract',
  'insurance',
  'dependents',
  'checklist',
];

export const EmployeeDetailView: React.FC<EmployeeDetailViewProps> = ({
  employeeId,
  initialTab = 'personal',
  workUnits,
  positions,
  onBack,
  onNotify,
}) => {
  const [tab, setTab] = useState<DetailTabKey>(initialTab);
  const [slideDir, setSlideDir] = useState<'next' | 'prev'>('next');

  function handleTabChange(nextTab: DetailTabKey) {
    const prevIdx = DETAIL_TAB_ORDER.indexOf(tab);
    const nextIdx = DETAIL_TAB_ORDER.indexOf(nextTab);
    setSlideDir(nextIdx >= prevIdx ? 'next' : 'prev');
    setTab(nextTab);
  }
  const [data, setData] = useState<EmployeeDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Edit Personal / Work state
  const [editingPersonal, setEditingPersonal] = useState(false);
  const [personalForm, setPersonalForm] = useState<Partial<EmployeeDetail>>({});
  const [editingWork, setEditingWork] = useState(false);
  const [workForm, setWorkForm] = useState<Partial<EmployeeDetail>>({});
  const [saving, setSaving] = useState(false);

  // Archive confirm & Resignation confirm
  const [archiveConfirm, setArchiveConfirm] = useState(false);
  const [resignModalOpen, setResignModalOpen] = useState(false);
  const [resignDate, setResignDate] = useState(new Date().toISOString().slice(0, 10));
  const [resignReason, setResignReason] = useState('');
  const [resigning, setResigning] = useState(false);

  // Contract modal form
  const [showContractForm, setShowContractForm] = useState(false);
  const [cNumber, setCNumber] = useState('');
  const [cType, setCType] = useState('Xác định thời hạn 12 tháng');
  const [cSigned, setCSigned] = useState(new Date().toISOString().slice(0, 10));
  const [cStart, setCStart] = useState(new Date().toISOString().slice(0, 10));
  const [cEnd, setCEnd] = useState('');
  const [cStatus, setCStatus] = useState('Hiệu lực');
  const [cNotes, setCNotes] = useState('');

  // Insurance form
  const [showInsForm, setShowInsForm] = useState(false);
  const [insNumber, setInsNumber] = useState('');
  const [insStart, setInsStart] = useState('');
  const [insStatus, setInsStatus] = useState('Đang tham gia');
  const [insNotes, setInsNotes] = useState('');

  // Dependent form
  const [showDepForm, setShowDepForm] = useState(false);
  const [editingDepId, setEditingDepId] = useState<number | null>(null);
  const [depName, setDepName] = useState('');
  const [depRel, setDepRel] = useState('Con dưới 18 tuổi');
  const [depDob, setDepDob] = useState('');
  const [depIdCard, setDepIdCard] = useState('');
  const [depTaxCode, setDepTaxCode] = useState('');
  const [depPhone, setDepPhone] = useState('');
  const [depAddr, setDepAddr] = useState('');
  const [depTax, setDepTax] = useState(true);
  const [depTaxStart, setDepTaxStart] = useState('');
  const [depTaxEnd, setDepTaxEnd] = useState('');
  const [depDocStatus, setDepDocStatus] = useState('Đủ hồ sơ');
  const [depNotes, setDepNotes] = useState('');

  // Note form
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');

  // Checklist draft state
  const [checklistEdits, setChecklistEdits] = useState<
    Record<number, { status: DocumentStatus; received_date: string; confirmed_by: string; notes: string }>
  >({});
  const [savingChecklist, setSavingChecklist] = useState(false);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  async function loadDetail() {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<EmployeeDetailResponse>(`/api/employees/${employeeId}`);
      setData(res);
      setPersonalForm(res.employee);
      setWorkForm(res.employee);

      const drafts: Record<
        number,
        { status: DocumentStatus; received_date: string; confirmed_by: string; notes: string }
      > = {};
      for (const item of res.checklist) {
        drafts[item.id] = {
          status: item.status,
          received_date: item.received_date || '',
          confirmed_by: item.confirmed_by || '',
          notes: item.notes || '',
        };
      }
      setChecklistEdits(drafts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải hồ sơ nhân viên.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadDetail();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [employeeId]);

  const activeWorkUnits = useMemo(
    () => workUnits.filter((w) => w.is_active || w.id === workForm.work_unit_id),
    [workUnits, workForm.work_unit_id],
  );

  if (loading) {
    return (
      <Card>
        <CardContent className="p-8 space-y-4">
          <Skeleton className="h-12 w-1/3" />
          <Skeleton className="h-64 w-full" />
        </CardContent>
      </Card>
    );
  }

  if (error || !data) {
    return (
      <Card className="border-rose-200">
        <CardContent className="p-6 text-center space-y-3">
          <p className="text-sm text-[#991B1B]">{error || 'Không tìm thấy nhân viên.'}</p>
          <Button type="button" onClick={onBack}>
            <ArrowLeft className="w-4 h-4" />
            Quay lại danh sách
          </Button>
        </CardContent>
      </Card>
    );
  }

  const { employee: emp, permissions } = data;
  const expiringContract = data.contracts.find(
    (c) =>
      (c.status === 'Hiệu lực' || c.status === 'Sắp hết hạn') &&
      c.days_remaining !== null &&
      c.days_remaining !== undefined &&
      c.days_remaining >= 0 &&
      c.days_remaining <= 30,
  );

  async function savePersonal(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch(`/api/employees/${emp.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          full_name: personalForm.full_name,
          gender: personalForm.gender,
          date_of_birth: personalForm.date_of_birth,
          place_of_birth: personalForm.place_of_birth,
          nationality: personalForm.nationality,
          ethnicity: personalForm.ethnicity,
          hometown: personalForm.hometown,
          education_level: personalForm.education_level,
          professional_level: personalForm.professional_level,
          major: personalForm.major,
          school_name: personalForm.school_name,
          id_card_number: personalForm.id_card_number,
          id_card_issue_date: personalForm.id_card_issue_date,
          id_card_issue_place: personalForm.id_card_issue_place,
          permanent_address: personalForm.permanent_address,
          current_address: personalForm.current_address,
          phone: personalForm.phone,
          email: personalForm.email,
          marital_status: personalForm.marital_status,
        }),
      });
      setEditingPersonal(false);
      onNotify('success', 'Đã cập nhật thông tin cá nhân.');
      await loadDetail();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Cập nhật thất bại.');
    } finally {
      setSaving(false);
    }
  }

  async function saveWork(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch(`/api/employees/${emp.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          hire_date: workForm.hire_date,
          department_id: Number(workForm.department_id),
          work_unit_id: Number(workForm.work_unit_id),
          position_id: Number(workForm.position_id),
          job_position: workForm.job_position,
          direct_manager_name: workForm.direct_manager_name,
          employee_type: workForm.employee_type,
          work_status: workForm.work_status,
          probation_end_date: workForm.probation_end_date || null,
          termination_date: workForm.termination_date || null,
          termination_reason: workForm.termination_reason || null,
        }),
      });
      setEditingWork(false);
      onNotify('success', 'Đã cập nhật thông tin công việc và ghi nhận lịch sử.');
      await loadDetail();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Cập nhật thất bại.');
    } finally {
      setSaving(false);
    }
  }

  async function handleArchive() {
    try {
      await apiFetch(`/api/employees/${emp.id}`, { method: 'DELETE' });
      onNotify('success', `Đã lưu trữ hồ sơ nhân viên ${emp.employee_code}.`);
      onBack();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Không thể lưu trữ hồ sơ.');
    }
  }

  async function confirmResignation(e: React.FormEvent) {
    e.preventDefault();
    if (!resignDate) {
      onNotify('error', 'Vui lòng chọn ngày nghỉ việc.');
      return;
    }
    setResigning(true);
    try {
      await apiFetch(`/api/employees/${emp.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          work_status: 'Nghỉ việc',
          termination_date: resignDate,
          termination_reason: resignReason.trim() || null,
        }),
      });
      setResignModalOpen(false);
      setEditingWork(false);
      onNotify('success', `Đã xác nhận nghỉ việc cho nhân viên ${emp.employee_code}.`);
      await loadDetail();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Không thể xác nhận nghỉ việc.');
    } finally {
      setResigning(false);
    }
  }

  async function addContract(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch(`/api/employees/${emp.id}/contracts`, {
        method: 'POST',
        body: JSON.stringify({
          contract_number: cNumber,
          contract_type: cType,
          signed_date: cSigned,
          start_date: cStart,
          end_date: cEnd || null,
          status: cStatus,
          notes: cNotes || null,
        }),
      });
      setShowContractForm(false);
      setCNumber('');
      setCNotes('');
      onNotify('success', 'Đã thêm hợp đồng mới.');
      await loadDetail();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Không thể thêm hợp đồng.');
    }
  }

  async function updateContractStatus(contract: EmployeeContract, nextStatus: string) {
    try {
      await apiFetch(`/api/contracts/${contract.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          contract_type: contract.contract_type,
          signed_date: contract.signed_date,
          start_date: contract.start_date,
          end_date: contract.end_date,
          status: nextStatus,
          notes: contract.notes,
        }),
      });
      onNotify('success', `Đã cập nhật trạng thái hợp đồng ${contract.contract_number}.`);
      await loadDetail();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Cập nhật thất bại.');
    }
  }

  async function addInsurance(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch(`/api/employees/${emp.id}/insurances`, {
        method: 'POST',
        body: JSON.stringify({
          social_insurance_number: insNumber,
          start_date: insStart || null,
          status: insStatus,
          notes: insNotes || null,
        }),
      });
      setShowInsForm(false);
      setInsNumber('');
      setInsNotes('');
      onNotify('success', 'Đã lưu thông tin bảo hiểm xã hội.');
      await loadDetail();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Lưu BHXH thất bại.');
    }
  }

  function addYearsIso(iso: string, years: number): string {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    if (!m) return '';
    const targetYear = Number(m[1]) + years;
    const month = Number(m[2]);
    const day = Number(m[3]);
    const maxDay = new Date(Date.UTC(targetYear, month, 0)).getUTCDate();
    const safeDay = String(Math.min(day, maxDay)).padStart(2, '0');
    return `${targetYear}-${m[2]}-${safeDay}`;
  }

  function applyDependentAutoRule(
    nextRel: string,
    nextDob: string,
    nextStart: string,
    source: 'rel' | 'dob' | 'start',
  ) {
    const relLower = nextRel.toLowerCase();
    const isUnder18 = relLower.includes('dưới 18');
    const isCollege =
      relLower.includes('đh') || relLower.includes('cđ') || relLower.includes('đại học');

    if (isUnder18) {
      if (nextDob) {
        if (source === 'dob' || source === 'rel') {
          setDepTaxStart(nextDob);
        }
        setDepTaxEnd(addYearsIso(nextDob, 18));
      } else if (source === 'rel') {
        setDepTaxEnd('');
      }
      setDepNotes((prev) =>
        !prev || prev === 'Tự cộng 4 năm ĐH' || prev === 'Tự tính 18 tuổi'
          ? 'Tự tính 18 tuổi'
          : prev,
      );
      return;
    }

    if (isCollege) {
      let effectiveStart = nextStart;
      if (nextDob && (source === 'dob' || source === 'rel')) {
        effectiveStart = addYearsIso(nextDob, 18);
        setDepTaxStart(effectiveStart);
      }
      if (effectiveStart) {
        setDepTaxEnd(addYearsIso(effectiveStart, 4));
      } else if (source === 'start' || source === 'rel') {
        setDepTaxEnd('');
      }
      setDepNotes((prev) =>
        !prev || prev === 'Tự tính 18 tuổi' || prev === 'Tự cộng 4 năm ĐH'
          ? 'Tự cộng 4 năm ĐH'
          : prev,
      );
      return;
    }

    setDepNotes((prev) =>
      prev === 'Tự tính 18 tuổi' || prev === 'Tự cộng 4 năm ĐH' ? '' : prev,
    );
  }

  function resetDepForm() {
    setEditingDepId(null);
    setDepName('');
    setDepRel('Con dưới 18 tuổi');
    setDepDob('');
    setDepIdCard('');
    setDepTaxCode('');
    setDepPhone('');
    setDepAddr('');
    setDepTax(true);
    setDepTaxStart('');
    setDepTaxEnd('');
    setDepDocStatus('Đủ hồ sơ');
    setDepNotes('');
  }

  function startEditDependent(d: EmployeeDependent) {
    setEditingDepId(d.id);
    setDepName(d.full_name || '');
    setDepRel(d.relationship || 'Con dưới 18 tuổi');
    setDepDob(d.date_of_birth || '');
    setDepIdCard(d.id_card_number || '');
    setDepTaxCode(d.tax_code || '');
    setDepPhone(d.phone || '');
    setDepAddr(d.address || '');
    setDepTax(Boolean(d.is_tax_dependent));
    setDepTaxStart(d.tax_deduction_start || '');
    setDepTaxEnd(d.tax_deduction_end || '');
    setDepDocStatus(d.document_status || 'Đủ hồ sơ');
    setDepNotes(d.notes || '');
    setShowDepForm(true);
  }

  async function saveDependent(e: React.FormEvent) {
    e.preventDefault();
    try {
      const payload = {
        full_name: depName,
        relationship: depRel,
        date_of_birth: depDob || null,
        id_card_number: depIdCard || null,
        tax_code: depTaxCode || null,
        phone: depPhone || null,
        address: depAddr || null,
        is_tax_dependent: depTax,
        tax_deduction_start: depTaxStart || null,
        tax_deduction_end: depTaxEnd || null,
        document_status: depDocStatus || 'Đủ hồ sơ',
        notes: depNotes || null,
      };
      if (editingDepId) {
        await apiFetch(`/api/dependents/${editingDepId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onNotify('success', 'Đã cập nhật người phụ thuộc giảm trừ gia cảnh.');
      } else {
        await apiFetch(`/api/employees/${emp.id}/dependents`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onNotify('success', 'Đã thêm người phụ thuộc giảm trừ gia cảnh.');
      }
      setShowDepForm(false);
      resetDepForm();
      await loadDetail();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Lưu người phụ thuộc thất bại.');
    }
  }

  async function removeDependent(id: number) {
    try {
      await apiFetch(`/api/dependents/${id}`, { method: 'DELETE' });
      onNotify('success', 'Đã xóa người phụ thuộc.');
      await loadDetail();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Xóa thất bại.');
    }
  }

  const hasChecklistChanges = (data?.checklist ?? []).some((item) => {
    const draft = checklistEdits[item.id];
    if (!draft) return false;
    return (
      draft.status !== item.status ||
      (draft.received_date || '') !== (item.received_date || '') ||
      (draft.confirmed_by || '') !== (item.confirmed_by || '') ||
      (draft.notes || '') !== (item.notes || '')
    );
  });

  function resetChecklistDrafts() {
    if (!data) return;
    const drafts: Record<
      number,
      { status: DocumentStatus; received_date: string; confirmed_by: string; notes: string }
    > = {};
    for (const item of data.checklist) {
      drafts[item.id] = {
        status: item.status,
        received_date: item.received_date || '',
        confirmed_by: item.confirmed_by || '',
        notes: item.notes || '',
      };
    }
    setChecklistEdits(drafts);
  }

  async function saveAllChecklist() {
    if (!data) return;
    setSavingChecklist(true);
    try {
      const items = data.checklist.map((item) => {
        const draft = checklistEdits[item.id];
        return {
          id: item.id,
          status: draft?.status || item.status,
          received_date: draft?.received_date || null,
          confirmed_by: draft?.confirmed_by || null,
          notes: draft?.notes || null,
        };
      });
      await apiFetch(`/api/employees/${emp.id}/checklist`, {
        method: 'PUT',
        body: JSON.stringify({ items }),
      });
      onNotify('success', 'Đã lưu tất cả thay đổi hồ sơ giấy.');
      await loadDetail();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Cập nhật hồ sơ giấy thất bại.');
    } finally {
      setSavingChecklist(false);
    }
  }

  async function addNote(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch(`/api/employees/${emp.id}/notes`, {
        method: 'POST',
        body: JSON.stringify({ title: noteTitle, content: noteContent, note_type: 'HCNS' }),
      });
      setNoteTitle('');
      setNoteContent('');
      onNotify('success', 'Đã thêm ghi chú hồ sơ.');
      await loadDetail();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Thêm ghi chú thất bại.');
    }
  }

  const tabs: { key: DetailTabKey; label: string }[] = [
    { key: 'personal', label: 'Thông tin cá nhân' },
    { key: 'work', label: 'Thông tin công việc' },
    { key: 'contract', label: 'Hợp đồng' },
    { key: 'insurance', label: 'Bảo hiểm' },
    { key: 'dependents', label: 'Người phụ thuộc' },
    { key: 'checklist', label: 'Theo dõi hồ sơ giấy' },
  ];

  const missingCount = data.checklist.filter(
    (c) => c.status === 'Chưa nhận' || c.status === 'Cần bổ sung',
  ).length;

  const selectedWorkUnitLabel =
    activeWorkUnits.find((w) => w.id === workForm.work_unit_id)?.name || 'Chọn bộ phận';
  const selectedPositionLabel =
    positions.find((p) => p.id === workForm.position_id)?.name || 'Chọn chức vụ';

  const baseRelOptions = ['Con dưới 18 tuổi', 'Con đang học ĐH/CĐ', 'Vợ/Chồng', 'Cha/Mẹ', 'Khác'];

  return (
    <div className="space-y-6">
      {/* Top Back & Profile Header */}
      <Card>
        <CardContent className="p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-stone-100">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onBack}
              className="text-stone-600 hover:text-[#991B1B] -ml-2"
            >
              <ArrowLeft className="w-4 h-4" />
              Danh sách nhân viên
            </Button>
            <div className="flex items-center gap-2">
              {permissions.canEdit && emp.work_status !== 'Nghỉ việc' && (
                <Button
                  type="button"
                  variant="gold"
                  size="sm"
                  onClick={() => {
                    setResignDate(emp.termination_date || new Date().toISOString().slice(0, 10));
                    setResignReason(emp.termination_reason || '');
                    setResignModalOpen(true);
                  }}
                >
                  <UserX className="w-3.5 h-3.5" />
                  Xác nhận nghỉ việc
                </Button>
              )}
              {permissions.canSoftDelete && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setArchiveConfirm(true)}
                  className="text-[#991B1B] border-[#991B1B]/30 hover:bg-red-50"
                >
                  <Archive className="w-3.5 h-3.5" />
                  Lưu trữ hồ sơ
                </Button>
              )}
            </div>
          </div>

          <div className="pt-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <NeutralAvatar name={emp.full_name} size="lg" />
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-mono text-sm font-semibold text-[#991B1B]">
                    {emp.employee_code}
                  </span>
                  <span aria-hidden="true" className="text-stone-300">
                    ·
                  </span>
                  <h2 className="text-xl font-bold text-stone-900">{emp.full_name}</h2>
                  <span aria-hidden="true" className="text-stone-300">
                    ·
                  </span>
                  <StatusLabel status={emp.work_status} />
                </div>
                <p className="text-sm text-stone-600 mt-1">
                  {emp.work_unit_name} · {emp.position_name}
                  {emp.job_position ? ` (${emp.job_position})` : ''}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-6 text-xs text-stone-600">
              <div>
                <div className="text-stone-400">Ngày vào làm</div>
                <div className="font-mono font-semibold text-stone-900 mt-0.5">{emp.hire_date}</div>
              </div>
              <div>
                <div className="text-stone-400">Thâm niên (tự tính)</div>
                <div className="font-semibold text-[#991B1B] mt-0.5">
                  {emp.tenure_label || '—'}
                </div>
              </div>
              <div>
                <div className="text-stone-400">Điện thoại</div>
                <div className="font-mono font-semibold text-stone-900 mt-0.5">{emp.phone}</div>
              </div>
              <div>
                <div className="text-stone-400">Hồ sơ giấy thiếu</div>
                <div
                  className={`font-mono font-semibold mt-0.5 ${
                    missingCount > 0 ? 'text-[#B45309]' : 'text-emerald-700'
                  }`}
                >
                  {missingCount} / {data.checklist.length}
                </div>
              </div>
            </div>
          </div>

          {expiringContract && (
            <div className="mt-4 p-3 rounded-lg bg-[#FEF3C7] border border-[#F4B400]/60 flex items-center justify-between gap-3 text-xs text-[#78350F]">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-[#B45309] shrink-0" />
                <span>
                  Cảnh báo: Hợp đồng <strong>{expiringContract.contract_number}</strong> (
                  {expiringContract.contract_type}) sẽ hết hạn vào ngày{' '}
                  <strong className="font-mono">{expiringContract.end_date}</strong> (còn{' '}
                  {expiringContract.days_remaining} ngày).
                </span>
              </div>
              <Button
                type="button"
                variant="link"
                size="xs"
                onClick={() => handleTabChange('contract')}
                className="font-semibold text-[#991B1B] whitespace-nowrap"
              >
                Xem hợp đồng
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 6 Tabs Navigation */}
      <Card className="overflow-hidden py-0 gap-0">
        <Tabs
          value={tab}
          onValueChange={(v) => handleTabChange(v as DetailTabKey)}
          className="gap-0"
        >
          <div className="border-b border-stone-200 px-5 pt-2 pb-1 bg-stone-50/50">
            <TabsList
              variant="line"
              className="h-auto min-h-12 w-full flex-wrap justify-start gap-2 bg-transparent p-0"
            >
              {tabs.map((t) => (
                <TabsTrigger
                  key={t.key}
                  value={t.key}
                  className="flex-none h-11 px-4 py-3 text-sm font-medium rounded-none whitespace-nowrap data-active:text-[#991B1B] after:bg-[#991B1B] after:bottom-0"
                >
                  {t.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>

          <CardContent className="p-6 overflow-x-hidden">
            {/* TAB 1: THÔNG TIN CÁ NHÂN */}
            <TabsContent
              value="personal"
              className={`mt-0 ${slideDir === 'next' ? 'animate-slide-next' : 'animate-slide-prev'}`}
            >
              <form onSubmit={savePersonal} className="space-y-6">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-semibold text-stone-900">Thông tin cá nhân</h3>
                    {emp.sensitive_redacted && (
                      <p className="text-xs text-[#B45309] mt-0.5">
                        Dữ liệu CCCD và địa chỉ chi tiết được ẩn theo phân quyền hiện tại.
                      </p>
                    )}
                  </div>
                  {permissions.canEdit && !editingPersonal && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setEditingPersonal(true)}
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Chỉnh sửa
                    </Button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 text-sm">
                  <Field label="Mã nhân viên" value={emp.employee_code} mono />
                  <Field
                    label="Họ và tên"
                    value={editingPersonal ? personalForm.full_name || '' : emp.full_name}
                    editing={editingPersonal}
                    onChange={(v) => setPersonalForm({ ...personalForm, full_name: v })}
                  />
                  <SelectField
                    label="Giới tính"
                    value={editingPersonal ? personalForm.gender || 'Nam' : emp.gender}
                    options={['Nam', 'Nữ', 'Khác']}
                    editing={editingPersonal}
                    onChange={(v) =>
                      setPersonalForm({ ...personalForm, gender: v as 'Nam' | 'Nữ' | 'Khác' })
                    }
                  />
                  <Field
                    label="Ngày sinh"
                    type="date"
                    mono
                    value={editingPersonal ? personalForm.date_of_birth || '' : emp.date_of_birth}
                    editing={editingPersonal}
                    onChange={(v) => setPersonalForm({ ...personalForm, date_of_birth: v })}
                  />
                  <Field
                    label="Nơi sinh"
                    value={
                      editingPersonal ? personalForm.place_of_birth || '' : emp.place_of_birth || '—'
                    }
                    editing={editingPersonal}
                    onChange={(v) => setPersonalForm({ ...personalForm, place_of_birth: v })}
                  />
                  <Field
                    label="Quốc tịch"
                    value={editingPersonal ? personalForm.nationality || '' : emp.nationality}
                    editing={editingPersonal}
                    onChange={(v) => setPersonalForm({ ...personalForm, nationality: v })}
                  />
                  <Field
                    label="Dân tộc"
                    value={editingPersonal ? personalForm.ethnicity || '' : emp.ethnicity || '—'}
                    editing={editingPersonal}
                    onChange={(v) => setPersonalForm({ ...personalForm, ethnicity: v })}
                  />
                  <Field
                    label="Quê quán"
                    value={editingPersonal ? personalForm.hometown || '' : emp.hometown || '—'}
                    editing={editingPersonal}
                    onChange={(v) => setPersonalForm({ ...personalForm, hometown: v })}
                  />
                  <Field
                    label="Trình độ văn hóa"
                    value={
                      editingPersonal
                        ? personalForm.education_level || ''
                        : emp.education_level || '—'
                    }
                    editing={editingPersonal}
                    onChange={(v) => setPersonalForm({ ...personalForm, education_level: v })}
                  />
                  <Field
                    label="Trình độ chuyên môn"
                    value={
                      editingPersonal
                        ? personalForm.professional_level || ''
                        : emp.professional_level || '—'
                    }
                    editing={editingPersonal}
                    onChange={(v) => setPersonalForm({ ...personalForm, professional_level: v })}
                  />
                  <Field
                    label="Chuyên ngành"
                    value={editingPersonal ? personalForm.major || '' : emp.major || '—'}
                    editing={editingPersonal}
                    onChange={(v) => setPersonalForm({ ...personalForm, major: v })}
                  />
                  <Field
                    label="Tên trường"
                    value={editingPersonal ? personalForm.school_name || '' : emp.school_name || '—'}
                    editing={editingPersonal}
                    onChange={(v) => setPersonalForm({ ...personalForm, school_name: v })}
                  />
                  <Field
                    label="Số CCCD"
                    mono
                    value={editingPersonal ? personalForm.id_card_number || '' : emp.id_card_number}
                    editing={editingPersonal}
                    onChange={(v) => setPersonalForm({ ...personalForm, id_card_number: v })}
                  />
                  <Field
                    label="Ngày cấp CCCD"
                    type="date"
                    mono
                    value={
                      editingPersonal
                        ? personalForm.id_card_issue_date || ''
                        : emp.id_card_issue_date || '—'
                    }
                    editing={editingPersonal}
                    onChange={(v) => setPersonalForm({ ...personalForm, id_card_issue_date: v })}
                  />
                  <Field
                    label="Nơi cấp CCCD"
                    value={
                      editingPersonal
                        ? personalForm.id_card_issue_place || ''
                        : emp.id_card_issue_place || '—'
                    }
                    editing={editingPersonal}
                    onChange={(v) => setPersonalForm({ ...personalForm, id_card_issue_place: v })}
                  />
                  <Field
                    label="Số điện thoại"
                    mono
                    value={editingPersonal ? personalForm.phone || '' : emp.phone}
                    editing={editingPersonal}
                    onChange={(v) => setPersonalForm({ ...personalForm, phone: v })}
                  />
                  <Field
                    label="Email"
                    value={editingPersonal ? personalForm.email || '' : emp.email || '—'}
                    editing={editingPersonal}
                    onChange={(v) => setPersonalForm({ ...personalForm, email: v })}
                  />
                  <SelectField
                    label="Tình trạng hôn nhân"
                    value={
                      editingPersonal
                        ? personalForm.marital_status || 'Độc thân'
                        : emp.marital_status || '—'
                    }
                    options={['Độc thân', 'Đã kết hôn', 'Ly hôn']}
                    editing={editingPersonal}
                    onChange={(v) => setPersonalForm({ ...personalForm, marital_status: v })}
                  />
                  <div className="sm:col-span-2 lg:col-span-3 grid grid-cols-1 sm:grid-cols-2 gap-5">
                    <Field
                      label="Địa chỉ thường trú"
                      value={
                        editingPersonal
                          ? personalForm.permanent_address || ''
                          : emp.permanent_address || '—'
                      }
                      editing={editingPersonal}
                      onChange={(v) => setPersonalForm({ ...personalForm, permanent_address: v })}
                    />
                    <Field
                      label="Địa chỉ hiện tại"
                      value={
                        editingPersonal
                          ? personalForm.current_address || ''
                          : emp.current_address || '—'
                      }
                      editing={editingPersonal}
                      onChange={(v) => setPersonalForm({ ...personalForm, current_address: v })}
                    />
                  </div>
                </div>

                {editingPersonal && (
                  <div className="flex items-center justify-end gap-3 pt-4 border-t border-stone-200">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setEditingPersonal(false);
                        setPersonalForm(emp);
                      }}
                    >
                      Hủy
                    </Button>
                    <Button type="submit" disabled={saving}>
                      {saving ? 'Đang lưu...' : 'Lưu thay đổi'}
                    </Button>
                  </div>
                )}
              </form>
            </TabsContent>

            {/* TAB 2: THÔNG TIN CÔNG VIỆC + LỊCH SỬ CÔNG TÁC + GHI CHÚ */}
            <TabsContent
              value="work"
              className={`mt-0 space-y-8 ${slideDir === 'next' ? 'animate-slide-next' : 'animate-slide-prev'}`}
            >
              <form onSubmit={saveWork} className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-semibold text-stone-900">Thông tin công việc</h3>
                  <div className="flex flex-wrap items-center gap-2">
                    {permissions.canEdit && emp.work_status !== 'Nghỉ việc' && (
                      <Button
                        type="button"
                        variant="gold"
                        size="sm"
                        onClick={() => {
                          setResignDate(
                            emp.termination_date || new Date().toISOString().slice(0, 10),
                          );
                          setResignReason(emp.termination_reason || '');
                          setResignModalOpen(true);
                        }}
                      >
                        <UserX className="w-3.5 h-3.5" />
                        Xác nhận nghỉ việc
                      </Button>
                    )}
                    {permissions.canEdit && !editingWork && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setEditingWork(true)}
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Cập nhật công việc / Điều chuyển
                      </Button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 text-sm">
                  <Field
                    label="Ngày vào làm"
                    type="date"
                    mono
                    value={editingWork ? workForm.hire_date || '' : emp.hire_date}
                    editing={editingWork}
                    onChange={(v) => setWorkForm({ ...workForm, hire_date: v })}
                  />
                  <Field
                    label="Thâm niên (tự động tính đến hiện tại)"
                    value={emp.tenure_label || '—'}
                  />

                  <div>
                    <div className="text-xs font-medium text-stone-500 mb-1">Bộ phận</div>
                    {editingWork ? (
                      <Select
                        value={String(workForm.work_unit_id || '')}
                        onValueChange={(val) => {
                          if (!val) return;
                          const nextUnitId = Number(val);
                          const nextUnit = workUnits.find((w) => w.id === nextUnitId);
                          setWorkForm({
                            ...workForm,
                            work_unit_id: nextUnitId,
                            department_id: nextUnit?.department_id ?? workForm.department_id,
                          });
                        }}
                      >
                        <SelectTrigger className="w-full h-9 bg-white">
                          <SelectValue>{selectedWorkUnitLabel}</SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {activeWorkUnits.map((u) => (
                            <SelectItem key={u.id} value={String(u.id)}>
                              {u.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <div className="font-medium text-stone-900">{emp.work_unit_name}</div>
                    )}
                  </div>

                  <div>
                    <div className="text-xs font-medium text-stone-500 mb-1">Chức vụ</div>
                    {editingWork ? (
                      <Select
                        value={String(workForm.position_id || '')}
                        onValueChange={(val) =>
                          val && setWorkForm({ ...workForm, position_id: Number(val) })
                        }
                      >
                        <SelectTrigger className="w-full h-9 bg-white">
                          <SelectValue>{selectedPositionLabel}</SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {positions
                            .filter((p) => p.is_active)
                            .map((p) => (
                              <SelectItem key={p.id} value={String(p.id)}>
                                {p.name}
                              </SelectItem>
                            ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <div className="font-medium text-stone-900">{emp.position_name}</div>
                    )}
                  </div>

                  <Field
                    label="Vị trí công việc"
                    value={editingWork ? workForm.job_position || '' : emp.job_position || '—'}
                    editing={editingWork}
                    onChange={(v) => setWorkForm({ ...workForm, job_position: v })}
                  />
                  <Field
                    label="Quản lý trực tiếp"
                    value={
                      editingWork
                        ? workForm.direct_manager_name || ''
                        : emp.direct_manager_name || '—'
                    }
                    editing={editingWork}
                    onChange={(v) => setWorkForm({ ...workForm, direct_manager_name: v })}
                  />
                  <SelectField
                    label="Loại nhân viên"
                    value={editingWork ? workForm.employee_type || 'Chính thức' : emp.employee_type}
                    options={['Chính thức', 'Thử việc', 'Thời vụ', 'Hợp tác']}
                    editing={editingWork}
                    onChange={(v) => setWorkForm({ ...workForm, employee_type: v })}
                  />
                  <SelectField
                    label="Trạng thái làm việc"
                    value={editingWork ? workForm.work_status || 'Đang làm việc' : emp.work_status}
                    options={['Đang làm việc', 'Thử việc', 'Tạm nghỉ', 'Nghỉ việc']}
                    editing={editingWork}
                    onChange={(v) =>
                      setWorkForm({
                        ...workForm,
                        work_status: v as EmployeeDetail['work_status'],
                      })
                    }
                  />
                  <Field
                    label="Ngày hết hạn thử việc"
                    type="date"
                    mono
                    value={
                      editingWork
                        ? workForm.probation_end_date || ''
                        : emp.probation_end_date || '—'
                    }
                    editing={editingWork}
                    onChange={(v) => setWorkForm({ ...workForm, probation_end_date: v })}
                  />
                  <div>
                    <Field
                      label="Ngày nghỉ việc"
                      type="date"
                      mono
                      value={
                        editingWork ? workForm.termination_date || '' : emp.termination_date || '—'
                      }
                      editing={editingWork}
                      onChange={(v) =>
                        setWorkForm((prev) => ({
                          ...prev,
                          termination_date: v,
                          work_status: v ? 'Nghỉ việc' : prev.work_status,
                        }))
                      }
                    />
                    {editingWork && (
                      <p className="text-[11px] text-stone-500 mt-1">
                        Nhập ngày nghỉ việc sẽ tự động chuyển trạng thái sang &quot;Nghỉ việc&quot;.
                      </p>
                    )}
                  </div>
                  <div className="sm:col-span-2">
                    <Field
                      label="Lý do nghỉ việc"
                      value={
                        editingWork
                          ? workForm.termination_reason || ''
                          : emp.termination_reason || '—'
                      }
                      editing={editingWork}
                      onChange={(v) => setWorkForm({ ...workForm, termination_reason: v })}
                    />
                  </div>
                </div>

                {editingWork && (
                  <div className="flex items-center justify-end gap-3 pt-4 border-t border-stone-200">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setEditingWork(false);
                        setWorkForm(emp);
                      }}
                    >
                      Hủy
                    </Button>
                    <Button type="submit" disabled={saving}>
                      {saving ? 'Đang lưu...' : 'Lưu thông tin công việc'}
                    </Button>
                  </div>
                )}
              </form>

              {/* Lịch sử công tác */}
              <div className="pt-6 border-t border-stone-200">
                <h4 className="text-sm font-semibold text-stone-900 mb-3">
                  Lịch sử công tác &amp; điều chuyển
                </h4>
                <div className="border border-stone-200 rounded-lg overflow-hidden">
                  <Table>
                    <TableHeader className="bg-stone-50">
                      <TableRow>
                        <TableHead className="px-3 text-xs">Ngày hiệu lực</TableHead>
                        <TableHead className="px-3 text-xs">Loại thay đổi</TableHead>
                        <TableHead className="px-3 text-xs">Từ bộ phận</TableHead>
                        <TableHead className="px-3 text-xs">Đến bộ phận</TableHead>
                        <TableHead className="px-3 text-xs">Mô tả</TableHead>
                        <TableHead className="px-3 text-xs">Người thực hiện</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.histories.map((h) => (
                        <TableRow key={h.id}>
                          <TableCell className="px-3 font-mono text-xs">{h.effective_date}</TableCell>
                          <TableCell className="px-3 text-xs font-medium text-stone-900">
                            {h.change_type}
                          </TableCell>
                          <TableCell className="px-3 text-xs text-stone-500">
                            {h.from_work_unit || h.from_department || '—'}
                          </TableCell>
                          <TableCell className="px-3 text-xs text-stone-800">
                            {h.to_work_unit || h.to_department || '—'}
                          </TableCell>
                          <TableCell className="px-3 text-xs text-stone-600 whitespace-normal">
                            {h.description || '—'}
                          </TableCell>
                          <TableCell className="px-3 text-xs text-stone-500">
                            {h.created_by || '—'}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>

              {/* Ghi chú HCNS */}
              <div className="pt-6 border-t border-stone-200">
                <h4 className="text-sm font-semibold text-stone-900 mb-3">Ghi chú hồ sơ HCNS</h4>
                {permissions.canEdit && (
                  <form onSubmit={addNote} className="mb-4 flex flex-col sm:flex-row gap-2.5">
                    <Input
                      type="text"
                      required
                      value={noteTitle}
                      onChange={(e) => setNoteTitle(e.target.value)}
                      placeholder="Tiêu đề ghi chú..."
                      className="sm:w-60 h-9"
                    />
                    <Input
                      type="text"
                      required
                      value={noteContent}
                      onChange={(e) => setNoteContent(e.target.value)}
                      placeholder="Nội dung ghi chú nội bộ..."
                      className="flex-1 h-9"
                    />
                    <Button type="submit" variant="secondary" className="h-9 whitespace-nowrap">
                      Thêm ghi chú
                    </Button>
                  </form>
                )}
                {data.notes.length === 0 ? (
                  <p className="text-xs text-stone-500">Chưa có ghi chú nào cho hồ sơ này.</p>
                ) : (
                  <div className="space-y-2">
                    {data.notes.map((n) => (
                      <div
                        key={n.id}
                        className="p-3 rounded-lg bg-stone-50 border border-stone-200 text-xs"
                      >
                        <div className="flex items-center justify-between font-semibold text-stone-900">
                          <span>{n.title}</span>
                          <span className="font-mono text-stone-400">{n.created_at.slice(0, 10)}</span>
                        </div>
                        <p className="text-stone-600 mt-1">{n.content}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </TabsContent>

            {/* TAB 3: HỢP ĐỒNG */}
            <TabsContent
              value="contract"
              className={`mt-0 space-y-4 ${slideDir === 'next' ? 'animate-slide-next' : 'animate-slide-prev'}`}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-stone-900">Quản lý hợp đồng lao động</h3>
                {permissions.canEdit && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setShowContractForm((v) => !v)}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Thêm hợp đồng
                  </Button>
                )}
              </div>

              {showContractForm && (
                <form
                  onSubmit={addContract}
                  className="p-4 rounded-xl bg-stone-50 border border-stone-200 grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm"
                >
                  <Input
                    type="text"
                    required
                    value={cNumber}
                    onChange={(e) => setCNumber(e.target.value)}
                    placeholder="Số hợp đồng (VD: HD-TY-0025)"
                    className="h-9 bg-white font-mono"
                  />
                  <Select value={cType} onValueChange={(v) => v && setCType(v)}>
                    <SelectTrigger className="w-full h-9 bg-white">
                      <SelectValue>{cType}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Hợp đồng thử việc">Hợp đồng thử việc</SelectItem>
                      <SelectItem value="Xác định thời hạn 12 tháng">
                        Xác định thời hạn 12 tháng
                      </SelectItem>
                      <SelectItem value="Xác định thời hạn 24 tháng">
                        Xác định thời hạn 24 tháng
                      </SelectItem>
                      <SelectItem value="Xác định thời hạn 36 tháng">
                        Xác định thời hạn 36 tháng
                      </SelectItem>
                      <SelectItem value="Không xác định thời hạn">
                        Không xác định thời hạn
                      </SelectItem>
                    </SelectContent>
                  </Select>
                  <Select value={cStatus} onValueChange={(v) => v && setCStatus(v)}>
                    <SelectTrigger className="w-full h-9 bg-white">
                      <SelectValue>{cStatus}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Hiệu lực">Hiệu lực</SelectItem>
                      <SelectItem value="Sắp hết hạn">Sắp hết hạn</SelectItem>
                      <SelectItem value="Hết hạn">Hết hạn</SelectItem>
                      <SelectItem value="Đã thanh lý">Đã thanh lý</SelectItem>
                    </SelectContent>
                  </Select>
                  <div>
                    <Label className="block text-xs text-stone-500 mb-1">Ngày ký *</Label>
                    <Input
                      type="date"
                      required
                      value={cSigned}
                      onChange={(e) => setCSigned(e.target.value)}
                      className="h-9 bg-white font-mono"
                    />
                  </div>
                  <div>
                    <Label className="block text-xs text-stone-500 mb-1">Ngày bắt đầu *</Label>
                    <Input
                      type="date"
                      required
                      value={cStart}
                      onChange={(e) => setCStart(e.target.value)}
                      className="h-9 bg-white font-mono"
                    />
                  </div>
                  <div>
                    <Label className="block text-xs text-stone-500 mb-1">Ngày kết thúc</Label>
                    <Input
                      type="date"
                      value={cEnd}
                      onChange={(e) => setCEnd(e.target.value)}
                      className="h-9 bg-white font-mono"
                    />
                  </div>
                  <Input
                    type="text"
                    value={cNotes}
                    onChange={(e) => setCNotes(e.target.value)}
                    placeholder="Ghi chú hợp đồng..."
                    className="sm:col-span-2 h-9 bg-white"
                  />
                  <Button type="submit" className="h-9">
                    Lưu hợp đồng
                  </Button>
                </form>
              )}

              <div className="border border-stone-200 rounded-lg overflow-hidden">
                <Table>
                  <TableHeader className="bg-stone-50">
                    <TableRow>
                      <TableHead className="px-4">Số hợp đồng</TableHead>
                      <TableHead className="px-4">Loại hợp đồng</TableHead>
                      <TableHead className="px-4">Ngày ký</TableHead>
                      <TableHead className="px-4">Hiệu lực</TableHead>
                      <TableHead className="px-4">Trạng thái</TableHead>
                      <TableHead className="px-4">Ghi chú</TableHead>
                      {permissions.canEdit && <TableHead className="px-4 text-right">Cập nhật</TableHead>}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.contracts.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={7} className="py-8 text-center text-xs text-stone-500">
                          Chưa có hợp đồng nào được ghi nhận.
                        </TableCell>
                      </TableRow>
                    ) : (
                      data.contracts.map((c) => (
                        <TableRow key={c.id}>
                          <TableCell className="px-4 font-mono text-xs font-semibold text-[#991B1B]">
                            {c.contract_number}
                          </TableCell>
                          <TableCell className="px-4">{c.contract_type}</TableCell>
                          <TableCell className="px-4 font-mono text-xs">{c.signed_date}</TableCell>
                          <TableCell className="px-4 font-mono text-xs">
                            {c.start_date} → {c.end_date || 'Không thời hạn'}
                            {c.days_remaining !== null &&
                              c.days_remaining !== undefined &&
                              c.days_remaining >= 0 &&
                              c.days_remaining <= 30 && (
                                <div className="text-[#991B1B] font-semibold mt-0.5">
                                  Còn {c.days_remaining} ngày
                                </div>
                              )}
                          </TableCell>
                          <TableCell className="px-4">
                            <StatusLabel status={c.status} />
                          </TableCell>
                          <TableCell className="px-4 text-xs text-stone-600 whitespace-normal">
                            {c.notes || '—'}
                          </TableCell>
                          {permissions.canEdit && (
                            <TableCell className="px-4 text-right">
                              <Select
                                value={c.status}
                                onValueChange={(val) => val && updateContractStatus(c, val)}
                              >
                                <SelectTrigger size="sm" className="w-32 ml-auto bg-white text-xs">
                                  <SelectValue>{c.status}</SelectValue>
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="Hiệu lực">Hiệu lực</SelectItem>
                                  <SelectItem value="Sắp hết hạn">Sắp hết hạn</SelectItem>
                                  <SelectItem value="Hết hạn">Hết hạn</SelectItem>
                                  <SelectItem value="Đã thanh lý">Đã thanh lý</SelectItem>
                                </SelectContent>
                              </Select>
                            </TableCell>
                          )}
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </TabsContent>

            {/* TAB 4: BẢO HIỂM */}
            <TabsContent
              value="insurance"
              className={`mt-0 space-y-4 ${slideDir === 'next' ? 'animate-slide-next' : 'animate-slide-prev'}`}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-stone-900">
                  Thông tin Bảo hiểm xã hội (BHXH)
                </h3>
                {permissions.canEdit && (
                  <Button type="button" size="sm" onClick={() => setShowInsForm((v) => !v)}>
                    <Plus className="w-3.5 h-3.5" />
                    Cập nhật BHXH
                  </Button>
                )}
              </div>

              {showInsForm && (
                <form
                  onSubmit={addInsurance}
                  className="p-4 rounded-xl bg-stone-50 border border-stone-200 grid grid-cols-1 sm:grid-cols-4 gap-3 text-sm"
                >
                  <Input
                    type="text"
                    required
                    value={insNumber}
                    onChange={(e) => setInsNumber(e.target.value)}
                    placeholder="Mã số BHXH"
                    className="h-9 bg-white font-mono"
                  />
                  <Input
                    type="date"
                    value={insStart}
                    onChange={(e) => setInsStart(e.target.value)}
                    className="h-9 bg-white font-mono"
                  />
                  <Select value={insStatus} onValueChange={(v) => v && setInsStatus(v)}>
                    <SelectTrigger className="w-full h-9 bg-white">
                      <SelectValue>{insStatus}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Đang tham gia">Đang tham gia</SelectItem>
                      <SelectItem value="Chưa tham gia">Chưa tham gia</SelectItem>
                      <SelectItem value="Tạm dừng">Tạm dừng</SelectItem>
                      <SelectItem value="Đã chốt sổ">Đã chốt sổ</SelectItem>
                    </SelectContent>
                  </Select>
                  <Button type="submit" className="h-9">
                    Lưu BHXH
                  </Button>
                  <Input
                    type="text"
                    value={insNotes}
                    onChange={(e) => setInsNotes(e.target.value)}
                    placeholder="Ghi chú bảo hiểm..."
                    className="sm:col-span-4 h-9 bg-white"
                  />
                </form>
              )}

              <div className="border border-stone-200 rounded-lg overflow-hidden">
                <Table>
                  <TableHeader className="bg-stone-50">
                    <TableRow>
                      <TableHead className="px-4">Mã số BHXH</TableHead>
                      <TableHead className="px-4">Ngày bắt đầu tham gia</TableHead>
                      <TableHead className="px-4">Trạng thái tham gia</TableHead>
                      <TableHead className="px-4">Ghi chú</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.insurances.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={4} className="py-8 text-center text-xs text-stone-500">
                          Chưa có dữ liệu bảo hiểm.
                        </TableCell>
                      </TableRow>
                    ) : (
                      data.insurances.map((ins) => (
                        <TableRow key={ins.id}>
                          <TableCell className="px-4 font-mono text-xs font-semibold text-[#991B1B]">
                            {ins.social_insurance_number}
                          </TableCell>
                          <TableCell className="px-4 font-mono text-xs">
                            {ins.start_date || '—'}
                          </TableCell>
                          <TableCell className="px-4">
                            <StatusLabel status={ins.status} />
                          </TableCell>
                          <TableCell className="px-4 text-xs text-stone-600 whitespace-normal">
                            {ins.notes || '—'}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </TabsContent>

            {/* TAB 5: NGƯỜI PHỤ THUỘC GIẢM TRỪ GIA CẢNH */}
            <TabsContent
              value="dependents"
              className={`mt-0 space-y-4 ${slideDir === 'next' ? 'animate-slide-next' : 'animate-slide-prev'}`}
            >
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-semibold text-stone-900">
                    Người phụ thuộc giảm trừ gia cảnh
                  </h3>
                  <p className="text-xs text-stone-500 mt-0.5">
                    Quản lý đối tượng người phụ thuộc đăng ký giảm trừ thuế thu nhập cá nhân.
                  </p>
                </div>
                {permissions.canEdit && permissions.canViewSensitive && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      if (showDepForm) {
                        setShowDepForm(false);
                        resetDepForm();
                      } else {
                        resetDepForm();
                        setShowDepForm(true);
                      }
                    }}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {showDepForm ? 'Đóng biểu mẫu' : 'Thêm người phụ thuộc'}
                  </Button>
                )}
              </div>

              {!permissions.canViewSensitive ? (
                <div className="p-4 rounded-lg bg-stone-50 border border-stone-200 text-xs text-stone-600 flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-stone-500" />
                  Thông tin người phụ thuộc giảm trừ gia cảnh bị giới hạn theo phân quyền.
                </div>
              ) : (
                <>
                  {showDepForm && (
                    <form
                      onSubmit={saveDependent}
                      className="p-4 rounded-xl bg-stone-50 border border-stone-200 space-y-3 text-sm"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold uppercase tracking-wide text-[#991B1B]">
                          {editingDepId
                            ? 'Cập nhật thông tin người phụ thuộc'
                            : 'Thêm mới người phụ thuộc giảm trừ'}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <Label className="block text-xs font-medium text-stone-700 mb-1">
                            Họ và tên người phụ thuộc *
                          </Label>
                          <Input
                            type="text"
                            required
                            value={depName}
                            onChange={(e) => setDepName(e.target.value)}
                            placeholder="Nguyễn Châu Anh"
                            className="h-9 bg-white"
                          />
                        </div>
                        <div>
                          <Label className="block text-xs font-medium text-stone-700 mb-1">
                            Mối quan hệ *
                          </Label>
                          <Select
                            value={depRel}
                            onValueChange={(val) => {
                              if (!val) return;
                              setDepRel(val);
                              applyDependentAutoRule(val, depDob, depTaxStart, 'rel');
                            }}
                          >
                            <SelectTrigger className="w-full h-9 bg-white">
                              <SelectValue>{depRel}</SelectValue>
                            </SelectTrigger>
                            <SelectContent>
                              {baseRelOptions.map((opt) => (
                                <SelectItem key={opt} value={opt}>
                                  {opt}
                                </SelectItem>
                              ))}
                              {!baseRelOptions.includes(depRel) && (
                                <SelectItem value={depRel}>{depRel}</SelectItem>
                              )}
                            </SelectContent>
                          </Select>
                        </div>
                        <div>
                          <Label className="block text-xs font-medium text-stone-700 mb-1">
                            Ngày sinh người phụ thuộc
                          </Label>
                          <Input
                            type="date"
                            value={depDob}
                            onChange={(e) => {
                              const val = e.target.value;
                              setDepDob(val);
                              applyDependentAutoRule(depRel, val, depTaxStart, 'dob');
                            }}
                            className="h-9 bg-white font-mono"
                          />
                        </div>

                        <div>
                          <Label className="block text-xs font-medium text-stone-700 mb-1">
                            Số CCCD / Định danh
                          </Label>
                          <Input
                            type="text"
                            value={depIdCard}
                            onChange={(e) => setDepIdCard(e.target.value)}
                            placeholder="030309007298"
                            className="h-9 bg-white font-mono"
                          />
                        </div>
                        <div>
                          <Label className="block text-xs font-medium text-stone-700 mb-1">
                            MST / Mã định danh
                          </Label>
                          <Input
                            type="text"
                            value={depTaxCode}
                            onChange={(e) => setDepTaxCode(e.target.value)}
                            placeholder="8440163433"
                            className="h-9 bg-white font-mono"
                          />
                        </div>
                        <div>
                          <Label className="block text-xs font-medium text-stone-700 mb-1">
                            Tình trạng hồ sơ
                          </Label>
                          <Select
                            value={depDocStatus}
                            onValueChange={(v) => v && setDepDocStatus(v)}
                          >
                            <SelectTrigger className="w-full h-9 bg-white">
                              <SelectValue>{depDocStatus}</SelectValue>
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="Đủ hồ sơ">Đủ hồ sơ</SelectItem>
                              <SelectItem value="Thiếu hồ sơ">Thiếu hồ sơ</SelectItem>
                              <SelectItem value="Chờ bổ sung">Chờ bổ sung</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>

                        <div>
                          <Label className="block text-xs font-medium text-stone-700 mb-1">
                            Giảm trừ từ (Ngày)
                          </Label>
                          <Input
                            type="date"
                            value={depTaxStart}
                            onChange={(e) => {
                              const val = e.target.value;
                              setDepTaxStart(val);
                              applyDependentAutoRule(depRel, depDob, val, 'start');
                            }}
                            className="h-9 bg-white font-mono"
                          />
                        </div>
                        <div>
                          <Label className="block text-xs font-medium text-stone-700 mb-1">
                            Giảm trừ đến (Ngày)
                          </Label>
                          <Input
                            type="date"
                            value={depTaxEnd}
                            onChange={(e) => setDepTaxEnd(e.target.value)}
                            className="h-9 bg-white font-mono"
                          />
                        </div>
                        <div>
                          <Label className="block text-xs font-medium text-stone-700 mb-1">
                            Ghi chú
                          </Label>
                          <Input
                            type="text"
                            value={depNotes}
                            onChange={(e) => setDepNotes(e.target.value)}
                            placeholder="Tự tính 18 tuổi / Tự cộng 4 năm ĐH..."
                            className="h-9 bg-white"
                          />
                        </div>
                      </div>

                      {(depRel.toLowerCase().includes('dưới 18') ||
                        depRel.toLowerCase().includes('đh') ||
                        depRel.toLowerCase().includes('cđ')) && (
                        <div className="text-[11px] text-[#78350F] bg-[#FEF3C7] border border-[#F4B400]/50 rounded-lg px-3 py-1.5">
                          {depRel.toLowerCase().includes('dưới 18')
                            ? 'Công thức tự động: Tính từ Ngày sinh đến ngày đủ 18 tuổi (Giảm trừ đến = Ngày sinh + 18 năm).'
                            : 'Công thức tự động: Tính theo Ngày sinh (đủ 18 tuổi) cộng thêm 4 năm ĐH, hoặc tự cộng 4 năm nếu bạn chỉnh lại Giảm trừ từ (Ngày).'}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <label className="flex items-center gap-2 text-xs font-medium text-stone-700 cursor-pointer">
                          <Checkbox
                            checked={depTax}
                            onCheckedChange={(checked) => setDepTax(Boolean(checked))}
                          />
                          <span>Đang đăng ký giảm trừ gia cảnh (Thuế TNCN)</span>
                        </label>
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setShowDepForm(false);
                              resetDepForm();
                            }}
                          >
                            Hủy
                          </Button>
                          <Button type="submit" size="sm">
                            {editingDepId ? 'Cập nhật người phụ thuộc' : 'Lưu người phụ thuộc'}
                          </Button>
                        </div>
                      </div>
                    </form>
                  )}

                  <div className="border border-stone-200 rounded-lg overflow-hidden">
                    <Table>
                      <TableHeader className="bg-stone-50">
                        <TableRow>
                          <TableHead className="px-3 text-xs">STT</TableHead>
                          <TableHead className="px-3 text-xs">Họ và tên người phụ thuộc</TableHead>
                          <TableHead className="px-3 text-xs">Ngày sinh / Tuổi</TableHead>
                          <TableHead className="px-3 text-xs">Mối quan hệ</TableHead>
                          <TableHead className="px-3 text-xs">Số CCCD / Định danh</TableHead>
                          <TableHead className="px-3 text-xs">MST / Mã định danh</TableHead>
                          <TableHead className="px-3 text-xs">Thời gian giảm trừ</TableHead>
                          <TableHead className="px-3 text-xs">Hồ sơ &amp; Rà soát</TableHead>
                          <TableHead className="px-3 text-xs">Ghi chú</TableHead>
                          {permissions.canEdit && (
                            <TableHead className="px-3 text-xs text-right">Thao tác</TableHead>
                          )}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {data.dependents.length === 0 ? (
                          <TableRow>
                            <TableCell
                              colSpan={10}
                              className="py-8 text-center text-xs text-stone-500"
                            >
                              Chưa có người phụ thuộc giảm trừ gia cảnh nào được đăng ký.
                            </TableCell>
                          </TableRow>
                        ) : (
                          data.dependents.map((d, idx) => {
                            const age = (() => {
                              if (!d.date_of_birth) return null;
                              const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d.date_of_birth);
                              if (!m) return null;
                              const now = new Date();
                              let a = now.getFullYear() - Number(m[1]);
                              if (
                                now.getMonth() + 1 < Number(m[2]) ||
                                (now.getMonth() + 1 === Number(m[2]) &&
                                  now.getDate() < Number(m[3]))
                              ) {
                                a -= 1;
                              }
                              return a >= 0 ? a : null;
                            })();
                            const todayStr = new Date().toISOString().slice(0, 10);
                            const effStatus = !d.is_tax_dependent
                              ? 'Chờ đăng ký'
                              : d.tax_deduction_end && d.tax_deduction_end < todayStr
                                ? 'Đã kết thúc giảm trừ'
                                : d.tax_deduction_start && d.tax_deduction_start > todayStr
                                  ? 'Chờ đăng ký'
                                  : 'Đang giảm trừ';
                            const docStatus = d.document_status || 'Đủ hồ sơ';
                            const warning =
                              emp.work_status === 'Nghỉ việc'
                                ? 'CNV đã nghỉ việc'
                                : docStatus !== 'Đủ hồ sơ'
                                  ? docStatus
                                  : d.is_tax_dependent &&
                                      d.tax_deduction_end &&
                                      d.tax_deduction_end < todayStr
                                    ? 'Hết hạn giảm trừ'
                                    : d.relationship.toLowerCase().includes('dưới 18') &&
                                        age !== null &&
                                        age >= 18
                                      ? 'Đã đủ/quá 18 tuổi'
                                      : 'Hợp lệ';

                            return (
                              <TableRow key={d.id}>
                                <TableCell className="px-3 text-xs text-stone-500 tabular-nums">
                                  {idx + 1}
                                </TableCell>
                                <TableCell className="px-3 text-xs font-medium text-stone-900 whitespace-nowrap">
                                  {d.full_name}
                                </TableCell>
                                <TableCell className="px-3 text-xs whitespace-nowrap">
                                  <div className="font-mono text-stone-800">
                                    {d.date_of_birth || '—'}
                                  </div>
                                  {age !== null && (
                                    <div className="text-[11px] text-stone-500">{age} tuổi</div>
                                  )}
                                </TableCell>
                                <TableCell className="px-3 text-xs whitespace-nowrap text-stone-700">
                                  {d.relationship}
                                </TableCell>
                                <TableCell className="px-3 font-mono text-xs text-stone-800 whitespace-nowrap">
                                  {d.id_card_number || '—'}
                                </TableCell>
                                <TableCell className="px-3 font-mono text-xs text-stone-800 whitespace-nowrap">
                                  {d.tax_code || '—'}
                                </TableCell>
                                <TableCell className="px-3 text-xs whitespace-nowrap">
                                  <div className="font-mono text-stone-800">
                                    {d.tax_deduction_start || '—'} → {d.tax_deduction_end || '—'}
                                  </div>
                                  <div
                                    className={`text-[11px] font-medium ${
                                      effStatus === 'Đang giảm trừ'
                                        ? 'text-emerald-700'
                                        : effStatus === 'Chờ đăng ký'
                                          ? 'text-[#B45309]'
                                          : 'text-stone-500'
                                    }`}
                                  >
                                    {effStatus}
                                  </div>
                                </TableCell>
                                <TableCell className="px-3 text-xs whitespace-nowrap space-y-1">
                                  <div className="text-stone-700">{docStatus}</div>
                                  <span
                                    className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium ${
                                      warning === 'Hợp lệ'
                                        ? 'bg-emerald-50 text-emerald-700'
                                        : 'bg-[#FEF3C7] text-[#78350F]'
                                    }`}
                                  >
                                    {warning}
                                  </span>
                                </TableCell>
                                <TableCell className="px-3 text-xs text-stone-600 max-w-[180px] whitespace-normal">
                                  {d.notes || '—'}
                                </TableCell>
                                {permissions.canEdit && (
                                  <TableCell className="px-3 text-right whitespace-nowrap">
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon-xs"
                                      onClick={() => startEditDependent(d)}
                                      className="mr-1 text-stone-600 hover:text-[#991B1B]"
                                      aria-label="Sửa"
                                      title="Chỉnh sửa người phụ thuộc"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </Button>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon-xs"
                                      onClick={() => removeDependent(d.id)}
                                      className="text-rose-600 hover:bg-rose-50"
                                      aria-label="Xóa"
                                      title="Xóa người phụ thuộc"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </Button>
                                  </TableCell>
                                )}
                              </TableRow>
                            );
                          })
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </>
              )}
            </TabsContent>

            {/* TAB 6: THEO DÕI HỒ SƠ GIẤY (TRẠNG THÁI ONLY - KHÔNG UPLOAD FILE) */}
            <TabsContent
              value="checklist"
              className={`mt-0 space-y-4 ${slideDir === 'next' ? 'animate-slide-next' : 'animate-slide-prev'}`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-stone-900">
                    Theo dõi hồ sơ giấy đã nộp
                  </h3>
                  <p className="text-xs text-stone-500 mt-0.5">
                    Chỉ quản lý trạng thái tiếp nhận hồ sơ bản cứng tại phòng HCNS, không lưu trữ tệp đính kèm hay hình ảnh.
                  </p>
                </div>

                {permissions.canEdit && (
                  <div className="flex items-center gap-2 shrink-0">
                    {hasChecklistChanges && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={savingChecklist}
                        onClick={resetChecklistDrafts}
                      >
                        Hoàn tác
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      disabled={savingChecklist || !hasChecklistChanges}
                      onClick={saveAllChecklist}
                    >
                      <Check className="w-3.5 h-3.5" />
                      {savingChecklist ? 'Đang lưu...' : 'Lưu tất cả thay đổi'}
                    </Button>
                  </div>
                )}
              </div>

              <div className="border border-stone-200 rounded-lg overflow-hidden">
                <Table>
                  <TableHeader className="bg-stone-50">
                    <TableRow>
                      <TableHead className="px-4">Loại hồ sơ</TableHead>
                      <TableHead className="px-4">Tình trạng</TableHead>
                      <TableHead className="px-4">Ngày nhận</TableHead>
                      <TableHead className="px-4">Người xác nhận</TableHead>
                      <TableHead className="px-4">Ghi chú</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.checklist.map((item) => {
                      const draft = checklistEdits[item.id] || {
                        status: item.status,
                        received_date: item.received_date || '',
                        confirmed_by: item.confirmed_by || '',
                        notes: item.notes || '',
                      };
                      return (
                        <TableRow key={item.id}>
                          <TableCell className="px-4 font-medium text-stone-900 whitespace-nowrap">
                            {item.document_type}
                            {item.document_type === 'Ảnh thẻ' && (
                              <span className="block text-[11px] font-normal text-stone-400">
                                Chỉ theo dõi đã nộp bản giấy
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="px-4">
                            {permissions.canEdit ? (
                              <Select
                                value={draft.status}
                                onValueChange={(val) => {
                                  if (!val) return;
                                  setChecklistEdits((prev) => ({
                                    ...prev,
                                    [item.id]: {
                                      ...draft,
                                      status: val as DocumentStatus,
                                      received_date:
                                        val === 'Đã nhận' && !draft.received_date
                                          ? new Date().toISOString().slice(0, 10)
                                          : draft.received_date,
                                    },
                                  }));
                                }}
                              >
                                <SelectTrigger size="sm" className="w-36 bg-white text-xs">
                                  <SelectValue>{draft.status}</SelectValue>
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="Chưa nhận">Chưa nhận</SelectItem>
                                  <SelectItem value="Đã nhận">Đã nhận</SelectItem>
                                  <SelectItem value="Cần bổ sung">Cần bổ sung</SelectItem>
                                  <SelectItem value="Không áp dụng">Không áp dụng</SelectItem>
                                </SelectContent>
                              </Select>
                            ) : (
                              <StatusLabel status={item.status} />
                            )}
                          </TableCell>
                          <TableCell className="px-4">
                            {permissions.canEdit ? (
                              <Input
                                type="date"
                                value={draft.received_date}
                                onChange={(e) =>
                                  setChecklistEdits((prev) => ({
                                    ...prev,
                                    [item.id]: { ...draft, received_date: e.target.value },
                                  }))
                                }
                                className="h-8 text-xs font-mono w-36 bg-white"
                              />
                            ) : (
                              <span className="font-mono text-xs">{item.received_date || '—'}</span>
                            )}
                          </TableCell>
                          <TableCell className="px-4">
                            {permissions.canEdit ? (
                              <Input
                                type="text"
                                value={draft.confirmed_by}
                                onChange={(e) =>
                                  setChecklistEdits((prev) => ({
                                    ...prev,
                                    [item.id]: { ...draft, confirmed_by: e.target.value },
                                  }))
                                }
                                placeholder="Cán bộ HCNS"
                                className="h-8 text-xs w-36 bg-white"
                              />
                            ) : (
                              <span className="text-xs">{item.confirmed_by || '—'}</span>
                            )}
                          </TableCell>
                          <TableCell className="px-4">
                            {permissions.canEdit ? (
                              <Input
                                type="text"
                                value={draft.notes}
                                onChange={(e) =>
                                  setChecklistEdits((prev) => ({
                                    ...prev,
                                    [item.id]: { ...draft, notes: e.target.value },
                                  }))
                                }
                                placeholder="Ghi chú..."
                                className="h-8 text-xs w-full min-w-[140px] bg-white"
                              />
                            ) : (
                              <span className="text-xs text-stone-600">{item.notes || '—'}</span>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </TabsContent>
          </CardContent>
        </Tabs>
      </Card>

      <ConfirmDialog
        open={archiveConfirm}
        title="Lưu trữ hồ sơ nhân viên"
        message={`Bạn có chắc muốn đưa hồ sơ ${emp.employee_code} (${emp.full_name}) vào trạng thái lưu trữ? Dữ liệu hợp đồng và lịch sử vẫn được giữ nguyên trong cơ sở dữ liệu.`}
        confirmLabel="Xác nhận lưu trữ"
        danger
        onConfirm={handleArchive}
        onCancel={() => setArchiveConfirm(false)}
      />

      <Dialog
        open={resignModalOpen}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !resigning) setResignModalOpen(false);
        }}
      >
        <DialogContent className="sm:max-w-md p-6">
          <DialogHeader>
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-[#FEF3C7] text-[#991B1B] border border-[#F4B400]/50 flex items-center justify-center shrink-0">
                <UserX className="w-5 h-5" />
              </div>
              <div>
                <DialogTitle className="text-base font-semibold text-stone-900">
                  Xác nhận nghỉ việc
                </DialogTitle>
                <DialogDescription className="text-xs text-stone-600 mt-0.5">
                  Nhân viên <strong className="text-stone-900">{emp.employee_code}</strong> —{' '}
                  {emp.full_name}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <form onSubmit={confirmResignation} className="space-y-4">
            <div>
              <Label className="block text-xs font-medium text-stone-700 mb-1">
                Ngày nghỉ việc *
              </Label>
              <Input
                type="date"
                required
                value={resignDate}
                onChange={(e) => setResignDate(e.target.value)}
                className="h-9 font-mono"
              />
            </div>

            <div>
              <Label className="block text-xs font-medium text-stone-700 mb-1">
                Lý do nghỉ việc
              </Label>
              <Textarea
                rows={3}
                value={resignReason}
                onChange={(e) => setResignReason(e.target.value)}
                placeholder="Ví dụ: Xin nghỉ theo nguyện vọng, chuyển công tác..."
              />
            </div>

            <div className="p-3 rounded-lg bg-[#FEF3C7] border border-[#F4B400]/50 text-xs text-[#78350F]">
              Khi xác nhận, trạng thái làm việc của nhân viên sẽ tự động chuyển sang{' '}
              <strong>Nghỉ việc</strong> và được ghi nhận vào lịch sử công tác.
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={resigning}
                onClick={() => setResignModalOpen(false)}
              >
                Hủy
              </Button>
              <Button type="submit" variant="gold" disabled={resigning}>
                {resigning ? 'Đang cập nhật...' : 'Xác nhận nghỉ việc'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
};

const Field: React.FC<{
  label: string;
  value: string;
  editing?: boolean;
  type?: string;
  mono?: boolean;
  onChange?: (val: string) => void;
}> = ({ label, value, editing = false, type = 'text', mono = false, onChange }) => (
  <div>
    <div className="text-xs font-medium text-stone-500 mb-1">{label}</div>
    {editing && onChange ? (
      <Input
        type={type}
        value={value === '—' ? '' : value}
        onChange={(e) => onChange(e.target.value)}
        className={`h-9 bg-white ${mono ? 'font-mono' : ''}`}
      />
    ) : (
      <div className={`font-medium text-stone-900 ${mono ? 'font-mono' : ''}`}>{value}</div>
    )}
  </div>
);

const SelectField: React.FC<{
  label: string;
  value: string;
  options: string[];
  editing?: boolean;
  onChange?: (val: string) => void;
}> = ({ label, value, options, editing = false, onChange }) => {
  const currentVal = value === '—' ? options[0] : value;
  return (
    <div>
      <div className="text-xs font-medium text-stone-500 mb-1">{label}</div>
      {editing && onChange ? (
        <Select value={currentVal} onValueChange={(v) => v && onChange(v)}>
          <SelectTrigger className="w-full h-9 bg-white">
            <SelectValue>{currentVal}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {options.map((opt) => (
              <SelectItem key={opt} value={opt}>
                {opt}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : (
        <div className="font-medium text-stone-900">{value}</div>
      )}
    </div>
  );
};
