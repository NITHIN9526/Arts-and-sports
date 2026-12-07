import React, { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { ShieldCheck, ShieldAlert, Search, Award, ArrowLeft } from 'lucide-react';
import api from '../lib/api';
import { getCertTypeLabel, formatDate } from '../lib/utils';

export function VerifyCertificatePage() {
  const { code: routeCode } = useParams();
  const navigate = useNavigate();
  const [input, setInput] = useState(routeCode || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<any>(null);

  const runVerify = async (lookup: string) => {
    const clean = lookup.trim();
    if (!clean) return;
    setLoading(true);
    setError('');
    setResult(null);
    try {
      const res = await api.get(`/certificates/verify/${encodeURIComponent(clean)}`);
      setResult(res.data);
    } catch (err: any) {
      setError(err.response?.data?.error || 'Certificate verification failed');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (routeCode) {
      setInput(routeCode);
      void runVerify(routeCode);
    }
  }, [routeCode]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    navigate(`/verify-certificate/${encodeURIComponent(input.trim())}`, { replace: true });
    void runVerify(input.trim());
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-indigo-50 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-xl space-y-6">
        <div className="flex items-center justify-between">
          <Link to="/login" className="inline-flex items-center gap-1.5 text-sm font-medium text-indigo-700 hover:underline">
            <ArrowLeft size={16} /> Back to Portal Login
          </Link>
        </div>

        <div className="card space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-indigo-600 text-white flex items-center justify-center">
              <Award size={24} />
            </div>
            <div>
              <h1 className="text-xl font-bold text-gray-900">Certificate Verification</h1>
              <p className="text-xs text-gray-500">Verify authenticity using a Certificate ID or Verification Code.</p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                value={input}
                onChange={e => setInput(e.target.value)}
                placeholder="Enter CERT-YYYY-... or VER-YYYY-..."
                className="form-input pl-9 font-mono text-sm"
              />
            </div>
            <button type="submit" disabled={loading || !input.trim()} className="btn-primary">
              {loading ? 'Checking...' : 'Verify'}
            </button>
          </form>

          {error && (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700 flex items-center gap-2">
              <ShieldAlert size={18} className="flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {result && (
            <div className={`p-5 rounded-xl border-2 space-y-4 ${
              result.status === 'revoked' ? 'bg-red-50/70 border-red-300' : 'bg-emerald-50/70 border-emerald-300'
            }`}>
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2">
                  {result.status === 'revoked' ? (
                    <ShieldAlert size={22} className="text-red-600" />
                  ) : (
                    <ShieldCheck size={22} className="text-emerald-600" />
                  )}
                  <span className={`font-bold text-lg ${result.status === 'revoked' ? 'text-red-800' : 'text-emerald-800'}`}>
                    {result.status === 'revoked' ? 'CERTIFICATE REVOKED' : 'VERIFIED VALID CERTIFICATE'}
                  </span>
                </div>
                <span className="font-mono text-xs px-2.5 py-1 rounded-full bg-white border border-gray-200 text-gray-700">
                  {result.verification_code}
                </span>
              </div>

              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm pt-2 border-t border-gray-200/70">
                <div>
                  <dt className="text-xs text-gray-500">Certificate Holder</dt>
                  <dd className="font-bold text-gray-900">{result.holder_name}</dd>
                </div>
                <div>
                  <dt className="text-xs text-gray-500">Certificate ID</dt>
                  <dd className="font-mono text-gray-900">{result.cert_id}</dd>
                </div>
                <div>
                  <dt className="text-xs text-gray-500">Event</dt>
                  <dd className="font-semibold text-gray-900">{result.event_name} ({result.category_name})</dd>
                </div>
                <div>
                  <dt className="text-xs text-gray-500">Award</dt>
                  <dd className="font-semibold text-gray-900">{getCertTypeLabel(result.award)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-gray-500">Issue Date</dt>
                  <dd className="text-gray-900">{formatDate(result.issued_at)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-gray-500">Issuing Institution</dt>
                  <dd className="text-gray-900">{result.institution_name}</dd>
                </div>
              </dl>

              {result.status === 'revoked' && (
                <div className="p-3 rounded-lg bg-red-100 text-red-900 text-xs">
                  <strong>Revocation Reason:</strong> {result.revoke_reason}
                  {result.revoked_at && <span className="block mt-1">Revoked on: {formatDate(result.revoked_at)}</span>}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
