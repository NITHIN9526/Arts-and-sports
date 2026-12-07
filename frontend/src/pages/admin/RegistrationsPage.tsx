import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '../../lib/api';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { Registration, Event } from '../../types';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { FilterPanel, FilterConfig } from '../../components/ui/FilterPanel';
import { Pagination } from '../../components/ui/Pagination';
import { exportToExcel, exportToPDF } from '../../lib/exportUtils';
import { Download, FileSpreadsheet, FileText as PdfIcon, CheckCircle, XCircle } from 'lucide-react';
import { DEPARTMENTS, SEMESTERS } from '../../lib/constants';

export function RegistrationsPage() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [activeFilters, setActiveFilters] = useState<Record<string, string>>({});
  const queryClient = useQueryClient();

  const { data: events } = useQuery({ queryKey: ['events-minimal'], queryFn: async () => (await api.get('/events')).data });

  const filterConfig: FilterConfig[] = [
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
    event_id: activeFilters.event_id,
    department: activeFilters.department,
    semester: activeFilters.semester,
    status: activeFilters.status
  };

  const { data, isLoading } = useQuery({
    queryKey: ['registrations-global', queryParams],
    queryFn: async () => (await api.get('/registrations', { params: queryParams })).data
  });

  const approveWithdrawMut = useMutation({
    mutationFn: (r: Registration) => api.put(`/registrations/event/${r.event_id}/student/${r.student_id}`, { status: 'withdrawn' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['registrations-global'] }),
  });

  const rejectWithdrawMut = useMutation({
    mutationFn: (r: Registration) => api.put(`/registrations/event/${r.event_id}/student/${r.student_id}`, { status: 'registered' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['registrations-global'] }),
  });

  const approveRegistrationMut = useMutation({
    mutationFn: (r: Registration) => api.put(`/registrations/event/${r.event_id}/student/${r.student_id}`, { approval_status: 'approved' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['registrations-global'] }),
  });
  const rejectRegistrationMut = useMutation({
    mutationFn: (r: Registration) => api.put(`/registrations/event/${r.event_id}/student/${r.student_id}`, { approval_status: 'rejected' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['registrations-global'] }),
  });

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
        {isLoading ? <LoadingSpinner /> : (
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
                  <div className="text-xs bg-gray-50 rounded-lg p-2.5 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-medium text-gray-900">{r.event_name}</p>
                      <p className="text-gray-500">{r.category_name}</p>
                    </div>
                    <span className={`font-semibold shrink-0 ${r.approval_status === 'approved' ? 'text-emerald-700' : r.approval_status === 'rejected' ? 'text-red-700' : 'text-amber-700'}`}>
                      {r.approval_status || 'approved'}
                    </span>
                  </div>
                  {r.approval_status === 'pending' && r.status === 'registered' && (
                    <div className="grid grid-cols-2 gap-2">
                      <button onClick={() => approveRegistrationMut.mutate(r)} className="btn-sm btn-primary flex items-center justify-center gap-1"><CheckCircle size={14}/> Approve</button>
                      <button onClick={() => rejectRegistrationMut.mutate(r)} className="btn-sm btn-secondary flex items-center justify-center gap-1"><XCircle size={14}/> Reject</button>
                    </div>
                  )}
                  {r.status === 'withdrawal_pending' && (
                    <div className="grid grid-cols-2 gap-2">
                      <button onClick={() => approveWithdrawMut.mutate(r)} className="btn-sm btn-primary flex items-center justify-center gap-1"><CheckCircle size={14}/> Approve Withdraw</button>
                      <button onClick={() => rejectWithdrawMut.mutate(r)} className="btn-sm btn-secondary flex items-center justify-center gap-1"><XCircle size={14}/> Reject Withdraw</button>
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
                      <td><StatusBadge status={r.status} /><div className="text-xs mt-1">Approval: <span className={r.approval_status === 'approved' ? 'text-emerald-700' : r.approval_status === 'rejected' ? 'text-red-700' : 'text-amber-700'}>{r.approval_status || 'approved'}</span></div></td>
                      <td>{new Date(r.registered_at).toLocaleDateString()}</td>
                      <td>
                        {r.approval_status === 'pending' && r.status === 'registered' && (
                          <div className="flex gap-2 mb-2">
                            <button onClick={() => approveRegistrationMut.mutate(r)} className="btn-sm btn-primary flex items-center gap-1"><CheckCircle size={14}/> Approve</button>
                            <button onClick={() => rejectRegistrationMut.mutate(r)} className="btn-sm btn-secondary flex items-center gap-1"><XCircle size={14}/> Reject</button>
                          </div>
                        )}
                        {r.status === 'withdrawal_pending' && (
                          <div className="flex gap-2">
                            <button onClick={() => approveWithdrawMut.mutate(r)} className="btn-sm btn-primary flex items-center gap-1"><CheckCircle size={14}/> Approve</button>
                            <button onClick={() => rejectWithdrawMut.mutate(r)} className="btn-sm btn-secondary flex items-center gap-1"><XCircle size={14}/> Reject</button>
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
    </div>
  );
}
