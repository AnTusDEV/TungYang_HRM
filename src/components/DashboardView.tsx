import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  FileWarning,
  RefreshCw,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { DashboardMetrics } from '../types/hrm.ts';

interface DashboardViewProps {
  onOpenEmployee: (id: number, initialTab?: 'work' | 'contract') => void;
  onNavigateEmployees: (statusFilter?: string) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  onOpenEmployee,
  onNavigateEmployees,
}) => {
  const [data, setData] = useState<DashboardMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadDashboard() {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<DashboardMetrics>('/api/dashboard');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải dữ liệu tổng quan.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadDashboard();
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
          <div className="h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-white border border-rose-200 rounded-xl p-6 text-center">
        <p className="text-sm text-rose-700 mb-3">{error || 'Không có dữ liệu tổng quan.'}</p>
        <button
          type="button"
          onClick={loadDashboard}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800"
        >
          <RefreshCw className="w-4 h-4" />
          Thử lại
        </button>
      </div>
    );
  }

  const kpiCards = [
    {
      label: 'Tổng số nhân viên',
      value: data.kpis.totalEmployees,
      sub: 'Toàn bộ hồ sơ đang quản lý',
      icon: Users,
      tone: 'text-slate-900',
      onClick: () => onNavigateEmployees(''),
    },
    {
      label: 'Đang làm việc',
      value: data.kpis.activeEmployees,
      sub: 'Nhân sự chính thức',
      icon: UserCheck,
      tone: 'text-emerald-700',
      onClick: () => onNavigateEmployees('Đang làm việc'),
    },
    {
      label: 'Nhân viên thử việc',
      value: data.kpis.probationEmployees,
      sub: 'Đang trong thời gian thử việc',
      icon: CalendarClock,
      tone: 'text-amber-700',
      onClick: () => onNavigateEmployees('Thử việc'),
    },
    {
      label: 'Nhân viên nghỉ việc',
      value: data.kpis.resignedEmployees,
      sub: 'Đã hoàn tất nghỉ việc',
      icon: UserMinus,
      tone: 'text-slate-600',
      onClick: () => onNavigateEmployees('Nghỉ việc'),
    },
    {
      label: 'Nhân viên mới trong tháng',
      value: data.kpis.newHiresThisMonth,
      sub: 'Tiếp nhận trong tháng hiện tại',
      icon: UserPlus,
      tone: 'text-blue-700',
      onClick: () => onNavigateEmployees(''),
    },
    {
      label: 'Hợp đồng sắp hết hạn',
      value: data.kpis.expiringContractsCount,
      sub: 'Hết hạn trong 30 ngày tới',
      icon: AlertTriangle,
      tone: data.kpis.expiringContractsCount > 0 ? 'text-rose-700' : 'text-slate-900',
      onClick: () => onNavigateEmployees(''),
    },
    {
      label: 'Chưa hoàn thiện hồ sơ',
      value: data.kpis.incompleteProfilesCount,
      sub: 'Thiếu hoặc cần bổ sung giấy tờ',
      icon: FileWarning,
      tone: data.kpis.incompleteProfilesCount > 0 ? 'text-amber-700' : 'text-slate-900',
      onClick: () => onNavigateEmployees(''),
    },
    {
      label: 'Sắp đến hạn đánh giá thử việc',
      value: data.kpis.probationDueCount,
      sub: 'Trong vòng 15 ngày tới',
      icon: CalendarClock,
      tone: data.kpis.probationDueCount > 0 ? 'text-blue-700' : 'text-slate-900',
      onClick: () => onNavigateEmployees('Thử việc'),
    },
  ];

  const maxDeptCount = Math.max(1, ...data.byDepartment.map((d) => d.count));
  const totalGender = Math.max(1, data.byGender.reduce((sum, g) => sum + g.count, 0));
  const totalStatus = Math.max(1, data.byStatus.reduce((sum, s) => sum + s.count, 0));
  const maxMovement = Math.max(
    1,
    ...data.monthlyMovement.map((m) => Math.max(m.hires, m.terminations)),
  );

  const statusColors: Record<string, string> = {
    'Đang làm việc': '#15803d',
    'Thử việc': '#d97706',
    'Tạm nghỉ': '#64748b',
    'Nghỉ việc': '#be123c',
  };

  let cumulativePct = 0;
  const donutSegments = data.byStatus.map((s) => {
    const pct = (s.count / totalStatus) * 100;
    const start = cumulativePct;
    cumulativePct += pct;
    return {
      ...s,
      pct,
      start,
      color: statusColors[s.status] || '#334155',
    };
  });

  return (
    <div className="space-y-6">
      {/* 8 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={card.onClick}
              className="text-left bg-white border border-slate-200 rounded-xl p-5 hover:border-slate-300 transition-colors flex flex-col justify-between"
            >
              <div className="flex items-start justify-between gap-3">
                <span className="text-xs font-medium text-slate-500">{card.label}</span>
                <Icon className="w-4 h-4 text-slate-400 shrink-0" />
              </div>
              <div className={`mt-2 text-2xl font-bold font-mono tabular-nums ${card.tone}`}>
                {card.value}
              </div>
              <div className="mt-1 text-xs text-slate-500">{card.sub}</div>
            </button>
          );
        })}
      </div>

      {/* 4 Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Chart 1: Nhân viên theo phòng ban */}
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Nhân viên đang làm việc theo phòng ban
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Phân bổ nhân sự hiện tại trên toàn nhà máy
              </p>
            </div>
          </div>
          <div className="space-y-3">
            {data.byDepartment.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center">Chưa có dữ liệu phòng ban.</p>
            ) : (
              data.byDepartment.map((dept) => {
                const widthPct = Math.round((dept.count / maxDeptCount) * 100);
                return (
                  <div key={dept.name} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700 truncate pr-2">{dept.name}</span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        {dept.count}
                      </span>
                    </div>
                    <div className="w-full h-2.5 bg-slate-100 rounded-sm overflow-hidden">
                      <div
                        className="h-full bg-blue-700 rounded-sm transition-all"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Chart 2: Tỷ lệ theo trạng thái làm việc */}
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-slate-900">
              Tỷ lệ nhân viên theo trạng thái làm việc
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Tổng hợp toàn bộ {data.kpis.totalEmployees} hồ sơ nhân sự
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-center gap-6 py-2">
            <div className="relative w-40 h-40 shrink-0">
              <svg viewBox="0 0 36 36" className="w-full h-full -rotate-90">
                <circle
                  cx="18"
                  cy="18"
                  r="15.915"
                  fill="transparent"
                  stroke="#f1f5f9"
                  strokeWidth="4"
                />
                {donutSegments.map((seg) => (
                  <circle
                    key={seg.status}
                    cx="18"
                    cy="18"
                    r="15.915"
                    fill="transparent"
                    stroke={seg.color}
                    strokeWidth="4"
                    strokeDasharray={`${seg.pct} ${100 - seg.pct}`}
                    strokeDashoffset={-seg.start}
                  />
                ))}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-xl font-bold font-mono tabular-nums text-slate-900">
                  {data.kpis.totalEmployees}
                </span>
                <span className="text-xs text-slate-500">Nhân sự</span>
              </div>
            </div>

            <div className="flex-1 w-full space-y-2.5">
              {donutSegments.map((seg) => (
                <div
                  key={seg.status}
                  className="flex items-center justify-between text-sm border-b border-slate-100 pb-2 last:border-b-0"
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className="w-2.5 h-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: seg.color }}
                    />
                    <span className="text-slate-700 font-medium">{seg.status}</span>
                  </div>
                  <div className="flex items-center gap-3 font-mono tabular-nums text-xs">
                    <span className="font-semibold text-slate-900">{seg.count}</span>
                    <span className="text-slate-500 w-11 text-right">{seg.pct.toFixed(1)}%</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Chart 3: Cơ cấu giới tính */}
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-slate-900">Số lượng nhân viên theo giới tính</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Tính trên nhân sự đang làm việc và thử việc
            </p>
          </div>
          <div className="space-y-4 py-2">
            {data.byGender.map((g) => {
              const pct = ((g.count / totalGender) * 100).toFixed(1);
              const barColor =
                g.gender === 'Nam'
                  ? 'bg-blue-700'
                  : g.gender === 'Nữ'
                    ? 'bg-slate-600'
                    : 'bg-slate-400';
              return (
                <div key={g.gender} className="space-y-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium text-slate-700">{g.gender}</span>
                    <span className="font-mono tabular-nums text-xs text-slate-700">
                      <strong className="text-slate-900">{g.count}</strong> · {pct}%
                    </span>
                  </div>
                  <div className="w-full h-3 bg-slate-100 rounded-sm overflow-hidden">
                    <div className={`h-full ${barColor} rounded-sm`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Chart 4: Biến động nhân sự theo tháng */}
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Biến động nhân sự 6 tháng gần nhất
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">So sánh tuyển mới và nghỉ việc theo tháng</p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 bg-blue-700 rounded-xs" />
                Tuyển mới
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 bg-rose-600 rounded-xs" />
                Nghỉ việc
              </span>
            </div>
          </div>

          <div className="grid grid-cols-6 gap-3 pt-4 items-end h-44 border-b border-slate-200 pb-2">
            {data.monthlyMovement.map((m) => {
              const hireH = Math.round((m.hires / maxMovement) * 100);
              const termH = Math.round((m.terminations / maxMovement) * 100);
              return (
                <div key={m.month} className="flex flex-col items-center h-full justify-end gap-1.5">
                  <div className="flex items-end gap-1.5 h-28 w-full justify-center">
                    <div className="flex flex-col items-center justify-end h-full">
                      <span className="text-[11px] font-mono tabular-nums text-slate-600 mb-0.5">
                        {m.hires}
                      </span>
                      <div
                        className="w-4 bg-blue-700 rounded-t-xs min-h-[2px]"
                        style={{ height: `${Math.max(4, hireH)}%` }}
                      />
                    </div>
                    <div className="flex flex-col items-center justify-end h-full">
                      <span className="text-[11px] font-mono tabular-nums text-slate-600 mb-0.5">
                        {m.terminations}
                      </span>
                      <div
                        className="w-4 bg-rose-600 rounded-t-xs min-h-[2px]"
                        style={{ height: `${Math.max(4, termH)}%` }}
                      />
                    </div>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-slate-500">{m.month}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Actionable Alert Lists */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Expiring Contracts */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Hợp đồng sắp hết hạn (30 ngày tới)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Cần rà soát gia hạn hoặc chuyển đổi loại hợp đồng
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums font-semibold text-rose-700">
              {data.expiringContracts.length} hồ sơ
            </span>
          </div>
          {data.expiringContracts.length === 0 ? (
            <div className="p-6 text-sm text-slate-500 text-center">
              Không có hợp đồng sắp hết hạn trong 30 ngày tới.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.expiringContracts.map((c) => (
                <button
                  key={`${c.employee_id}-${c.contract_number}`}
                  type="button"
                  onClick={() => onOpenEmployee(c.employee_id, 'contract')}
                  className="w-full px-6 py-3 text-left hover:bg-slate-50 transition-colors flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 truncate">
                      <span className="font-mono text-slate-500 mr-2">{c.employee_code}</span>
                      {c.full_name}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {c.department_name} · {c.contract_type} · Hết hạn {c.end_date}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs font-mono tabular-nums font-semibold text-rose-700">
                      Còn {c.days_remaining} ngày
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Probation Evaluations Due */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Nhân viên sắp đến hạn đánh giá thử việc
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Phối hợp trưởng bộ phận đánh giá kết quả thử việc
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums font-semibold text-blue-700">
              {data.probationDueList.length} hồ sơ
            </span>
          </div>
          {data.probationDueList.length === 0 ? (
            <div className="p-6 text-sm text-slate-500 text-center">
              Không có nhân viên sắp đến hạn đánh giá thử việc.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.probationDueList.map((p) => (
                <button
                  key={p.employee_id}
                  type="button"
                  onClick={() => onOpenEmployee(p.employee_id, 'work')}
                  className="w-full px-6 py-3 text-left hover:bg-slate-50 transition-colors flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 truncate">
                      <span className="font-mono text-slate-500 mr-2">{p.employee_code}</span>
                      {p.full_name}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {p.department_name} · {p.work_unit_name} · Kết thúc {p.probation_end_date}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs font-mono tabular-nums font-semibold text-amber-700">
                      {p.days_remaining <= 0
                        ? `Quá ${Math.abs(p.days_remaining)} ngày`
                        : `Còn ${p.days_remaining} ngày`}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
