import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '../../lib/api';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { PointsEntry } from '../../types';

export function PointsTablePage() {
  const [filter, setFilter] = useState('');
  
  const { data: points, isLoading } = useQuery({
    queryKey: ['points', filter],
    queryFn: async () => (await api.get('/points/students', { params: filter ? { house_id: filter } : {} })).data as PointsEntry[]
  });

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h2 className="text-2xl font-bold">Points Table</h2>
        <button className="btn-secondary">Export Excel</button>
      </div>

      <div className="card !p-0">
        {isLoading ? <LoadingSpinner /> : (
          <div className="table-container border-0 rounded-none">
            <table className="table">
              <thead>
                <tr>
                  <th>Rank</th><th>Chest #</th><th>Student</th><th>House</th>
                  <th>Arts Pts</th><th>Sports Pts</th><th>Track Pts</th><th className="bg-indigo-50 font-bold text-indigo-900">Total</th>
                </tr>
              </thead>
              <tbody>
                {points?.map((p: PointsEntry) => (
                  <tr key={p.student_id} className={p.rank === 1 ? 'bg-amber-50' : p.rank === 2 ? 'bg-slate-50' : p.rank === 3 ? 'bg-orange-50' : ''}>
                    <td className="font-bold text-lg">#{p.rank}</td>
                    <td>{p.chest_number}</td><td className="font-medium">{p.student_name}</td>
                    <td><span className="badge" style={{ backgroundColor: p.house_color || '#eee', color: '#000' }}>{p.house_name}</span></td>
                    <td className="text-gray-500">{p.arts_points}</td>
                    <td className="text-gray-500">{p.sports_points}</td>
                    <td className="text-gray-500">{p.track_points}</td>
                    <td className="font-bold text-indigo-600 text-lg">{p.total_points}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
