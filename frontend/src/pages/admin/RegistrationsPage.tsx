import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import api from '../../lib/api';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { Registration, Event } from '../../types';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { FilterPanel, FilterConfig } from '../../components/ui/FilterPanel';
import { Pagination } from '../../components/ui/Pagination';
import { exportToExcel, exportToPDF } from '../../lib/exportUtils';
import { Download, FileSpreadsheet, FileText as PdfIcon, CheckCircle, XCircle, Clock, AlertCircle } from 'lucide-react';
import { DEPARTMENTS, SEMESTERS } from '../../lib/constants';

type PendingAction =
  | { kind: 'approve_reg' | 'reject_reg' | 'approve_withdraw' | 'reject_withdraw'; reg: any }
  | null;

function ApprovalBadge({ status }: { status?: string }) {
  if (status === 'approved') {
    return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200"><CheckCircle size={12} /> Registration Approved</span>;
  }
  if (status === 'rejected') {
    return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-red-50 text-red-700 border border-red-200"><XCircle size={12} /> Registration Rejected</span>;
  }
  return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200"><Clock size={12} /> Waiting for Admin Approval</span>;
}

export function RegistrationsPage() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [activeFilters, setActiveFilters] = useState<Record<string, string>>({});
  const [pendingAction, setPendingAction] = useState<PendingAction>(null);
  const queryClient = useQueryClient();

  const { data: events } = useQuery({ queryKey: ['events-minimal'], queryFn: async () => (await api.get('/events')).data });

  const filterConfig: FilterConfig[] = [
    { key: 'approval_status', label: 'Approval', options: [
      { label: 'Waiting for Admin Approval', value: 'pending' },
      { label: 'Registration Approved', value: 'approved' },
      { label: 'Registration Rejected', value: 'rejected' },
    ]},
    { key: 'event_id', label: 'Event', options: events?.map((e: Event) => ({ label: e.name, value: e.id.toString() })) || [] },
    { key: 'department', label: 'Department', options: DEPARTMENTS.map(d => ({ label: d.name, value: d.code })) },
    { key: 'semester', label: 'Semester', options: SEMESTERS.map(s => ({ label: `Semester ${s}`, value: s.toString() })) },
    { key: 'status', label: 'Status', options: [
      { label: 'Registered', value: 'registered' }, { label: 'Confirmed', value: 'confirmed' },
      { label: 'Pending Group', value: 'pending_group' }, { label: 'Withdrawn', value: 'withdrawn' },
      { label: 'Withdrawal Pending', value: 'withdrawal_pending' }
    ]}
  ];

  const queryParams = { 
    page, limit: 20, search, 
    approval_status: activeFilters.approval_status,
    event_id: activeFilters.event_id,
    department: activeFilters.department,
    semester: activeFilters.semester,
    status: activeFilters.status
  };

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['registrations-global', queryParams],
    queryFn: async () => (await api.get('/registrations', { params: queryParams })).data
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['registrations-global'] });
    queryClient.invalidateQueries({ queryKey: ['events-minimal'] });
    queryClient.invalidateQueries({ queryKey: ['events'] });
    queryClient.invalidateQueries({ queryKey: ['eventParticipants'] });
    queryClient.invalidateQueries({ queryKey: ['event'] });
  };

  const approveWithdrawMut = useMutation({
    mutationFn: (r: Registration) => api.put(`/registrations/event/${r.event_id}/student/${r.student_id}`, { status: 'withdrawn' }),
    onSuccess: () => { toast.success('Withdrawal approved'); setPendingAction(null); invalidateAll(); },
    onError: (err: any) => toast.error(err.response?.data?.error || 'Failed to approve withdrawal'),
  });

  const rejectWithdrawMut = useMutation({
    mutationFn: (r: Registration) => api.put(`/registrations/event/${r.event_id}/student/${r.student_id}`, { status: 'registered' }),
    onSuccess: () => { toast.success('Withdrawal rejected'); setPendingAction(null); invalidateAll(); },
    onError: (err: any) => toast.error(err.response?.data?.error || 'Failed to reject withdrawal'),
  });

  const approveRegistrationMut = useMutation({
    mutationFn: (r: Registration) => api.put(`/registrations/event/${r.event_id}/student/${r.student_id}`, { approval_status: 'approved' }),
    onSuccess: () => { toast.success('Registration approved and student notified'); setPendingAction(null); invalidateAll(); },
    onError: (err: any) => toast.error(err.response?.data?.error || 'Failed to approve registration'),
  });
  const rejectRegistrationMut = useMutation({
    mutationFn: (r: Registration) => api.put(`/registrations/event/${r.event_id}/student/${r.student_id}`, { approval_status: 'rejected' }),
    onSuccess: () => { toast.success('Registration rejected and student notified'); setPendingAction(null); invalidateAll(); },
    onError: (err: any) => toast.error(err.response?.data?.error || 'Failed to reject registration'),
  });

  const isMutating = approveRegistrationMut.isPending || rejectRegistrationMut.isPending || approveWithdrawMut.isPending || rejectWithdrawMut.isPending;

  const confirmDialogConfig = (() => {
    if (!pendingAction) return null;
    const { kind, reg } = pendingAction;
    if (kind === 'approve_reg') return { title: 'Approve Registration', message: `Approve ${reg.student_name}'s registration for "${reg.event_name}"?`, confirmLabel: 'Approve Registration', variant: 'warning' as const, onConfirm: () => approveRegistrationMut.mutate(reg) };
    if (kind === 'reject_reg') return { title: 'Reject Registration', message: `Reject ${reg.student_name}'s registration for "${reg.event_name}"? Rejected students cannot participate.`, confirmLabel: 'Reject Registration', variant: 'danger' as const, onConfirm: () => rejectRegistrationMut.mutate(reg) };
    if (kind === 'approve_withdraw') return { title: 'Approve Withdrawal', message: `Approve ${reg.student_name}'s withdrawal from "${reg.event_name}"?`, confirmLabel: 'Approve Withdrawal', variant: 'warning' as const, onConfirm: () => approveWithdrawMut.mutate(reg) };
    return { title: 'Reject Withdrawal', message: `Reject ${reg.student_name}'s withdrawal request from "${reg.event_name}"?`, confirmLabel: 'Reject Withdrawal', variant: 'danger' as const, onConfirm: () => rejectWithdrawMut.mutate(reg) };
  })();

  const fetchAllFiltered = async () => {
    const res = await api.get('/registrations', { params: { ...queryParams, limit: 10000, page: 1 } });
    return res.data.data;
  };

  const exportColumns = [
    { header: 'Student Name', key: 'student_name' },
    { header: 'PRN', key: 'prn' },
    { header: 'Chest #', key: 'chest_number' },
    { header: 'Department', key: 'department' },
    { header: 'Sem', key: 'semester' },
    { header: 'Event', key: 'event_name' },
    { header: 'Status', key: 'status' }
  ];

  const getFilterSubtitle = () => {
    const parts = [];
    if (search) parts.push(`Search: ${search}`);
    if (activeFilters.event_id) {
      const evt = events?.find((e: Event) => e.id.toString() === activeFilters.event_id);
      if (evt) parts.push(`Event: ${evt.name}`);
    }
    if (activeFilters.department) parts.push(`Dept: ${activeFilters.department}`);
    if (activeFilters.semester) parts.push(`Sem: ${activeFilters.semester}`);
    if (activeFilters.status) parts.push(`Status: ${activeFilters.status}`);
    return parts.join(' | ') || 'All Registrations';
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <h2 className="text-2xl font-bold">Registrations</h2>
        <div className="flex gap-2">
          <div className="dropdown relative group">
            <button className="btn-secondary flex items-center gap-2"><Download size={16} /> Export Filtered</button>
            <div className="absolute right-0 mt-2 w-48 bg-white border rounded-lg shadow-lg opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-50">
              <button onClick={async () => exportToExcel(await fetchAllFiltered(), exportColumns, 'Filtered_Registrations')} className="w-full text-left px-4 py-2 hover:bg-gray-50 flex items-center gap-2 text-sm"><FileSpreadsheet size={16}/> Export Excel</button>
              <button onClick={async () => exportToPDF(await fetchAllFiltered(), exportColumns, 'Filtered_Registrations', 'Registrations Report', getFilterSubtitle())} className="w-full text-left px-4 py-2 hover:bg-gray-50 flex items-center gap-2 text-sm"><PdfIcon size={16}/> Export PDF</button>
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          { value: '', label: 'All Registrations' },
          { value: 'pending', label: `Pending Approval${typeof data?.pendingCount === 'number' ? ` (${data.pendingCount})` : ''}` },
          { value: 'approved', label: 'Approved' },
          { value: 'rejected', label: 'Rejected' },
        ].map(tab => {
          const active = (activeFilters.approval_status || '') === tab.value;
          return (
            <button
              key={tab.value || 'all'}
              type="button"
              onClick={() => {
                setActiveFilters(prev => {
                  const next = { ...prev };
                  if (tab.value) next.approval_status = tab.value;
                  else delete next.approval_status;
                  return next;
                });
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors ${active ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'}`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <FilterPanel 
        search={search}
        onSearchChange={v => { setSearch(v); setPage(1); }}
        filters={filterConfig}
        activeFilters={activeFilters}
        onFilterChange={(k, v) => { setActiveFilters(prev => ({...prev, [k]: v})); setPage(1); }}
        onClearFilters={() => { setActiveFilters({}); setSearch(''); setPage(1); }}
        totalResults={data?.total}
        searchPlaceholder="Search student name, PRN, event name..."
      />

      <div className="card !p-0">
        {isLoading ? <LoadingSpinner /> : isError ? (
          <div className="p-8 text-center space-y-3">
            <AlertCircle className="mx-auto text-red-500" size={28} />
            <p className="text-sm text-gray-700 font-medium">Failed to load registrations.</p>
            <button type="button" onClick={() => refetch()} className="btn-secondary btn-sm">Retry</button>
          </div>
        ) : (
          <>
            <div className="md:hidden divide-y divide-gray-100">
              {data?.data?.map((r: any) => (
                <article key={r.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-gray-900">{r.student_name}</p>
                      <p className="text-xs text-gray-500 font-mono">Chest: {r.chest_number || '-'} · {r.prn}</p>
                      <p className="text-xs text-gray-500">{r.department} (Sem {r.semester})</p>
                    </div>
                    <StatusBadge status={r.status} />
                  </div>
                  <div className="text-xs bg-gray-50 rounded-lg p-2.5 flex items-center justify-between gap-2 flex-wrap">
                    <div>
                      <p className="font-medium text-gray-900">{r.event_name}</p>
                      <p className="text-gray-500">{r.category_name}</p>
                    </div>
                    <ApprovalBadge status={r.approval_status} />
                  </div>
                  {r.approval_status === 'pending' && r.status === 'registered' && (
                    <div className="grid grid-cols-2 gap-2">
                      <button type="button" disabled={isMutating} onClick={() => setPendingAction({ kind: 'approve_reg', reg: r })} className="btn-sm btn-primary flex items-center justify-center gap-1 disabled:opacity-50"><CheckCircle size={14}/> Approve</button>
                      <button type="button" disabled={isMutating} onClick={() => setPendingAction({ kind: 'reject_reg', reg: r })} className="btn-sm btn-secondary flex items-center justify-center gap-1 disabled:opacity-50"><XCircle size={14}/> Reject</button>
                    </div>
                  )}
                  {r.status === 'withdrawal_pending' && (
                    <div className="grid grid-cols-2 gap-2">
                      <button type="button" disabled={isMutating} onClick={() => setPendingAction({ kind: 'approve_withdraw', reg: r })} className="btn-sm btn-primary flex items-center justify-center gap-1 disabled:opacity-50"><CheckCircle size={14}/> Approve Withdraw</button>
                      <button type="button" disabled={isMutating} onClick={() => setPendingAction({ kind: 'reject_withdraw', reg: r })} className="btn-sm btn-secondary flex items-center justify-center gap-1 disabled:opacity-50"><XCircle size={14}/> Reject Withdraw</button>
                    </div>
                  )}
                </article>
              ))}
              {!data?.data?.length && <p className="text-center py-8 text-sm text-gray-500">No registrations found</p>}
            </div>

            <div className="hidden md:block table-container border-0 rounded-none">
              <table className="table">
                <thead><tr><th>Student</th><th>PRN / Dept</th><th>Event</th><th>Status</th><th>Date</th><th>Actions</th></tr></thead>
                <tbody>
                  {data?.data?.map((r: any) => (
                    <tr key={r.id}>
                      <td>
                        <div className="font-medium">{r.student_name}</div>
                        <div className="text-xs text-gray-500 font-mono">Chest: {r.chest_number || '-'}</div>
                      </td>
                      <td>
                        <div className="font-mono text-xs">{r.prn}</div>
                        <div className="text-xs text-gray-500">{r.department} (Sem {r.semester})</div>
                      </td>
                      <td>
                        <div className="font-medium">{r.event_name}</div>
                        <div className="text-xs text-gray-500">{r.category_name}</div>
                      </td>
                      <td>
                        <div className="space-y-1">
                          <StatusBadge status={r.status} />
                          <div><ApprovalBadge status={r.approval_status} /></div>
                        </div>
                      </td>
                      <td>{new Date(r.registered_at).toLocaleDateString()}</td>
                      <td>
                        {r.approval_status === 'pending' && r.status === 'registered' && (
                          <div className="flex gap-2 mb-2">
                            <button type="button" disabled={isMutating} onClick={() => setPendingAction({ kind: 'approve_reg', reg: r })} className="btn-sm btn-primary flex items-center gap-1 disabled:opacity-50"><CheckCircle size={14}/> Approve</button>
                            <button type="button" disabled={isMutating} onClick={() => setPendingAction({ kind: 'reject_reg', reg: r })} className="btn-sm btn-secondary flex items-center gap-1 disabled:opacity-50"><XCircle size={14}/> Reject</button>
                          </div>
                        )}
                        {r.status === 'withdrawal_pending' && (
                          <div className="flex gap-2">
                            <button type="button" disabled={isMutating} onClick={() => setPendingAction({ kind: 'approve_withdraw', reg: r })} className="btn-sm btn-primary flex items-center gap-1 disabled:opacity-50"><CheckCircle size={14}/> Approve</button>
                            <button type="button" disabled={isMutating} onClick={() => setPendingAction({ kind: 'reject_withdraw', reg: r })} className="btn-sm btn-secondary flex items-center gap-1 disabled:opacity-50"><XCircle size={14}/> Reject</button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                  {!data?.data?.length && <tr><td colSpan={6} className="text-center py-8 text-gray-500">No registrations found</td></tr>}
                </tbody>
              </table>
            </div>
            <Pagination page={page} total={data?.total || 0} limit={20} onChange={setPage} />
          </>
        )}
      </div>

      {confirmDialogConfig && (
        <ConfirmDialog
          isOpen={!!confirmDialogConfig}
          onClose={() => { if (!isMutating) setPendingAction(null); }}
          onConfirm={confirmDialogConfig.onConfirm}
          title={confirmDialogConfig.title}
          message={confirmDialogConfig.message}
          confirmLabel={confirmDialogConfig.confirmLabel}
          variant={confirmDialogConfig.variant}
          isLoading={isMutating}
        />
      )}
    </div>
  );
}
