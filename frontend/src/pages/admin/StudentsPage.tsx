import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { SearchInput } from '../../components/ui/SearchInput';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { Pagination } from '../../components/ui/Pagination';
import api from '../../lib/api';
import { Student } from '../../types';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { X, Download, UserPlus, RotateCcw, Trash2, FileText as PdfIcon, FileSpreadsheet, Eye } from 'lucide-react';
import { DEPARTMENTS, SEMESTERS } from '../../lib/constants';
import { exportToExcel, exportToPDF } from '../../lib/exportUtils';
import { FilterPanel, FilterConfig } from '../../components/ui/FilterPanel';
import { useAuthStore } from '../../store/authStore';

function AddStudentModal({ onClose, departmentCode }: { onClose: () => void; departmentCode?: string }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ name: '', prn: '', admission_number: '', class_course: departmentCode || '', division: '', semester: '1', gender: '', phone: '', email: '' });

  const mut = useMutation({
    mutationFn: () => api.post('/students', form),
    onSuccess: (res) => {
      toast.success(`Student created! Username: ${res.data.username}, Chest: ${res.data.chest_number}, Default password: 123`);
      queryClient.invalidateQueries({ queryKey: ['students'] });
      onClose();
    },
    onError: (err: any) => toast.error(err.response?.data?.error || 'Failed to add student')
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between p-6 border-b">
          <h2 className="text-xl font-bold flex items-center gap-2"><UserPlus size={20} /> Add Student</h2>
          <button onClick={onClose} className="p-1 hover:bg-gray-100 rounded-lg"><X size={20} /></button>
        </div>
        <div className="p-6 overflow-y-auto flex-1 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2"><label className="form-label">Full Name *</label><input className="form-input" value={form.name} onChange={e => setForm({...form, name: e.target.value})} placeholder="JOHN DOE" /></div>
          <div><label className="form-label">PRN *</label><input className="form-input" value={form.prn} onChange={e => setForm({...form, prn: e.target.value})} /></div>
          <div><label className="form-label">Admission Number</label><input className="form-input" value={form.admission_number} onChange={e => setForm({...form, admission_number: e.target.value})} /></div>
          <div>
            <label className="form-label">Department *</label>
            <select disabled={!!departmentCode} className="form-input bg-white" value={form.class_course} onChange={e => setForm({...form, class_course: e.target.value})} required>
              <option value="" disabled>-- Select Department --</option>
              {DEPARTMENTS.map(d => (
                <option key={d.code} value={d.code}>{d.name} ({d.code})</option>
              ))}
            </select>
          </div>
          <div><label className="form-label">Division</label><input className="form-input" value={form.division} onChange={e => setForm({...form, division: e.target.value})} placeholder="e.g. A" /></div>
          <div>
            <label className="form-label">Semester *</label>
            <select className="form-input bg-white" value={form.semester} onChange={e => setForm({...form, semester: e.target.value})}>
              {SEMESTERS.map(s => (
                <option key={s} value={s.toString()}>Semester {s}</option>
              ))}
            </select>
          </div>
          <div><label className="form-label">Gender</label>
            <select className="form-input" value={form.gender} onChange={e => setForm({...form, gender: e.target.value})}>
              <option value="">-- Select --</option><option value="male">Male</option><option value="female">Female</option><option value="other">Other</option>
            </select>
          </div>

          <div><label className="form-label">Phone</label><input className="form-input" value={form.phone} onChange={e => setForm({...form, phone: e.target.value})} /></div>
          <div><label className="form-label">Email</label><input type="email" className="form-input" value={form.email} onChange={e => setForm({...form, email: e.target.value})} /></div>
        </div>
        <div className="flex gap-3 p-6 border-t">
          <button onClick={onClose} className="flex-1 btn-secondary">Cancel</button>
          <button onClick={() => mut.mutate()} disabled={!form.name || !form.prn || mut.isPending} className="flex-1 btn-primary">{mut.isPending ? 'Creating...' : 'Create Student'}</button>
        </div>
      </div>
    </div>
  );
}

export function StudentsPage() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [activeFilters, setActiveFilters] = useState<Record<string, string>>({});
  const [showAdd, setShowAdd] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuthStore();

  const filterConfig: FilterConfig[] = [
    { key: 'department', label: 'Department', options: DEPARTMENTS.map(d => ({ label: d.name, value: d.code })) },
    { key: 'semester', label: 'Semester', options: SEMESTERS.map(s => ({ label: `Semester ${s}`, value: s.toString() })) },
    { key: 'gender', label: 'Gender', options: [
      { label: 'Male', value: 'male' }, { label: 'Female', value: 'female' }
    ]},
    { key: 'status', label: 'Status', options: [
      { label: 'Active', value: 'active' }, { label: 'Inactive', value: 'inactive' }
    ]}
  ];

  const queryParams = { 
    page, limit: 20, search, 
    department: activeFilters.department, 
    semester: activeFilters.semester,
    gender: activeFilters.gender,
    status: activeFilters.status
  };

  const { data, isLoading } = useQuery({
    queryKey: ['students', queryParams],
    queryFn: async () => (await api.get('/students', { params: queryParams })).data
  });

  const resetPasswordMut = useMutation({
    mutationFn: (id: number) => api.post(`/students/${id}/reset-password`),
    onSuccess: () => toast.success('Password reset to "123". Student must change on next login.'),
    onError: (err: any) => toast.error(err.response?.data?.error || 'Failed')
  });

  const deactivateMut = useMutation({
    mutationFn: (id: number) => api.delete(`/students/${id}`),
    onSuccess: () => { toast.success('Student deactivated'); queryClient.invalidateQueries({ queryKey: ['students'] }); },
    onError: (err: any) => toast.error(err.response?.data?.error || 'Failed')
  });

  const bulkDeleteMut = useMutation({
    mutationFn: (ids: number[]) => api.post('/students/bulk-delete', { studentIds: ids }),
    onSuccess: (res) => {
      toast.success(`Deleted ${res.data.count} students`);
      setSelectedIds(new Set());
      queryClient.invalidateQueries({ queryKey: ['students'] });
    },
    onError: (err: any) => toast.error(err.response?.data?.error || 'Failed to delete students')
  });

  const toggleSelectAll = () => {
    if (data?.data) {
      const pageIds = data.data.map((s: Student) => s.id);
      const allSelected = pageIds.every((id: number) => selectedIds.has(id));
      
      const newSelected = new Set(selectedIds);
      if (allSelected) {
        pageIds.forEach((id: number) => newSelected.delete(id));
      } else {
        pageIds.forEach((id: number) => newSelected.add(id));
      }
      setSelectedIds(newSelected);
    }
  };

  const toggleSelect = (id: number) => {
    const newSelected = new Set(selectedIds);
    if (newSelected.has(id)) newSelected.delete(id);
    else newSelected.add(id);
    setSelectedIds(newSelected);
  };

  const handleBulkDelete = () => {
    if (selectedIds.size === 0) return;
    if (window.confirm(`Are you sure you want to delete the ${selectedIds.size} selected students? This action may affect registrations, teams, invitations, results, and certificates.`)) {
      bulkDeleteMut.mutate(Array.from(selectedIds));
    }
  };

  const exportCSV = () => { window.open('/api/students/export/csv', '_blank'); };

  const fetchAllFiltered = async () => {
    const res = await api.get('/students', { params: { ...queryParams, limit: 10000, page: 1 } });
    return res.data.data;
  };

  const exportColumns = [
    { header: 'ID', key: 'id' },
    { header: 'Student Name', key: 'name' },
    { header: 'PRN', key: 'prn' },
    { header: 'Chest #', key: 'chest_number' },
    { header: 'Username', key: 'username' },
    { header: 'Department', key: 'department_code' },
    { header: 'Branch', key: 'branch_code' },
    { header: 'Semester', key: 'semester' },
    { header: 'Gender', key: 'gender' },
    { header: 'Points', key: 'total_points' }
  ];

  const getFilterSubtitle = () => {
    const parts = [];
    if (search) parts.push(`Search: ${search}`);
    if (activeFilters.department) parts.push(`Dept: ${activeFilters.department}`);
    if (activeFilters.semester) parts.push(`Sem: ${activeFilters.semester}`);
    if (activeFilters.status) parts.push(`Status: ${activeFilters.status}`);
    return parts.join(' | ') || 'All Students';
  };

  if (isLoading) return <LoadingSpinner />;

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <h2 className="text-2xl font-bold">Students</h2>
        <div className="flex gap-2">
          <div className="dropdown relative group">
            <button className="btn-secondary flex items-center gap-2"><Download size={16} /> Export Filtered</button>
            <div className="absolute right-0 mt-2 w-48 bg-white border rounded-lg shadow-lg opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-50">
              <button onClick={async () => exportToExcel(await fetchAllFiltered(), exportColumns, 'Filtered_Students')} className="w-full text-left px-4 py-2 hover:bg-gray-50 flex items-center gap-2 text-sm"><FileSpreadsheet size={16}/> Export Excel</button>
              <button onClick={async () => exportToPDF(await fetchAllFiltered(), exportColumns, 'Filtered_Students', 'Students Report', getFilterSubtitle())} className="w-full text-left px-4 py-2 hover:bg-gray-50 flex items-center gap-2 text-sm"><PdfIcon size={16}/> Export PDF</button>
            </div>
          </div>
          <button onClick={() => setShowAdd(true)} className="btn-primary flex items-center gap-2"><UserPlus size={16} /> Add Student</button>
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
        searchPlaceholder="Search name, PRN, chest #..."
      />

      <div className="card !p-0">
        <div className="p-4 border-b flex flex-col sm:flex-row gap-4 justify-between items-center bg-gray-50/50">
          {selectedIds.size > 0 ? (
            <div className="flex items-center gap-2 bg-emerald-50 text-emerald-700 px-3 py-1.5 rounded-lg border border-emerald-100 w-full sm:w-auto shrink-0">
              <span className="font-semibold text-sm">{selectedIds.size} selected</span>
              <button
                onClick={() => exportToExcel(data?.data?.filter((s: Student) => selectedIds.has(s.id)) || [], exportColumns, 'Selected_Students')}
                className="btn-secondary flex items-center gap-1.5 py-1 px-2 text-xs bg-white text-gray-700 border-gray-200"
              >
                <FileSpreadsheet size={12} /> Excel
              </button>
              <button
                onClick={() => exportToPDF(data?.data?.filter((s: Student) => selectedIds.has(s.id)) || [], exportColumns, 'Selected_Students', 'Selected Students Report', getFilterSubtitle())}
                className="btn-secondary flex items-center gap-1.5 py-1 px-2 text-xs bg-white text-gray-700 border-gray-200"
              >
                <PdfIcon size={12} /> PDF
              </button>
              <button
                onClick={handleBulkDelete}
                disabled={bulkDeleteMut.isPending}
                className="btn-danger flex items-center gap-1.5 py-1 px-2 text-xs"
              >
                {bulkDeleteMut.isPending ? 'Deleting...' : <><Trash2 size={12} /> Delete</>}
              </button>
            </div>
          ) : (
            <div className="text-sm text-gray-500">Select students to perform bulk actions</div>
          )}
        </div>

        {user?.role === 'tutor' && (
          <div className="md:hidden divide-y divide-gray-100">
            {data?.data?.map((s: Student) => (
              <article key={s.id} className="p-4 space-y-3 touch-manipulation">
                <div className="flex items-start gap-3">
                  <input type="checkbox" aria-label={`Select ${s.name}`} className="mt-1 rounded border-gray-300" checked={selectedIds.has(s.id)} onChange={() => toggleSelect(s.id)} />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-gray-900 break-words">{s.name}</p>
                    <p className="text-xs text-gray-500">{s.username}</p>
                    <div className="grid grid-cols-2 gap-x-3 gap-y-1 mt-2 text-xs text-gray-600">
                      <span>Chest: <strong>{s.chest_number || '-'}</strong></span><span>PRN: <strong>{s.prn || '-'}</strong></span>
                      <span>Semester: <strong>{s.semester || 1}</strong></span><span>Points: <strong>{(s as any).total_points || 0}</strong></span>
                      <span className="col-span-2">Class: <strong>{s.department_code}{s.branch_code ? ` (${s.branch_code})` : ''} {s.division || ''}</strong></span>
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <button onClick={() => navigate(s.id.toString())} className="min-h-11 rounded-lg border border-gray-200 bg-white text-gray-700 flex items-center justify-center gap-1.5 text-sm font-medium"><Eye size={16}/> View</button>
                  <button onClick={() => { if (confirm(`Reset password for ${s.name}?`)) resetPasswordMut.mutate(s.id); }} className="min-h-11 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 flex items-center justify-center gap-1.5 text-sm font-medium"><RotateCcw size={16}/> Reset</button>
                  <button onClick={() => { if (confirm(`Deactivate ${s.name}? They will no longer be able to log in.`)) deactivateMut.mutate(s.id); }} className="min-h-11 rounded-lg border border-red-200 bg-red-50 text-red-700 flex items-center justify-center gap-1.5 text-sm font-medium"><Trash2 size={16}/> Deactivate</button>
                </div>
              </article>
            ))}
            {!data?.data?.length && <p className="text-center py-8 text-sm text-gray-500">No students found</p>}
          </div>
        )}
        <div className={user?.role === 'tutor' ? 'table-container border-0 rounded-none hidden md:block' : 'table-container border-0 rounded-none'}>
          <table className="table">
            <thead>
              <tr>
                <th className="w-10">
                  <input
                    type="checkbox"
                    className="rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                    checked={data?.data?.length > 0 && data.data.every((s: Student) => selectedIds.has(s.id))}
                    onChange={toggleSelectAll}
                  />
                </th>
                <th>Student</th><th>Chest #</th><th>PRN</th><th>Class</th><th>Sem</th><th>Points</th><th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {data?.data?.map((s: Student) => (
                <tr key={s.id} className={selectedIds.has(s.id) ? 'bg-emerald-50/50' : ''}>
                  <td>
                    <input
                      type="checkbox"
                      className="rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                      checked={selectedIds.has(s.id)}
                      onChange={() => toggleSelect(s.id)}
                    />
                  </td>
                  <td>
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-indigo-100 flex items-center justify-center font-bold text-xs text-indigo-600">{s.name.charAt(0)}</div>
                      <div>
                        <div className="font-medium">{s.name}</div>
                        <div className="text-xs text-gray-400">{s.username}</div>
                      </div>
                    </div>
                  </td>
                  <td className="font-mono font-bold">{s.chest_number || '-'}</td>
                  <td className="font-mono text-xs">{s.prn || '-'}</td>
                  <td>{s.department_code} {s.branch_code ? `(${s.branch_code})` : ''} {s.division}</td>
                  <td>{s.semester || 1}</td>

                  <td className="font-bold text-indigo-600">{(s as any).total_points || 0}</td>
                  <td>
                    <div className="flex gap-1.5">
                      <button onClick={() => navigate(s.id.toString())} className="btn-sm btn-secondary">View</button>
                      <button onClick={() => { if (confirm(`Reset password for ${s.name}?`)) resetPasswordMut.mutate(s.id); }} className="btn-sm btn-warning flex items-center gap-1" title="Reset Password"><RotateCcw size={12} /></button>
                      <button onClick={() => { if (confirm(`Deactivate ${s.name}? They will no longer be able to log in.`)) deactivateMut.mutate(s.id); }} className="btn-sm btn-danger flex items-center gap-1" title="Deactivate"><Trash2 size={12} /></button>
                    </div>
                  </td>
                </tr>
              ))}
              {!data?.data?.length && <tr><td colSpan={8} className="text-center py-8 text-gray-500">No students found</td></tr>}
            </tbody>
          </table>
        </div>
        <Pagination page={page} total={data?.total || 0} limit={15} onChange={setPage} />
      </div>

      {showAdd && <AddStudentModal onClose={() => setShowAdd(false)} departmentCode={user?.role === 'tutor' ? user.departmentCode : undefined} />}
    </div>
  );
}
