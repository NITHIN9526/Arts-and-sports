import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '../../lib/api';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { CertificatePreview } from '../../components/CertificatePreview';
import { Certificate } from '../../types';
import { X, Award, Search, Upload, Image as ImageIcon, PenLine } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuthStore } from '../../store/authStore';

function IssueCertModal({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const user = useAuthStore(state => state.user);
  const [form, setForm] = useState({ studentId: '', eventId: '', certType: 'participation' });

  const { data: students } = useQuery({ queryKey: ['students'], queryFn: async () => (await api.get('/students', { params: { limit: 1000 } })).data?.data || [] });
  const { data: events } = useQuery({ queryKey: ['events'], queryFn: async () => (await api.get('/events')).data || [] });

  const mut = useMutation({
    mutationFn: () => api.post('/certificates', form),
    onSuccess: (res) => {
      toast.success(`Certificate issued successfully! ID: ${res.data.cert_id}`);
      queryClient.invalidateQueries({ queryKey: ['certificates'] });
      onClose();
    },
    onError: (err: any) => toast.error(err.response?.data?.error || 'Failed to issue certificate')
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md flex flex-col">
        <div className="flex items-center justify-between p-6 border-b">
          <h2 className="text-xl font-bold flex items-center gap-2"><Award size={20} /> Issue Certificate</h2>
          <button onClick={onClose} className="p-1 hover:bg-gray-100 rounded-lg"><X size={20} /></button>
        </div>
        <div className="p-6 space-y-4">
          <div><label className="form-label">Student *</label>
            <select className="form-input" value={form.studentId} onChange={e => setForm({...form, studentId: e.target.value})}>
              <option value="">-- Select Student --</option>
              {students?.map((s: any) => <option key={s.id} value={s.id}>{s.name} ({s.chest_number})</option>)}
            </select>
          </div>
          <div><label className="form-label">Event *</label>
            <select className="form-input" value={form.eventId} onChange={e => setForm({...form, eventId: e.target.value})}>
              <option value="">-- Select Event --</option>
              {events?.map((e: any) => <option key={e.id} value={e.id}>{e.name} ({e.category_name})</option>)}
            </select>
          </div>
          <div><label className="form-label">Certificate Type *</label>
            <select className="form-input" value={form.certType} onChange={e => setForm({...form, certType: e.target.value})}>
              <option value="participation">Participation</option>
              <option value="first">1st Place</option>
              <option value="second">2nd Place</option>
              <option value="third">3rd Place</option>
              {user?.role === 'superadmin' && <option value="special">Special Award</option>}
            </select>
          </div>
        </div>
        <div className="flex gap-3 p-6 border-t">
          <button onClick={onClose} className="flex-1 btn-secondary">Cancel</button>
          <button onClick={() => mut.mutate()} disabled={!form.studentId || !form.eventId || mut.isPending} className="flex-1 btn-primary">{mut.isPending ? 'Issuing...' : 'Issue'}</button>
        </div>
      </div>
    </div>
  );
}


function CertificateAssetUploads() {
  const [saving, setSaving] = useState<'signature' | 'template' | null>(null);
  const { data, refetch } = useQuery({
    queryKey: ['certificate-assets'],
    queryFn: async () => (await api.get('/certificates/assets')).data as { signature: string | null; template: string | null }
  });

  const upload = async (type: 'signature' | 'template', file?: File) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) return toast.error('Choose a PNG, JPG or WebP image');
    if (file.size > 650 * 1024) return toast.error('Image must be smaller than 650 KB');
    const reader = new FileReader();
    reader.onload = async () => {
      setSaving(type);
      try {
        await api.put('/certificates/assets/' + type, { imageData: reader.result });
        toast.success(type === 'signature' ? 'Digital signature uploaded' : 'Certificate template uploaded');
        await refetch();
      } catch (error: any) {
        toast.error(error.response?.data?.error || 'Upload failed');
      } finally { setSaving(null); }
    };
    reader.onerror = () => toast.error('Could not read the selected image');
    reader.readAsDataURL(file);
  };

  return <section className="card space-y-4">
    <div><h3 className="font-semibold text-gray-900">Certificate Design Assets</h3><p className="text-sm text-gray-500 mt-1">Upload the authorized signature and certificate background. PNG, JPG or WebP · max 650 KB each.</p></div>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <div className="rounded-xl border border-gray-200 p-4 space-y-3">
        <div className="flex items-center gap-2 font-medium"><PenLine size={18}/> Digital Signature</div>
        {data?.signature && <img src={data.signature} alt="Current digital signature" className="h-20 max-w-full object-contain border rounded-lg p-2 bg-white"/>}
        <label className="btn-secondary inline-flex items-center gap-2 cursor-pointer"><Upload size={16}/>{saving === 'signature' ? 'Uploading...' : 'Upload Signature'}<input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" disabled={!!saving} onChange={e => { void upload('signature', e.target.files?.[0]); e.currentTarget.value = ''; }}/></label>
      </div>
      <div className="rounded-xl border border-gray-200 p-4 space-y-3">
        <div className="flex items-center gap-2 font-medium"><ImageIcon size={18}/> Certificate Template</div>
        {data?.template && <img src={data.template} alt="Current certificate template" className="w-full h-28 object-contain border rounded-lg p-2 bg-white"/>}
        <label className="btn-secondary inline-flex items-center gap-2 cursor-pointer"><Upload size={16}/>{saving === 'template' ? 'Uploading...' : 'Upload Template'}<input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" disabled={!!saving} onChange={e => { void upload('template', e.target.files?.[0]); e.currentTarget.value = ''; }}/></label>
      </div>
    </div>
  </section>;
}

export function CertificatesPage() {
  const [selectedCert, setSelectedCert] = useState<Certificate | null>(null);
  const [showIssue, setShowIssue] = useState(false);
  
  const { data: certs, isLoading } = useQuery({
    queryKey: ['certificates'],
    queryFn: async () => (await api.get('/certificates')).data as Certificate[]
  });

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h2 className="text-2xl font-bold">Certificates</h2>
        <button onClick={() => setShowIssue(true)} className="btn-primary flex items-center gap-2"><Award size={16} /> Issue Certificate</button>
      </div>

      <CertificateAssetUploads />\n\n      <div className="card !p-0">
        {isLoading ? <LoadingSpinner /> : (
          <div className="table-container border-0 rounded-none">
            <table className="table">
              <thead><tr><th>Cert ID</th><th>Student</th><th>Event</th><th>Type</th><th>Issued</th><th>Actions</th></tr></thead>
              <tbody>
                {certs?.map((c: Certificate) => (
                  <tr key={c.id}>
                    <td className="font-mono text-xs text-gray-500">{c.cert_id}</td>
                    <td><div className="font-medium">{c.student_name}</div><div className="text-xs text-gray-500">Chest: {c.chest_number}</div></td>
                    <td><div className="font-medium">{c.event_name}</div><div className="text-xs text-gray-500">{c.category_name}</div></td>
                    <td><span className="badge badge-indigo capitalize">{c.cert_type}</span></td>
                    <td>{new Date(c.issued_at).toLocaleDateString()}</td>
                    <td><button onClick={() => setSelectedCert(c)} className="btn-sm btn-secondary flex items-center gap-1"><Search size={14}/> View</button></td>
                  </tr>
                ))}
                {!certs?.length && <tr><td colSpan={6} className="text-center py-8 text-gray-500">No certificates issued yet.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showIssue && <IssueCertModal onClose={() => setShowIssue(false)} />}
      <CertificatePreview isOpen={!!selectedCert} onClose={() => setSelectedCert(null)} cert={selectedCert} />
    </div>
  );
}
