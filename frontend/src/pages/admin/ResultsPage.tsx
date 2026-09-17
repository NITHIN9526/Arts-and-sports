import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '../../lib/api';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { Event, Category } from '../../types';
import { getMedalEmoji } from '../../lib/utils';
import { FilterPanel, FilterConfig } from '../../components/ui/FilterPanel';
import { Pagination } from '../../components/ui/Pagination';
import { exportToExcel, exportToPDF } from '../../lib/exportUtils';
import { Download, FileSpreadsheet, FileText as PdfIcon } from 'lucide-react';
import { DEPARTMENTS, SEMESTERS } from '../../lib/constants';

export function ResultsPage() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [activeFilters, setActiveFilters] = useState<Record<string, string>>({});

  const { data: events } = useQuery({ queryKey: ['events-minimal'], queryFn: async () => (await api.get('/events')).data });
  const { data: categories } = useQuery({ queryKey: ['categories'], queryFn: async () => (await api.get('/categories')).data });

  const filterConfig: FilterConfig[] = [
    { key: 'event_id', label: 'Event', options: events?.filter((e: Event) => e.results_finalized).map((e: Event) => ({ label: e.name, value: e.id.toString() })) || [] },
    { key: 'category_id', label: 'Category', options: categories?.map((c: Category) => ({ label: c.name, value: c.id.toString() })) || [] },
    { key: 'department', label: 'Department', options: DEPARTMENTS.map(d => ({ label: d.name, value: d.code })) },
    { key: 'semester', label: 'Semester', options: SEMESTERS.map(s => ({ label: `Semester ${s}`, value: s.toString() })) }
  ];

  const queryParams = { 
    page, limit: 20, search, 
    event_id: activeFilters.event_id,
    category_id: activeFilters.category_id,
    department: activeFilters.department,
    semester: activeFilters.semester
  };

  const { data, isLoading } = useQuery({
    queryKey: ['results-global', queryParams],
    queryFn: async () => (await api.get('/results', { params: queryParams })).data
  });

  const fetchAllFiltered = async () => {
    const res = await api.get('/results', { params: { ...queryParams, limit: 10000, page: 1 } });
    return res.data.data;
  };

  const exportColumns = [
    { header: 'Event', key: 'event_name' },
    { header: 'Category', key: 'category_name' },
    { header: 'Position', key: 'position' },
    { header: 'Student Name', key: 'student_name' },
    { header: 'PRN', key: 'prn' },
    { header: 'Chest #', key: 'chest_number' },
    { header: 'Department', key: 'department' },
    { header: 'Sem', key: 'semester' },
    { header: 'Score', key: 'final_score' },
    { header: 'Points', key: 'points_awarded' }
  ];

  const getFilterSubtitle = () => {
    const parts = [];
    if (search) parts.push(`Search: ${search}`);
    if (activeFilters.event_id) {
      const evt = events?.find((e: Event) => e.id.toString() === activeFilters.event_id);
      if (evt) parts.push(`Event: ${evt.name}`);
    }
    if (activeFilters.category_id) {
      const cat = categories?.find((c: Category) => c.id.toString() === activeFilters.category_id);
      if (cat) parts.push(`Category: ${cat.name}`);
    }
    if (activeFilters.department) parts.push(`Dept: ${activeFilters.department}`);
    if (activeFilters.semester) parts.push(`Sem: ${activeFilters.semester}`);
    return parts.join(' | ') || 'All Results';
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <h2 className="text-2xl font-bold">Results</h2>
        <div className="flex gap-2">
          <div className="dropdown relative group">
            <button className="btn-secondary flex items-center gap-2"><Download size={16} /> Export Filtered</button>
            <div className="absolute right-0 mt-2 w-48 bg-white border rounded-lg shadow-lg opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-50">
              <button onClick={async () => exportToExcel(await fetchAllFiltered(), exportColumns, 'Filtered_Results')} className="w-full text-left px-4 py-2 hover:bg-gray-50 flex items-center gap-2 text-sm"><FileSpreadsheet size={16}/> Export Excel</button>
              <button onClick={async () => exportToPDF(await fetchAllFiltered(), exportColumns, 'Filtered_Results', 'Results Report', getFilterSubtitle())} className="w-full text-left px-4 py-2 hover:bg-gray-50 flex items-center gap-2 text-sm"><PdfIcon size={16}/> Export PDF</button>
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
            <div className="table-container border-0 rounded-none">
              <table className="table">
                <thead><tr><th>Position</th><th>Event</th><th>Student</th><th>PRN / Dept</th><th>Score</th><th>Points</th></tr></thead>
                <tbody>
                  {data?.data?.map((r: any) => (
                    <tr key={r.id} className={r.position && r.position <= 3 ? 'bg-amber-50/30' : ''}>
                      <td className="font-bold text-lg">{r.position} {getMedalEmoji(r.position)}</td>
                      <td>
                        <div className="font-medium">{r.event_name}</div>
                        <div className="text-xs text-gray-500">{r.category_name}</div>
                      </td>
                      <td>
                        <div className="font-medium">{r.student_name}</div>
                        <div className="text-xs text-gray-500 font-mono">Chest: {r.chest_number || '-'}</div>
                      </td>
                      <td>
                        <div className="font-mono text-xs">{r.prn}</div>
                        <div className="text-xs text-gray-500">{r.department} (Sem {r.semester})</div>
                      </td>
                      <td className="font-semibold">{r.final_score != null ? Number(r.final_score).toFixed(2) : '-'}</td>
                      <td className="font-bold text-indigo-600">+{r.points_awarded}</td>
                    </tr>
                  ))}
                  {!data?.data?.length && <tr><td colSpan={6} className="text-center py-8 text-gray-500">No results found</td></tr>}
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
