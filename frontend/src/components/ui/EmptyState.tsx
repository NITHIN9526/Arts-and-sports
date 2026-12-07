import React from 'react';
import { Inbox } from 'lucide-react';
export function EmptyState({
  message = 'No data found',
  title,
  description,
  icon: Icon = Inbox,
}: {
  message?: string;
  title?: string;
  description?: string;
  icon?: any;
}) {
  return (
    <div className="flex flex-col items-center justify-center py-12 text-center text-gray-400 px-4">
      <Icon size={44} className="mb-3 opacity-40" />
      <p className="text-lg font-medium text-gray-600">{title || message}</p>
      {description && <p className="text-sm mt-1 max-w-md text-gray-500">{description}</p>}
    </div>
  );
}
