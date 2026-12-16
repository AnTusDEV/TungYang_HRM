import React from 'react';
import { AlertTriangle } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  message,
  confirmLabel = 'Xác nhận',
  danger = false,
  loading = false,
  onConfirm,
  onCancel,
}) => {
  return (
    <AlertDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !loading) onCancel();
      }}
    >
      <AlertDialogContent className="sm:max-w-md p-6">
        <AlertDialogHeader>
          <div className="flex items-start gap-3">
            <div
              className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                danger
                  ? 'bg-rose-50 text-rose-700'
                  : 'bg-[#FEF3C7] text-[#991B1B]'
              }`}
            >
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="text-left">
              <AlertDialogTitle className="text-base font-semibold text-foreground">
                {title}
              </AlertDialogTitle>
              <AlertDialogDescription className="mt-1 leading-relaxed">
                {message}
              </AlertDialogDescription>
            </div>
          </div>
        </AlertDialogHeader>
        <AlertDialogFooter className="mt-2 -mx-6 -mb-6 px-6 py-4">
          <AlertDialogCancel disabled={loading} onClick={onCancel}>
            Hủy
          </AlertDialogCancel>
          <AlertDialogAction
            disabled={loading}
            onClick={onConfirm}
            variant={danger ? 'destructive' : 'default'}
            className={
              danger
                ? 'bg-rose-600 text-white hover:bg-rose-700'
                : 'bg-[#991B1B] text-white hover:bg-[#7F1D1D]'
            }
          >
            {loading ? 'Đang xử lý...' : confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};
