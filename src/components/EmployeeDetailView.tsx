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

export const EmployeeDetailView: React.FC<EmployeeDetailViewProps> = ({
  employeeId,
  initialTab = 'personal',
  departments,
  workUnits,
  positions,
  onBack,
  onNotify,
}) => {
  const [tab, setTab] = useState<DetailTabKey>(initialTab);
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
  const [depName, setDepName] = useState('');
  const [depRel, setDepRel] = useState('Con ruột');
  const [depDob, setDepDob] = useState('');
  const [depPhone, setDepPhone] = useState('');
  const [depAddr, setDepAddr] = useState('');
  const [depTax, setDepTax] = useState(true);
  const [depTaxStart, setDepTaxStart] = useState('');
  const [depTaxEnd, setDepTaxEnd] = useState('');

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

  const workUnitsForSelectedDept = useMemo(() => {
    const dId = workForm.department_id || data?.employee.department_id;
    return workUnits.filter((w) => w.department_id === dId && w.is_active);
  }, [workUnits, workForm.department_id, data?.employee.department_id]);

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 animate-pulse space-y-4">
        <div className="h-12 bg-slate-100 rounded w-1/3" />
        <div className="h-64 bg-slate-100 rounded" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-white border border-rose-200 rounded-xl p-6 text-center space-y-3">
        <p className="text-sm text-rose-700">{error || 'Không tìm thấy nhân viên.'}</p>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-slate-900 text-white rounded-lg"
        >
          <ArrowLeft className="w-4 h-4" />
          Quay lại danh sách
        </button>
      </div>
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

  async function addDependent(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch(`/api/employees/${emp.id}/dependents`, {
        method: 'POST',
        body: JSON.stringify({
          full_name: depName,
          relationship: depRel,
          date_of_birth: depDob || null,
          phone: depPhone || null,
          address: depAddr || null,
          is_tax_dependent: depTax,
          tax_deduction_start: depTaxStart || null,
          tax_deduction_end: depTaxEnd || null,
        }),
      });
      setShowDepForm(false);
      setDepName('');
      setDepPhone('');
      setDepAddr('');
      onNotify('success', 'Đã thêm thông tin người thân / người phụ thuộc.');
      await loadDetail();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Thêm người thân thất bại.');
    }
  }

  async function removeDependent(id: number) {
    try {
      await apiFetch(`/api/dependents/${id}`, { method: 'DELETE' });
      onNotify('success', 'Đã xóa thông tin người thân.');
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
    { key: 'dependents', label: 'Người thân & Phụ thuộc' },
    { key: 'checklist', label: 'Theo dõi hồ sơ giấy' },
  ];

  const missingCount = data.checklist.filter(
    (c) => c.status === 'Chưa nhận' || c.status === 'Cần bổ sung',
  ).length;

  return (
    <div className="space-y-6">
      {/* Top Back & Profile Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="w-4 h-4" />
            Danh sách nhân viên
          </button>
          <div className="flex items-center gap-2">
            {permissions.canEdit && emp.work_status !== 'Nghỉ việc' && (
              <button
                type="button"
                onClick={() => {
                  setResignDate(emp.termination_date || new Date().toISOString().slice(0, 10));
                  setResignReason(emp.termination_reason || '');
                  setResignModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100"
              >
                <UserX className="w-3.5 h-3.5" />
                Xác nhận nghỉ việc
              </button>
            )}
            {permissions.canSoftDelete && (
              <button
                type="button"
                onClick={() => setArchiveConfirm(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-rose-700 border border-rose-200 rounded-lg hover:bg-rose-50"
              >
                <Archive className="w-3.5 h-3.5" />
                Lưu trữ hồ sơ
              </button>
            )}
          </div>
        </div>

        <div className="pt-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <NeutralAvatar name={emp.full_name} size="lg" />
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-mono text-sm font-semibold text-blue-700">
                  {emp.employee_code}
                </span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <h2 className="text-xl font-bold text-slate-900">{emp.full_name}</h2>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <StatusLabel status={emp.work_status} />
              </div>
              <p className="text-sm text-slate-600 mt-1">
                {emp.department_name} · {emp.work_unit_name} · {emp.position_name}
                {emp.job_position ? ` (${emp.job_position})` : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-xs text-slate-600">
            <div>
              <div className="text-slate-400">Ngày vào làm</div>
              <div className="font-mono font-semibold text-slate-900 mt-0.5">{emp.hire_date}</div>
            </div>
            <div>
              <div className="text-slate-400">Thâm niên (tự tính)</div>
              <div className="font-semibold text-blue-700 mt-0.5">{emp.tenure_label || '—'}</div>
            </div>
            <div>
              <div className="text-slate-400">Điện thoại</div>
              <div className="font-mono font-semibold text-slate-900 mt-0.5">{emp.phone}</div>
            </div>
            <div>
              <div className="text-slate-400">Hồ sơ giấy thiếu</div>
              <div
                className={`font-mono font-semibold mt-0.5 ${
                  missingCount > 0 ? 'text-amber-700' : 'text-emerald-700'
                }`}
              >
                {missingCount} / {data.checklist.length}
              </div>
            </div>
          </div>
        </div>

        {expiringContract && (
          <div className="mt-4 p-3 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-between gap-3 text-xs text-amber-900">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                Cảnh báo: Hợp đồng <strong>{expiringContract.contract_number}</strong> (
                {expiringContract.contract_type}) sẽ hết hạn vào ngày{' '}
                <strong className="font-mono">{expiringContract.end_date}</strong> (còn{' '}
                {expiringContract.days_remaining} ngày).
              </span>
            </div>
            <button
              type="button"
              onClick={() => setTab('contract')}
              className="font-semibold text-amber-800 hover:underline whitespace-nowrap"
            >
              Xem hợp đồng
            </button>
          </div>
        )}
      </div>

      {/* 6 Tabs Navigation */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="border-b border-slate-200 px-4 flex items-center gap-1 overflow-x-auto">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`px-4 py-3.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                tab === t.key
                  ? 'border-blue-700 text-blue-700'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="p-6">
          {/* TAB 1: THÔNG TIN CÁ NHÂN */}
          {tab === 'personal' && (
            <form onSubmit={savePersonal} className="space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">Thông tin cá nhân</h3>
                  {emp.sensitive_redacted && (
                    <p className="text-xs text-amber-700 mt-0.5">
                      Dữ liệu CCCD và địa chỉ chi tiết được ẩn theo phân quyền hiện tại.
                    </p>
                  )}
                </div>
                {permissions.canEdit && !editingPersonal && (
                  <button
                    type="button"
                    onClick={() => setEditingPersonal(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Chỉnh sửa
                  </button>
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
                    editingPersonal ? personalForm.education_level || '' : emp.education_level || '—'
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
                <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingPersonal(false);
                      setPersonalForm(emp);
                    }}
                    className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                  >
                    {saving ? 'Đang lưu...' : 'Lưu thay đổi'}
                  </button>
                </div>
              )}
            </form>
          )}

          {/* TAB 2: THÔNG TIN CÔNG VIỆC + LỊCH SỬ CÔNG TÁC + LƯƠNG + GHI CHÚ */}
          {tab === 'work' && (
            <div className="space-y-8">
              <form onSubmit={saveWork} className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-semibold text-slate-900">Thông tin công việc</h3>
                  <div className="flex flex-wrap items-center gap-2">
                    {permissions.canEdit && emp.work_status !== 'Nghỉ việc' && (
                      <button
                        type="button"
                        onClick={() => {
                          setResignDate(emp.termination_date || new Date().toISOString().slice(0, 10));
                          setResignReason(emp.termination_reason || '');
                          setResignModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100"
                      >
                        <UserX className="w-3.5 h-3.5" />
                        Xác nhận nghỉ việc
                      </button>
                    )}
                    {permissions.canEdit && !editingWork && (
                      <button
                        type="button"
                        onClick={() => setEditingWork(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Cập nhật công việc / Điều chuyển
                      </button>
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
                    <div className="text-xs font-medium text-slate-500 mb-1">Phòng ban</div>
                    {editingWork ? (
                      <select
                        value={workForm.department_id}
                        onChange={(e) => {
                          const nextDept = Number(e.target.value);
                          const firstUnit = workUnits.find(
                            (w) => w.department_id === nextDept && w.is_active,
                          );
                          setWorkForm({
                            ...workForm,
                            department_id: nextDept,
                            work_unit_id: firstUnit?.id || workForm.work_unit_id,
                          });
                        }}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      >
                        {departments
                          .filter((d) => d.is_active)
                          .map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.name}
                            </option>
                          ))}
                      </select>
                    ) : (
                      <div className="font-medium text-slate-900">{emp.department_name}</div>
                    )}
                  </div>

                  <div>
                    <div className="text-xs font-medium text-slate-500 mb-1">Bộ phận</div>
                    {editingWork ? (
                      <select
                        value={workForm.work_unit_id}
                        onChange={(e) =>
                          setWorkForm({ ...workForm, work_unit_id: Number(e.target.value) })
                        }
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      >
                        {workUnitsForSelectedDept.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <div className="font-medium text-slate-900">{emp.work_unit_name}</div>
                    )}
                  </div>

                  <div>
                    <div className="text-xs font-medium text-slate-500 mb-1">Chức vụ</div>
                    {editingWork ? (
                      <select
                        value={workForm.position_id}
                        onChange={(e) =>
                          setWorkForm({ ...workForm, position_id: Number(e.target.value) })
                        }
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      >
                        {positions
                          .filter((p) => p.is_active)
                          .map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                      </select>
                    ) : (
                      <div className="font-medium text-slate-900">{emp.position_name}</div>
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
                      <p className="text-[11px] text-slate-500 mt-1">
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
                  <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingWork(false);
                        setWorkForm(emp);
                      }}
                      className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg"
                    >
                      Hủy
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                    >
                      {saving ? 'Đang lưu...' : 'Lưu thông tin công việc'}
                    </button>
                  </div>
                )}
              </form>

              {/* Lịch sử công tác */}
              <div className="pt-6 border-t border-slate-200">
                <h4 className="text-sm font-semibold text-slate-900 mb-3">
                  Lịch sử công tác & điều chuyển
                </h4>
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="py-2.5 px-3">Ngày hiệu lực</th>
                        <th className="py-2.5 px-3">Loại thay đổi</th>
                        <th className="py-2.5 px-3">Từ phòng/bộ phận</th>
                        <th className="py-2.5 px-3">Đến phòng/bộ phận</th>
                        <th className="py-2.5 px-3">Mô tả</th>
                        <th className="py-2.5 px-3">Người thực hiện</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.histories.map((h) => (
                        <tr key={h.id}>
                          <td className="py-2.5 px-3 font-mono">{h.effective_date}</td>
                          <td className="py-2.5 px-3 font-medium text-slate-900">{h.change_type}</td>
                          <td className="py-2.5 px-3 text-slate-500">
                            {h.from_department ? `${h.from_department} / ${h.from_work_unit}` : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-slate-800">
                            {h.to_department ? `${h.to_department} / ${h.to_work_unit}` : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600">{h.description || '—'}</td>
                          <td className="py-2.5 px-3 text-slate-500">{h.created_by || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Ghi chú HCNS */}
              <div className="pt-6 border-t border-slate-200">
                <h4 className="text-sm font-semibold text-slate-900 mb-3">Ghi chú hồ sơ HCNS</h4>
                {permissions.canEdit && (
                  <form onSubmit={addNote} className="mb-4 flex flex-col sm:flex-row gap-2.5">
                    <input
                      type="text"
                      required
                      value={noteTitle}
                      onChange={(e) => setNoteTitle(e.target.value)}
                      placeholder="Tiêu đề ghi chú..."
                      className="sm:w-60 px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                    <input
                      type="text"
                      required
                      value={noteContent}
                      onChange={(e) => setNoteContent(e.target.value)}
                      placeholder="Nội dung ghi chú nội bộ..."
                      className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                    <button
                      type="submit"
                      className="px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap"
                    >
                      Thêm ghi chú
                    </button>
                  </form>
                )}
                {data.notes.length === 0 ? (
                  <p className="text-xs text-slate-500">Chưa có ghi chú nào cho hồ sơ này.</p>
                ) : (
                  <div className="space-y-2">
                    {data.notes.map((n) => (
                      <div key={n.id} className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                        <div className="flex items-center justify-between font-semibold text-slate-900">
                          <span>{n.title}</span>
                          <span className="font-mono text-slate-400">{n.created_at.slice(0, 10)}</span>
                        </div>
                        <p className="text-slate-600 mt-1">{n.content}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: HỢP ĐỒNG */}
          {tab === 'contract' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-slate-900">Quản lý hợp đồng lao động</h3>
                {permissions.canEdit && (
                  <button
                    type="button"
                    onClick={() => setShowContractForm((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Thêm hợp đồng
                  </button>
                )}
              </div>

              {showContractForm && (
                <form
                  onSubmit={addContract}
                  className="p-4 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm"
                >
                  <input
                    type="text"
                    required
                    value={cNumber}
                    onChange={(e) => setCNumber(e.target.value)}
                    placeholder="Số hợp đồng (VD: HD-TY-0025)"
                    className="px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono"
                  />
                  <select
                    value={cType}
                    onChange={(e) => setCType(e.target.value)}
                    className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Hợp đồng thử việc">Hợp đồng thử việc</option>
                    <option value="Xác định thời hạn 12 tháng">Xác định thời hạn 12 tháng</option>
                    <option value="Xác định thời hạn 24 tháng">Xác định thời hạn 24 tháng</option>
                    <option value="Xác định thời hạn 36 tháng">Xác định thời hạn 36 tháng</option>
                    <option value="Không xác định thời hạn">Không xác định thời hạn</option>
                  </select>
                  <select
                    value={cStatus}
                    onChange={(e) => setCStatus(e.target.value)}
                    className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Hiệu lực">Hiệu lực</option>
                    <option value="Sắp hết hạn">Sắp hết hạn</option>
                    <option value="Hết hạn">Hết hạn</option>
                    <option value="Đã thanh lý">Đã thanh lý</option>
                  </select>
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">Ngày ký *</label>
                    <input
                      type="date"
                      required
                      value={cSigned}
                      onChange={(e) => setCSigned(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">Ngày bắt đầu *</label>
                    <input
                      type="date"
                      required
                      value={cStart}
                      onChange={(e) => setCStart(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">Ngày kết thúc</label>
                    <input
                      type="date"
                      value={cEnd}
                      onChange={(e) => setCEnd(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono"
                    />
                  </div>
                  <input
                    type="text"
                    value={cNotes}
                    onChange={(e) => setCNotes(e.target.value)}
                    placeholder="Ghi chú hợp đồng..."
                    className="sm:col-span-2 px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                  >
                    Lưu hợp đồng
                  </button>
                </form>
              )}

              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                    <tr>
                      <th className="py-3 px-4">Số hợp đồng</th>
                      <th className="py-3 px-4">Loại hợp đồng</th>
                      <th className="py-3 px-4">Ngày ký</th>
                      <th className="py-3 px-4">Hiệu lực</th>
                      <th className="py-3 px-4">Trạng thái</th>
                      <th className="py-3 px-4">Ghi chú</th>
                      {permissions.canEdit && <th className="py-3 px-4 text-right">Cập nhật</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.contracts.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-xs text-slate-500">
                          Chưa có hợp đồng nào được ghi nhận.
                        </td>
                      </tr>
                    ) : (
                      data.contracts.map((c) => (
                        <tr key={c.id}>
                          <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900">
                            {c.contract_number}
                          </td>
                          <td className="py-3 px-4">{c.contract_type}</td>
                          <td className="py-3 px-4 font-mono text-xs">{c.signed_date}</td>
                          <td className="py-3 px-4 font-mono text-xs">
                            {c.start_date} → {c.end_date || 'Không thời hạn'}
                            {c.days_remaining !== null &&
                              c.days_remaining !== undefined &&
                              c.days_remaining >= 0 &&
                              c.days_remaining <= 30 && (
                                <div className="text-rose-700 font-semibold mt-0.5">
                                  Còn {c.days_remaining} ngày
                                </div>
                              )}
                          </td>
                          <td className="py-3 px-4">
                            <StatusLabel status={c.status} />
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600">{c.notes || '—'}</td>
                          {permissions.canEdit && (
                            <td className="py-3 px-4 text-right">
                              <select
                                value={c.status}
                                onChange={(e) => updateContractStatus(c, e.target.value)}
                                className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                              >
                                <option value="Hiệu lực">Hiệu lực</option>
                                <option value="Sắp hết hạn">Sắp hết hạn</option>
                                <option value="Hết hạn">Hết hạn</option>
                                <option value="Đã thanh lý">Đã thanh lý</option>
                              </select>
                            </td>
                          )}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 4: BẢO HIỂM */}
          {tab === 'insurance' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-slate-900">
                  Thông tin Bảo hiểm xã hội (BHXH)
                </h3>
                {permissions.canEdit && (
                  <button
                    type="button"
                    onClick={() => setShowInsForm((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Cập nhật BHXH
                  </button>
                )}
              </div>

              {showInsForm && (
                <form
                  onSubmit={addInsurance}
                  className="p-4 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-4 gap-3 text-sm"
                >
                  <input
                    type="text"
                    required
                    value={insNumber}
                    onChange={(e) => setInsNumber(e.target.value)}
                    placeholder="Mã số BHXH"
                    className="px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono"
                  />
                  <input
                    type="date"
                    value={insStart}
                    onChange={(e) => setInsStart(e.target.value)}
                    className="px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono"
                  />
                  <select
                    value={insStatus}
                    onChange={(e) => setInsStatus(e.target.value)}
                    className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Đang tham gia">Đang tham gia</option>
                    <option value="Chưa tham gia">Chưa tham gia</option>
                    <option value="Tạm dừng">Tạm dừng</option>
                    <option value="Đã chốt sổ">Đã chốt sổ</option>
                  </select>
                  <button
                    type="submit"
                    className="px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg"
                  >
                    Lưu BHXH
                  </button>
                  <input
                    type="text"
                    value={insNotes}
                    onChange={(e) => setInsNotes(e.target.value)}
                    placeholder="Ghi chú bảo hiểm..."
                    className="sm:col-span-4 px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  />
                </form>
              )}

              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                    <tr>
                      <th className="py-3 px-4">Mã số BHXH</th>
                      <th className="py-3 px-4">Ngày bắt đầu tham gia</th>
                      <th className="py-3 px-4">Trạng thái tham gia</th>
                      <th className="py-3 px-4">Ghi chú</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.insurances.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-8 text-center text-xs text-slate-500">
                          Chưa có dữ liệu bảo hiểm.
                        </td>
                      </tr>
                    ) : (
                      data.insurances.map((ins) => (
                        <tr key={ins.id}>
                          <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900">
                            {ins.social_insurance_number}
                          </td>
                          <td className="py-3 px-4 font-mono text-xs">{ins.start_date || '—'}</td>
                          <td className="py-3 px-4">
                            <StatusLabel status={ins.status} />
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600">{ins.notes || '—'}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 5: NGƯỜI THÂN & PHỤ THUỘC */}
          {tab === 'dependents' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-slate-900">
                  Người thân và người phụ thuộc giảm trừ gia cảnh
                </h3>
                {permissions.canEdit && permissions.canViewSensitive && (
                  <button
                    type="button"
                    onClick={() => setShowDepForm((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Thêm người thân
                  </button>
                )}
              </div>

              {!permissions.canViewSensitive ? (
                <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-slate-500" />
                  Thông tin người thân và người phụ thuộc tính thuế bị giới hạn theo phân quyền.
                </div>
              ) : (
                <>
                  {showDepForm && (
                    <form
                      onSubmit={addDependent}
                      className="p-4 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm"
                    >
                      <input
                        type="text"
                        required
                        value={depName}
                        onChange={(e) => setDepName(e.target.value)}
                        placeholder="Họ tên người thân *"
                        className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
                      />
                      <input
                        type="text"
                        required
                        value={depRel}
                        onChange={(e) => setDepRel(e.target.value)}
                        placeholder="Mối quan hệ (Vợ/Chồng/Con/Cha/Mẹ)"
                        className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
                      />
                      <input
                        type="date"
                        value={depDob}
                        onChange={(e) => setDepDob(e.target.value)}
                        className="px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono"
                      />
                      <input
                        type="text"
                        value={depPhone}
                        onChange={(e) => setDepPhone(e.target.value)}
                        placeholder="Số điện thoại"
                        className="px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono"
                      />
                      <input
                        type="text"
                        value={depAddr}
                        onChange={(e) => setDepAddr(e.target.value)}
                        placeholder="Địa chỉ liên hệ"
                        className="sm:col-span-2 px-3 py-2 border border-slate-300 rounded-lg bg-white"
                      />
                      <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                        <input
                          type="checkbox"
                          checked={depTax}
                          onChange={(e) => setDepTax(e.target.checked)}
                        />
                        Người phụ thuộc tính thuế TNCN
                      </label>
                      <input
                        type="date"
                        value={depTaxStart}
                        onChange={(e) => setDepTaxStart(e.target.value)}
                        title="Giảm trừ từ ngày"
                        className="px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono"
                      />
                      <div className="flex gap-2">
                        <input
                          type="date"
                          value={depTaxEnd}
                          onChange={(e) => setDepTaxEnd(e.target.value)}
                          title="Giảm trừ đến ngày"
                          className="flex-1 px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono"
                        />
                        <button
                          type="submit"
                          className="px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg"
                        >
                          Lưu
                        </button>
                      </div>
                    </form>
                  )}

                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                        <tr>
                          <th className="py-3 px-4">Họ và tên</th>
                          <th className="py-3 px-4">Mối quan hệ</th>
                          <th className="py-3 px-4">Ngày sinh</th>
                          <th className="py-3 px-4">Điện thoại / Địa chỉ</th>
                          <th className="py-3 px-4">Giảm trừ gia cảnh</th>
                          {permissions.canEdit && <th className="py-3 px-4 text-right">Xóa</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {data.dependents.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-8 text-center text-xs text-slate-500">
                              Chưa có thông tin người thân / người phụ thuộc.
                            </td>
                          </tr>
                        ) : (
                          data.dependents.map((d) => (
                            <tr key={d.id}>
                              <td className="py-3 px-4 font-medium text-slate-900">{d.full_name}</td>
                              <td className="py-3 px-4">{d.relationship}</td>
                              <td className="py-3 px-4 font-mono text-xs">
                                {d.date_of_birth || '—'}
                              </td>
                              <td className="py-3 px-4 text-xs text-slate-600">
                                <div className="font-mono">{d.phone || '—'}</div>
                                <div>{d.address || ''}</div>
                              </td>
                              <td className="py-3 px-4 text-xs">
                                {d.is_tax_dependent ? (
                                  <span className="text-emerald-700 font-medium">
                                    Có đăng ký ({d.tax_deduction_start || '—'} →{' '}
                                    {d.tax_deduction_end || 'Hiện tại'})
                                  </span>
                                ) : (
                                  <span className="text-slate-500">Không đăng ký</span>
                                )}
                              </td>
                              {permissions.canEdit && (
                                <td className="py-3 px-4 text-right">
                                  <button
                                    type="button"
                                    onClick={() => removeDependent(d.id)}
                                    className="p-1.5 text-rose-600 hover:bg-rose-50 rounded"
                                    aria-label="Xóa"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </td>
                              )}
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}

          {/* TAB 6: THEO DÕI HỒ SƠ GIẤY (TRẠNG THÁI ONLY - KHÔNG UPLOAD FILE) */}
          {tab === 'checklist' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    Theo dõi hồ sơ giấy đã nộp
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Chỉ quản lý trạng thái tiếp nhận hồ sơ bản cứng tại phòng HCNS, không lưu trữ tệp đính kèm hay hình ảnh.
                  </p>
                </div>

                {permissions.canEdit && (
                  <div className="flex items-center gap-2 shrink-0">
                    {hasChecklistChanges && (
                      <button
                        type="button"
                        disabled={savingChecklist}
                        onClick={resetChecklistDrafts}
                        className="px-3 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                      >
                        Hoàn tác
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={savingChecklist || !hasChecklistChanges}
                      onClick={saveAllChecklist}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg whitespace-nowrap"
                    >
                      <Check className="w-3.5 h-3.5" />
                      {savingChecklist ? 'Đang lưu...' : 'Lưu tất cả thay đổi'}
                    </button>
                  </div>
                )}
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                    <tr>
                      <th className="py-3 px-4">Loại hồ sơ</th>
                      <th className="py-3 px-4">Tình trạng</th>
                      <th className="py-3 px-4">Ngày nhận</th>
                      <th className="py-3 px-4">Người xác nhận</th>
                      <th className="py-3 px-4">Ghi chú</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.checklist.map((item) => {
                      const draft = checklistEdits[item.id] || {
                        status: item.status,
                        received_date: item.received_date || '',
                        confirmed_by: item.confirmed_by || '',
                        notes: item.notes || '',
                      };
                      return (
                        <tr key={item.id}>
                          <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                            {item.document_type}
                            {item.document_type === 'Ảnh thẻ' && (
                              <span className="block text-[11px] font-normal text-slate-400">
                                Chỉ theo dõi đã nộp bản giấy
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-4">
                            {permissions.canEdit ? (
                              <select
                                value={draft.status}
                                onChange={(e) =>
                                  setChecklistEdits((prev) => ({
                                    ...prev,
                                    [item.id]: {
                                      ...draft,
                                      status: e.target.value as DocumentStatus,
                                      received_date:
                                        e.target.value === 'Đã nhận' && !draft.received_date
                                          ? new Date().toISOString().slice(0, 10)
                                          : draft.received_date,
                                    },
                                  }))
                                }
                                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                              >
                                <option value="Chưa nhận">Chưa nhận</option>
                                <option value="Đã nhận">Đã nhận</option>
                                <option value="Cần bổ sung">Cần bổ sung</option>
                                <option value="Không áp dụng">Không áp dụng</option>
                              </select>
                            ) : (
                              <StatusLabel status={item.status} />
                            )}
                          </td>
                          <td className="py-2.5 px-4">
                            {permissions.canEdit ? (
                              <input
                                type="date"
                                value={draft.received_date}
                                onChange={(e) =>
                                  setChecklistEdits((prev) => ({
                                    ...prev,
                                    [item.id]: { ...draft, received_date: e.target.value },
                                  }))
                                }
                                className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                              />
                            ) : (
                              <span className="font-mono text-xs">{item.received_date || '—'}</span>
                            )}
                          </td>
                          <td className="py-2.5 px-4">
                            {permissions.canEdit ? (
                              <input
                                type="text"
                                value={draft.confirmed_by}
                                onChange={(e) =>
                                  setChecklistEdits((prev) => ({
                                    ...prev,
                                    [item.id]: { ...draft, confirmed_by: e.target.value },
                                  }))
                                }
                                placeholder="Cán bộ HCNS"
                                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg w-36"
                              />
                            ) : (
                              <span className="text-xs">{item.confirmed_by || '—'}</span>
                            )}
                          </td>
                          <td className="py-2.5 px-4">
                            {permissions.canEdit ? (
                              <input
                                type="text"
                                value={draft.notes}
                                onChange={(e) =>
                                  setChecklistEdits((prev) => ({
                                    ...prev,
                                    [item.id]: { ...draft, notes: e.target.value },
                                  }))
                                }
                                placeholder="Ghi chú..."
                                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg w-full min-w-[140px]"
                              />
                            ) : (
                              <span className="text-xs text-slate-600">{item.notes || '—'}</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={archiveConfirm}
        title="Lưu trữ hồ sơ nhân viên"
        message={`Bạn có chắc muốn đưa hồ sơ ${emp.employee_code} (${emp.full_name}) vào trạng thái lưu trữ? Dữ liệu hợp đồng và lịch sử vẫn được giữ nguyên trong cơ sở dữ liệu.`}
        confirmLabel="Xác nhận lưu trữ"
        danger
        onConfirm={handleArchive}
        onCancel={() => setArchiveConfirm(false)}
      />

      {resignModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 shadow-xl">
            <div className="flex items-start gap-3 mb-4">
              <div className="w-9 h-9 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                <UserX className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-slate-900">Xác nhận nghỉ việc</h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Nhân viên <strong className="text-slate-900">{emp.employee_code}</strong> —{' '}
                  {emp.full_name}
                </p>
              </div>
            </div>

            <form onSubmit={confirmResignation} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Ngày nghỉ việc *
                </label>
                <input
                  type="date"
                  required
                  value={resignDate}
                  onChange={(e) => setResignDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Lý do nghỉ việc
                </label>
                <textarea
                  rows={3}
                  value={resignReason}
                  onChange={(e) => setResignReason(e.target.value)}
                  placeholder="Ví dụ: Xin nghỉ theo nguyện vọng, chuyển công tác..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                Khi xác nhận, trạng thái làm việc của nhân viên sẽ tự động chuyển sang{' '}
                <strong>Nghỉ việc</strong> và được ghi nhận vào lịch sử công tác.
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={resigning}
                  onClick={() => setResignModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={resigning}
                  className="px-4 py-2 text-xs font-medium text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-60 rounded-lg"
                >
                  {resigning ? 'Đang cập nhật...' : 'Xác nhận nghỉ việc'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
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
    <div className="text-xs font-medium text-slate-500 mb-1">{label}</div>
    {editing && onChange ? (
      <input
        type={type}
        value={value === '—' ? '' : value}
        onChange={(e) => onChange(e.target.value)}
        className={`w-full px-3 py-2 text-sm border border-slate-300 rounded-lg ${
          mono ? 'font-mono' : ''
        }`}
      />
    ) : (
      <div className={`font-medium text-slate-900 ${mono ? 'font-mono' : ''}`}>{value}</div>
    )}
  </div>
);

const SelectField: React.FC<{
  label: string;
  value: string;
  options: string[];
  editing?: boolean;
  onChange?: (val: string) => void;
}> = ({ label, value, options, editing = false, onChange }) => (
  <div>
    <div className="text-xs font-medium text-slate-500 mb-1">{label}</div>
    {editing && onChange ? (
      <select
        value={value === '—' ? options[0] : value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
      >
        {options.map((opt) => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
      </select>
    ) : (
      <div className="font-medium text-slate-900">{value}</div>
    )}
  </div>
);
