import React, { useState, useEffect } from 'react';
import api from '../../lib/api';
import toast from 'react-hot-toast';

export function SettingsPage() {
  const [settings, setSettings] = useState({ institution_name: '', event_year: new Date().getFullYear().toString() });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api.get('/settings').then(res => { if (res.data) setSettings(res.data); }).catch(() => {});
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

  return (
    <div className="space-y-6 max-w-2xl">
      <h2 className="text-2xl font-bold">System Settings</h2>
      <div className="card space-y-6">
        <div>
          <label className="form-label">Institution Name</label>
          <input value={settings.institution_name} onChange={e => setSettings({...settings, institution_name: e.target.value})} className="form-input" />
        </div>
        <div>
          <label className="form-label">Event Year</label>
          <input value={settings.event_year} onChange={e => setSettings({...settings, event_year: e.target.value})} className="form-input" />
        </div>
        <button onClick={handleSave} disabled={loading} className="btn-primary">{loading ? 'Saving...' : 'Save Settings'}</button>
      </div>
    </div>
  );
}
