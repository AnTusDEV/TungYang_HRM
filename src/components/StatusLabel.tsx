import React from 'react';
import { AlertTriangle, CheckCircle2, Clock, MinusCircle, UserRound, XCircle } from 'lucide-react';

export const NeutralAvatar: React.FC<{ name: string; size?: 'sm' | 'md' | 'lg' }> = ({
  name,
  size = 'sm',
}) => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const initials =
    parts.length >= 2
      ? `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
      : (parts[0]?.slice(0, 2) || '').toUpperCase();

  const sizeClass =
    size === 'lg'
      ? 'w-12 h-12 text-base'
      : size === 'md'
        ? 'w-9 h-9 text-xs'
        : 'w-8 h-8 text-xs';

  return (
    <div
      className={`${sizeClass} rounded-lg bg-slate-100 border border-slate-200 text-slate-700 font-semibold flex items-center justify-center shrink-0 select-none`}
      aria-hidden="true"
    >
      {initials || <UserRound className="w-4 h-4 text-slate-500" />}
    </div>
  );
};

export const StatusLabel: React.FC<{ status: string }> = ({ status }) => {
  switch (status) {
    case 'Đang làm việc':
    case 'Hiệu lực':
    case 'Đang tham gia':
    case 'Đã nhận':
    case 'Hoạt động':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>{status}</span>
        </span>
      );
    case 'Thử việc':
    case 'Sắp hết hạn':
    case 'Cần bổ sung':
    case 'Tạm nghỉ':
    case 'Tạm dừng':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          <span>{status}</span>
        </span>
      );
    case 'Nghỉ việc':
    case 'Hết hạn':
    case 'Chưa nhận':
    case 'Ngừng sử dụng':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-700 whitespace-nowrap">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>{status}</span>
        </span>
      );
    case 'Đã thanh lý':
    case 'Đã chốt sổ':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 whitespace-nowrap">
          <XCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{status}</span>
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 whitespace-nowrap">
          <MinusCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{status}</span>
        </span>
      );
  }
};

export const ROLE_LABELS: Record<string, string> = {
  admin: 'Admin',
  hcns: 'HCNS',
  department_manager: 'Quản lý phòng ban',
  viewer: 'Người xem',
};
