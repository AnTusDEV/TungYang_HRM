import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  MinusCircle,
  ShieldCheck,
  UserCheck,
  UserCog,
  UserRound,
  XCircle,
} from 'lucide-react';
import type { UserRole } from '../types/hrm.ts';

export const RoleAvatar: React.FC<{ role: UserRole | string; size?: 'sm' | 'md' }> = ({
  role,
  size = 'md',
}) => {
  const sizeClass = size === 'sm' ? 'w-7 h-7' : 'w-8 h-8';
  const iconSize = size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4';

  switch (role) {
    case 'admin':
      return (
        <span
          className={`${sizeClass} rounded-full bg-[#991B1B] text-[#F4B400] ring-1 ring-[#F4B400]/60 flex items-center justify-center shrink-0 shadow-xs`}
          aria-hidden="true"
        >
          <ShieldCheck className={iconSize} />
        </span>
      );
    case 'hcns':
      return (
        <span
          className={`${sizeClass} rounded-full bg-[#F4B400] text-[#450A0A] flex items-center justify-center shrink-0 shadow-xs`}
          aria-hidden="true"
        >
          <UserCheck className={iconSize} />
        </span>
      );
    case 'department_manager':
      return (
        <span
          className={`${sizeClass} rounded-full bg-[#FEF3C7] text-[#991B1B] border border-[#F4B400]/60 flex items-center justify-center shrink-0 shadow-xs`}
          aria-hidden="true"
        >
          <UserCog className={iconSize} />
        </span>
      );
    default:
      return (
        <span
          className={`${sizeClass} rounded-full bg-stone-200 text-stone-700 border border-stone-300 flex items-center justify-center shrink-0`}
          aria-hidden="true"
        >
          <UserRound className={iconSize} />
        </span>
      );
  }
};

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
      className={`${sizeClass} rounded-lg bg-[#FEF3C7]/60 border border-[#F4B400]/40 text-[#991B1B] font-semibold flex items-center justify-center shrink-0 select-none`}
      aria-hidden="true"
    >
      {initials || <UserRound className="w-4 h-4 text-[#991B1B]" />}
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
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B45309] whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          <span>{status}</span>
        </span>
      );
    case 'Nghỉ việc':
    case 'Hết hạn':
    case 'Chưa nhận':
    case 'Ngừng sử dụng':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#991B1B] whitespace-nowrap">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>{status}</span>
        </span>
      );
    case 'Đã thanh lý':
    case 'Đã chốt sổ':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground whitespace-nowrap">
          <XCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{status}</span>
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground whitespace-nowrap">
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
