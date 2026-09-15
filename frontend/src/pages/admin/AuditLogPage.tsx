import React from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '../../lib/api';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { AuditLog } from '../../types';
import { formatDateTime } from '../../lib/utils';

export function AuditLogPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['audit'],
    queryFn: async () => (await api.get('/audit')).data as AuditLog[]
  });

  if (isLoading) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold">Audit Log</h2>
      <div className="card !p-0">
        <div className="table-container border-0 rounded-none">
          <table className="table">
            <thead><tr><th>Timestamp</th><th>User</th><th>Action</th><th>Entity</th><th>Details</th></tr></thead>
            <tbody>
              {data?.map(log => (
                <tr key={log.id}>
                  <td className="whitespace-nowrap text-gray-500">{formatDateTime(log.created_at)}</td>
                  <td className="font-medium">{log.username || 'System'}</td>
                  <td><span className="badge badge-gray">{log.action}</span></td>
                  <td>{log.entity_type} {log.entity_id ? `(#${log.entity_id})` : ''}</td>
                  <td className="text-xs text-gray-500 max-w-xs truncate" title={log.details}>{log.details || '-'}</td>
                </tr>
              ))}
              {!data?.length && <tr><td colSpan={5} className="text-center py-4">No audit logs</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
