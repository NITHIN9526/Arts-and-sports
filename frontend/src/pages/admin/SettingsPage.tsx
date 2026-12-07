import React, { useState, useEffect } from 'react';
import { Database } from 'lucide-react';
import api from '../../lib/api';
import toast from 'react-hot-toast';

export function SettingsPage() {
  const [settings, setSettings] = useState<Record<string, string>>({
    institution_name: '',
    academic_year: '2026-2027',
    default_team_max_members: '15',
    allow_team_leave: 'true',
    allow_student_self_register: 'true',
  });
  const [loading, setLoading] = useState(false);
  const [backingUp, setBackingUp] = useState(false);
  const [lastBackup, setLastBackup] = useState('');

  useEffect(() => {
    api.get('/settings').then(res => {
      if (res.data) setSettings(prev => ({ ...prev, ...res.data }));
    }).catch(() => {});
  }, []);

  const handleSave = async () => {
    setLoading(true);
    try {
      await api.put('/settings', settings);
      toast.success('Settings saved');
    } catch {
      toast.error('Failed to save settings');
    } finally {
      setLoading(false);
    }
  };

  const handleBackup = async () => {
    setBackingUp(true);
    try {
      const res = await api.post('/settings/backup');
      setLastBackup(res.data.filename);
      toast.success(`Backup created: ${res.data.filename}`);
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Database backup failed');
    } finally {
      setBackingUp(false);
    }
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <h2 className="text-2xl font-bold">System Settings</h2>

      <div className="card space-y-5">
        <div>
          <label className="form-label">Institution Name</label>
          <input value={settings.institution_name || ''} onChange={e => setSettings({ ...settings, institution_name: e.target.value })} className="form-input" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="form-label">Academic Year</label>
            <input value={settings.academic_year || ''} onChange={e => setSettings({ ...settings, academic_year: e.target.value })} className="form-input" />
          </div>
          <div>
            <label className="form-label">Default Sports Team Size Limit</label>
            <input type="number" min={2} max={50} value={settings.default_team_max_members || '15'} onChange={e => setSettings({ ...settings, default_team_max_members: e.target.value })} className="form-input" />
          </div>
        </div>

        <div className="space-y-2.5 pt-2">
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={settings.allow_team_leave !== 'false'}
              onChange={e => setSettings({ ...settings, allow_team_leave: e.target.checked ? 'true' : 'false' })}
              className="rounded"
            />
            Allow students to leave sports teams
          </label>
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={settings.allow_student_self_register !== 'false'}
              onChange={e => setSettings({ ...settings, allow_student_self_register: e.target.checked ? 'true' : 'false' })}
              className="rounded"
            />
            Allow student self-registration
          </label>
        </div>

        <button onClick={handleSave} disabled={loading} className="btn-primary">{loading ? 'Saving...' : 'Save Settings'}</button>
      </div>

      <div className="card space-y-3">
        <h3 className="font-bold text-lg flex items-center gap-2"><Database size={18} /> Database Backup</h3>
        <p className="text-sm text-gray-600">Create a safe hot backup snapshot of the SQLite database inside <code>backend/data/backups/</code>.</p>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={handleBackup} disabled={backingUp} className="btn-secondary">
            {backingUp ? 'Backing up...' : 'Create Backup Now'}
          </button>
          {lastBackup && <span className="text-xs text-emerald-700 font-medium">Saved: {lastBackup}</span>}
        </div>
      </div>
    </div>
  );
}
