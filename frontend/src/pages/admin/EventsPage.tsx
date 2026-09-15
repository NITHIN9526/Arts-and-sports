import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { SearchInput } from '../../components/ui/SearchInput';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { StatusBadge } from '../../components/ui/StatusBadge';
import api from '../../lib/api';
import { Event, Category } from '../../types';
import { formatDateTime } from '../../lib/utils';
import { MapPin, Users, Plus, X } from 'lucide-react';
import toast from 'react-hot-toast';

interface EventForm {
  name: string; category_id: string; date: string; time: string; venue: string;
  max_participants: string; group_size: string;
  first_place_points: string; second_place_points: string; third_place_points: string; participation_points: string;
}

const defaultForm: EventForm = { name: '', category_id: '', date: '', time: '', venue: '', max_participants: '50', group_size: '1', first_place_points: '5', second_place_points: '3', third_place_points: '1', participation_points: '0' };

function EventModal({ onClose, existing }: { onClose: () => void; existing?: Event }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<EventForm>(existing ? {
    name: existing.name, category_id: String(existing.category_id), date: existing.date || '',
    time: existing.time || '', venue: existing.venue || '', max_participants: String(existing.max_participants),
    group_size: String(existing.group_size || 1), first_place_points: String(existing.first_place_points),
    second_place_points: String(existing.second_place_points), third_place_points: String(existing.third_place_points),
    participation_points: String(existing.participation_points),
  } : defaultForm);

  const { data: categories } = useQuery({ queryKey: ['categories'], queryFn: async () => (await api.get('/categories')).data as Category[] });

  const f = (key: keyof EventForm) => ({ value: form[key], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [key]: e.target.value }) });

  const mut = useMutation({
    mutationFn: () => {
      const payload = { ...form, category_id: Number(form.category_id), max_participants: Number(form.max_participants), group_size: Number(form.group_size), first_place_points: Number(form.first_place_points), second_place_points: Number(form.second_place_points), third_place_points: Number(form.third_place_points), participation_points: Number(form.participation_points) };
      return existing ? api.put(`/events/${existing.id}`, payload) : api.post('/events', payload);
    },
    onSuccess: () => {
      toast.success(existing ? 'Event updated!' : 'Event created!');
      queryClient.invalidateQueries({ queryKey: ['events'] });
      onClose();
    },
    onError: (err: any) => toast.error(err.response?.data?.error || 'Failed')
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between p-6 border-b">
          <h2 className="text-xl font-bold">{existing ? 'Edit Event' : 'Create Event'}</h2>
          <button onClick={onClose} className="p-1 hover:bg-gray-100 rounded-lg"><X size={20} /></button>
        </div>
        <div className="p-6 overflow-y-auto flex-1 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2"><label className="form-label">Event Name *</label><input className="form-input" {...f('name')} placeholder="e.g. 100m Sprint Boys" /></div>
          <div><label className="form-label">Category *</label>
            <select className="form-input" {...f('category_id')}>
              <option value="">-- Select --</option>
              {categories?.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div><label className="form-label">Group Size</label>
            <input type="number" min={1} max={20} className="form-input" {...f('group_size')} />
            <p className="text-xs text-gray-400 mt-1">Set to 1 for individual events, 2+ for group events</p>
          </div>
          <div><label className="form-label">Date</label><input type="date" className="form-input" {...f('date')} /></div>
          <div><label className="form-label">Time</label><input type="time" className="form-input" {...f('time')} /></div>
          <div className="sm:col-span-2"><label className="form-label">Venue</label><input className="form-input" {...f('venue')} placeholder="e.g. Main Ground" /></div>
          <div><label className="form-label">Max Participants</label><input type="number" min={1} className="form-input" {...f('max_participants')} /></div>
          <div className="sm:col-span-2 border-t pt-4">
            <p className="font-medium text-sm text-gray-700 mb-3">Points Configuration</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div><label className="form-label">1st Place</label><input type="number" min={0} className="form-input" {...f('first_place_points')} /></div>
              <div><label className="form-label">2nd Place</label><input type="number" min={0} className="form-input" {...f('second_place_points')} /></div>
              <div><label className="form-label">3rd Place</label><input type="number" min={0} className="form-input" {...f('third_place_points')} /></div>
              <div><label className="form-label">Participation</label><input type="number" min={0} className="form-input" {...f('participation_points')} /></div>
            </div>
          </div>
        </div>
        <div className="flex gap-3 p-6 border-t">
          <button onClick={onClose} className="flex-1 btn-secondary">Cancel</button>
          <button onClick={() => mut.mutate()} disabled={!form.name || !form.category_id || mut.isPending} className="flex-1 btn-primary">{mut.isPending ? 'Saving...' : existing ? 'Save Changes' : 'Create Event'}</button>
        </div>
      </div>
    </div>
  );
}

export function EventsPage() {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('All');
  const [showCreate, setShowCreate] = useState(false);
  const navigate = useNavigate();

  const { data: events, isLoading } = useQuery({
    queryKey: ['events'],
    queryFn: async () => (await api.get('/events')).data
  });

  if (isLoading) return <LoadingSpinner />;

  const filtered = events?.filter((e: Event) =>
    (filter === 'All' || e.category_name === filter) &&
    e.name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <h2 className="text-2xl font-bold">Events</h2>
        <button onClick={() => setShowCreate(true)} className="btn-primary flex items-center gap-2"><Plus size={16} /> Create Event</button>
      </div>

      <div className="flex flex-col sm:flex-row gap-4 items-center justify-between">
        <div className="flex gap-2 bg-gray-100 p-1 rounded-lg">
          {['All', 'Arts', 'Sports', 'Track & Field'].map(f => (
            <button key={f} onClick={() => setFilter(f)}
              className={`px-4 py-1.5 rounded-md text-sm font-medium transition-all ${filter === f ? 'bg-white shadow-sm text-gray-900' : 'text-gray-500 hover:text-gray-700'}`}>
              {f}
            </button>
          ))}
        </div>
        <div className="w-full max-w-sm"><SearchInput value={search} onChange={setSearch} /></div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filtered?.map((e: Event) => (
          <div key={e.id} className="card relative flex flex-col" style={{ borderLeftWidth: 4, borderLeftColor: e.category_color || '#CBD5E1' }}>
            <div className="flex justify-between items-start mb-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">{e.category_name}</span>
                {(e.group_size || 1) > 1 && (
                  <span className="inline-flex items-center gap-1 text-xs bg-violet-100 text-violet-700 font-semibold px-2 py-0.5 rounded-full">
                    <Users size={11} /> Group of {e.group_size}
                  </span>
                )}
              </div>
              <StatusBadge status={e.status} />
            </div>
            <h3 className="text-lg font-bold mb-2">{e.name}</h3>
            <div className="space-y-2 mb-6 flex-1">
              <div className="flex items-center gap-2 text-sm text-gray-600"><MapPin size={14} />{e.venue || 'TBA'}</div>
              <div className="flex items-center gap-2 text-sm text-gray-600"><Users size={14} />{e.participant_count || 0} / {e.max_participants} Participants</div>
              <div className="text-sm text-gray-600 font-medium">{formatDateTime(e.date + 'T' + (e.time || '00:00'))}</div>
            </div>
            <div className="flex gap-2 mt-auto">
              <button onClick={() => navigate(e.id.toString())} className="flex-1 btn-secondary">View Details</button>
            </div>
          </div>
        ))}
        {!filtered?.length && <div className="col-span-full card text-center py-12 text-gray-500">No events found.</div>}
      </div>

      {showCreate && <EventModal onClose={() => setShowCreate(false)} />}
    </div>
  );
}
