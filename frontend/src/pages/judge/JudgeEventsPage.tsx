import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import api from '../../lib/api';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { Event } from '../../types';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { formatDateTime } from '../../lib/utils';
import { MapPin, Users } from 'lucide-react';

export function JudgeEventsPage() {
  const navigate = useNavigate();
  const { data: events, isLoading, isError, refetch } = useQuery({ queryKey: ['judge-events'], queryFn: async () => (await api.get('/dashboard')).data?.assignedEvents });

  if (isLoading) return <LoadingSpinner />;
  if (isError) return (
    <div className="card text-center py-8 space-y-3">
      <p className="text-red-600 font-medium">Failed to load assigned events.</p>
      <button onClick={() => refetch()} className="btn-secondary btn-sm">Retry</button>
    </div>
  );

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold">My Assigned Events</h2>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {events?.map((e: Event) => (
          <div key={e.id} className="card relative flex flex-col" style={{ borderLeftWidth: 4, borderLeftColor: e.category_color || '#3B82F6' }}>
            <div className="flex justify-between items-start mb-2">
              <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">{e.category_name}</span>
              <StatusBadge status={e.status} />
            </div>
            <h3 className="text-lg font-bold mb-2">{e.name}</h3>
            <div className="space-y-2 mb-6 flex-1">
              <div className="flex items-center gap-2 text-sm text-gray-600"><MapPin size={14} />{e.venue || 'TBA'}</div>
              <div className="flex items-center gap-2 text-sm text-gray-600"><Users size={14} />{e.participant_count || 0} Participants</div>
              <div className="text-sm text-gray-600 mt-2 font-medium">{e.date ? formatDateTime(e.date + 'T' + (e.time || '00:00')) : 'Date TBD'}</div>
            </div>
            <button onClick={() => navigate(e.id.toString())} className="w-full btn-primary">Enter Scores</button>
          </div>
        ))}
        {!events?.length && <div className="col-span-full text-center py-12 text-gray-500 card">No events assigned yet.</div>}
      </div>
    </div>
  );
}
