import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '../../lib/api';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { Certificate } from '../../types';
import { CertificatePreview } from '../../components/CertificatePreview';
import { getCertTypeLabel } from '../../lib/utils';
import { FileText } from 'lucide-react';

export function StudentCertificates() {
  const [selected, setSelected] = useState<Certificate | null>(null);
  const { data, isLoading } = useQuery({
    queryKey: ['my-certificates'],
    queryFn: async () => (await api.get('/certificates/me')).data as Certificate[]
  });

  if (isLoading) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold">My Certificates</h2>
      
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {data?.map(c => (
          <div key={c.id} className="card text-center p-8 hover:shadow-md transition-shadow">
            <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto mb-4">
              <FileText size={32} />
            </div>
            <h3 className="font-bold text-lg mb-1">{c.event_name}</h3>
            <p className="text-gray-500 text-sm mb-4">{getCertTypeLabel(c.cert_type)}</p>
            <button onClick={() => setSelected(c)} className="btn-primary w-full">View Certificate</button>
          </div>
        ))}
        {!data?.length && <div className="col-span-full card text-center py-12 text-gray-500">You haven't received any certificates yet.</div>}
      </div>

      <CertificatePreview isOpen={!!selected} onClose={() => setSelected(null)} cert={selected} />
    </div>
  );
}
