import React from 'react';
import { Inbox } from 'lucide-react';
export function EmptyState({ message = 'No data found', description }: { message?: string; description?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-gray-400">
      <Inbox size={48} className="mb-4 opacity-40" />
      <p className="text-lg font-medium text-gray-500">{message}</p>
      {description && <p className="text-sm mt-1">{description}</p>}
    </div>
  );
}
