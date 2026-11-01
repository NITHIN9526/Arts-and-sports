import React from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '../../lib/api';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { AuditLog } from '../../types';
import { formatDateTime } from '../../lib/utils';

interface AuditResponse {
  logs: AuditLog[];
  total: number;
  page: number;
  limit: number;
}

export function AuditLogPage() {
  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ['audit'],
    queryFn: async () => (await api.get('/audit?page=1&limit=50')).data as AuditResponse
  });

  if (isLoading) return <LoadingSpinner />;

  if (isError) return (
    <div className="space-y-4">
      <h2 className="text-2xl font-bold">Audit Log</h2>
      <div className="card">
        <p className="text-red-600">Unable to load audit logs. Please check your connection and permissions.</p>
        <button type="button" className="btn-primary mt-3" onClick={() => refetch()}>Try again</button>
      </div>
    </div>
  );

  const logs = Array.isArray(data?.logs) ? data.logs : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold">Audit Log</h2>
          <p className="text-sm text-gray-500 mt-1">Review administrative and system activity.</p>
        </div>
        <button type="button" className="btn-secondary" onClick={() => refetch()} disabled={isFetching}>
          {isFetching ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>
      <div className="card !p-0">
        <div className="table-container border-0 rounded-none">
          <table className="table">
            <thead><tr><th>Timestamp</th><th>User</th><th>Action</th><th>Entity</th><th>Details</th></tr></thead>
            <tbody>
              {logs.map(log => (
                <tr key={log.id}>
                  <td className="whitespace-nowrap text-gray-500">{formatDateTime(log.created_at)}</td>
                  <td className="font-medium">{log.username || 'System'}</td>
                  <td><span className="badge badge-gray">{log.action}</span></td>
                  <td>{log.entity_type || '-'} {log.entity_id ? `(#${log.entity_id})` : ''}</td>
                  <td className="text-xs text-gray-500 max-w-xs truncate" title={log.details}>{log.details || '-'}</td>
                </tr>
              ))}
              {!logs.length && <tr><td colSpan={5} className="text-center py-6 text-gray-500">No audit logs found.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="border-t border-gray-100 px-4 py-3 text-sm text-gray-500">
          Showing {logs.length} of {data?.total ?? logs.length} audit entries
        </div>
      </div>
    </div>
  );
}
