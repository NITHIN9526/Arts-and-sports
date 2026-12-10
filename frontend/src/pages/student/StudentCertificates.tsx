import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '../../lib/api';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { Certificate } from '../../types';
import { CertificatePreview } from '../../components/CertificatePreview';
import { getCertTypeLabel } from '../../lib/utils';
import { FileText, ShieldAlert, ExternalLink } from 'lucide-react';
import { Link } from 'react-router-dom';

export function StudentCertificates() {
  const [selected, setSelected] = useState<Certificate | null>(null);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['my-certificates'],
    queryFn: async () => (await api.get('/certificates/me')).data as Certificate[]
  });

  if (isLoading) return <LoadingSpinner />;
  if (isError) return (
    <div className="card text-center py-8 space-y-3">
      <p className="text-red-600 font-medium">Failed to load your certificates.</p>
      <button type="button" onClick={() => refetch()} className="btn-secondary btn-sm">Retry</button>
    </div>
  );

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold">My Certificates</h2>
      
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {data?.map(c => (
          <div key={c.id} className={`card text-center p-6 sm:p-8 hover:shadow-md transition-shadow ${c.status === 'revoked' ? 'border-red-300 bg-red-50/30' : ''}`}>
            <div className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4 ${c.status === 'revoked' ? 'bg-red-100 text-red-600' : 'bg-emerald-100 text-emerald-600'}`}>
              {c.status === 'revoked' ? <ShieldAlert size={32} /> : <FileText size={32} />}
            </div>
            <h3 className="font-bold text-lg mb-1">{c.event_name}</h3>
            <p className="text-gray-500 text-sm mb-2">{getCertTypeLabel(c.cert_type)}</p>
            <p className="font-mono text-xs text-gray-500 mb-3">Code: {c.verification_code || c.cert_id}</p>
            {c.status === 'revoked' && (
              <p className="text-xs text-red-700 font-semibold mb-3">Revoked: {c.revoke_reason || 'Invalidated'}</p>
            )}
            <div className="flex flex-col gap-2">
              <button onClick={() => setSelected(c)} className="btn-primary w-full">View Certificate</button>
              <Link to={`/verify-certificate/${encodeURIComponent(c.verification_code || c.cert_id)}`} className="btn-secondary btn-sm w-full inline-flex items-center justify-center gap-1">
                <ExternalLink size={13} /> Verify Status
              </Link>
            </div>
          </div>
        ))}
        {!data?.length && <div className="col-span-full card text-center py-12 text-gray-500">You haven't received any certificates yet.</div>}
      </div>

      <CertificatePreview isOpen={!!selected} onClose={() => setSelected(null)} cert={selected} />
    </div>
  );
}
