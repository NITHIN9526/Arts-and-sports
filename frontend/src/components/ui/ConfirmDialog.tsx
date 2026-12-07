import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { Modal } from './Modal';

interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  confirmLabel?: string;
  variant?: 'danger' | 'warning';
  isLoading?: boolean;
}

export function ConfirmDialog({ isOpen, onClose, onConfirm, title, message, confirmLabel = 'Confirm', variant = 'danger', isLoading }: ConfirmDialogProps) {
  const safeClose = () => {
    if (!isLoading) onClose();
  };
  return (
    <Modal isOpen={isOpen} onClose={safeClose} title={title} size="sm">
      <div className="flex gap-4">
        <div className="flex-shrink-0 w-12 h-12 bg-red-100 rounded-full flex items-center justify-center">
          <AlertTriangle className="text-red-600" size={24} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-gray-600 break-words">{message}</p>
          <div className="flex gap-3 mt-4">
            <button type="button" onClick={safeClose} disabled={isLoading} className="btn-secondary flex-1">Cancel</button>
            <button type="button" onClick={onConfirm} disabled={isLoading}
              className={`flex-1 btn ${variant === 'danger' ? 'btn-danger' : 'btn-warning'}`}>
              {isLoading ? 'Processing...' : confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
