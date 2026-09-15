import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '../../lib/api';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { exportToCSV } from '../../lib/utils';
import { FileText, Download, Printer } from 'lucide-react';

const reportTypes = [
  { id: 'students', label: 'Students' },
  { id: 'events', label: 'Events' },
  { id: 'results', label: 'Results' },
  { id: 'points', label: 'Points' }
];

export function ReportsPage() {
  const [activeTab, setActiveTab] = useState('students');
  
  const { data, isLoading } = useQuery({
    queryKey: ['report', activeTab],
    queryFn: async () => (await api.get(`/reports/${activeTab}`)).data
  });

  const handleExport = () => { if (data?.length) exportToCSV(data, `${activeTab}_report.csv`); };
  const handlePrint = () => window.print();

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <h2 className="text-2xl font-bold">Reports</h2>
        <div className="flex gap-2">
          <button onClick={handlePrint} className="btn-secondary"><Printer size={16} /> Print</button>
          <button onClick={handleExport} className="btn-primary" disabled={!data?.length}><Download size={16} /> Export CSV</button>
        </div>
      </div>

      <div className="flex gap-2 border-b border-gray-200 overflow-x-auto pb-px">
        {reportTypes.map(t => (
          <button key={t.id} onClick={() => setActiveTab(t.id)}
            className={`px-4 py-2 border-b-2 font-medium text-sm whitespace-nowrap transition-colors ${activeTab === t.id ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}>
            {t.label}
          </button>
        ))}
      </div>

      <div className="card !p-0">
        {isLoading ? <LoadingSpinner /> : (
          <div className="table-container border-0 rounded-none print:shadow-none print:border-none">
            <table className="table print:text-xs">
              <thead>
                <tr>
                  {data?.length > 0 && Object.keys(data[0]).map(k => (
                    <th key={k} className="capitalize">{k.replace(/_/g, ' ')}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data?.map((row: any, i: number) => (
                  <tr key={i}>
                    {Object.values(row).map((v: any, j) => <td key={j}>{String(v ?? '-')}</td>)}
                  </tr>
                ))}
                {!data?.length && <tr><td className="text-center py-8">No data available</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
