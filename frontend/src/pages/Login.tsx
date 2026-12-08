import React, { useState, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  Award, Eye, EyeOff, Loader, GraduationCap, ChevronDown,
  Shield, Lock, Mail, Phone, Calendar, User, UserPlus, Trophy, Music, Zap, UserCog
} from 'lucide-react';
import api from '../lib/api';
import { useAuthStore } from '../store/authStore';
import { DEPARTMENTS, SEMESTERS } from '../lib/constants';
import toast from 'react-hot-toast';

/* ─── Reusable login form ─────────────────────────────────────── */
function LoginForm({
  accentColor,
  buttonClass,
  onSuccess,
  identifierLabel = "Username",
}: {
  accentColor: string;
  buttonClass: string;
  onSuccess: (user: any, navigate: any) => void;
  identifierLabel?: string;
}) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const { login } = useAuthStore();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!username || !password) { setError(`Please enter ${identifierLabel} and password.`); return; }
    setLoading(true);
    try {
      const res = await api.post('/auth/login', { username, password });
      const { token, user } = res.data;
      login(token, user);
      toast.success(`Welcome, ${user.name}!`);
      onSuccess(user, navigate);
    } catch (err: any) {
      setError(err.response?.data?.error || 'Invalid credentials. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
          {error}
        </div>
      )}
      <div>
        <label className="form-label">{identifierLabel}</label>
        <input
          value={username}
          onChange={e => setUsername(e.target.value)}
          className="form-input"
          placeholder={`Enter your ${identifierLabel}`}
          autoComplete="username"
        />
      </div>
      <div>
        <label className="form-label">Password</label>
        <div className="relative">
          <input
            type={showPw ? 'text' : 'password'}
            value={password}
            onChange={e => setPassword(e.target.value)}
            className="form-input pr-10"
            placeholder="Enter your password"
            autoComplete="current-password"
          />
          <button
            type="button"
            onClick={() => setShowPw(!showPw)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
          >
            {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
      </div>
      <button
        type="submit"
        disabled={loading}
        className={`w-full py-2.5 rounded-lg text-white font-semibold transition-all ${buttonClass} disabled:opacity-50 flex items-center justify-center gap-2`}
      >
        {loading ? <><Loader size={16} className="animate-spin" /> Signing in…</> : 'Sign In'}
      </button>
    </form>
  );
}

/* ─── Registration form ───────────────────────────────────────── */
function RegisterForm({ onBackToLogin }: { onBackToLogin: () => void }) {
  const [formData, setFormData] = useState({
    name: '',
    prn: '',
    class_course: '',
    semester: '1',
    gender: '',
    date_of_birth: '',
    phone: '',
    email: ''
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [submittedUsername, setSubmittedUsername] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!formData.name || !formData.prn) { setError('Name and PRN are required.'); return; }
    setLoading(true);
    try {
      // 1. Register
      const resReg = await api.post('/auth/register', formData);
      const generatedUsername = resReg.data.username;
      setSubmittedUsername(generatedUsername);
      toast.success('Registration request sent to admin. Please wait for approval.', { duration: 6000 });
    } catch (err: any) {
      setError(err.response?.data?.error || 'Registration failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  if (submittedUsername) return (
    <div className="space-y-4 text-center">
      <div className="mx-auto w-14 h-14 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center"><Shield size={28} /></div>
      <h3 className="text-xl font-bold text-white">Request submitted</h3>
      <p className="text-sm text-emerald-100">Your student account is waiting for admin approval. You cannot log in until it is approved.</p>
      <p className="text-white font-semibold">Your username: {submittedUsername}</p>
      <button type="button" onClick={() => { setSubmittedUsername(''); onBackToLogin(); }} className="w-full py-2.5 rounded-lg bg-emerald-600 text-white font-semibold">Back to Login</button>
    </div>
  );

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
          {error}
        </div>
      )}
      <div>
        <label className="form-label">Full Name</label>
        <input
          value={formData.name}
          onChange={e => setFormData({ ...formData, name: e.target.value.toUpperCase() })}
          className="form-input"
          placeholder="Enter your full name"
          required
        />
      </div>
      <div>
        <label className="form-label">PRN (Permanent Register Number)</label>
        <input
          value={formData.prn}
          onChange={e => setFormData({ ...formData, prn: e.target.value })}
          className="form-input"
          placeholder="Enter your PRN"
          required
        />
      </div>
      <div>
        <label className="form-label">Department / Course</label>
        <select
          value={formData.class_course}
          onChange={e => setFormData({ ...formData, class_course: e.target.value })}
          className="form-input bg-white"
          required
        >
          {DEPARTMENTS.map(d => (
            <option key={d.code} value={d.code}>{d.name} ({d.code})</option>
          ))}
        </select>
      </div>
      <div>
        <label className="form-label">Semester</label>
        <select
          value={formData.semester}
          onChange={e => setFormData({ ...formData, semester: e.target.value })}
          className="form-input bg-white"
          required
        >
          {SEMESTERS.map(s => (
            <option key={s} value={s.toString()}>Semester {s}</option>
          ))}
        </select>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="form-label">Gender</label>
          <select
            value={formData.gender}
            onChange={e => setFormData({ ...formData, gender: e.target.value })}
            className="form-input bg-white"
          >
            <option value="">-- Select --</option>
            <option value="male">Male</option>
            <option value="female">Female</option>
            <option value="other">Other</option>
          </select>
        </div>
        <div>
          <label className="form-label">Date of Birth</label>
          <input
            type="date"
            value={formData.date_of_birth}
            onChange={e => setFormData({ ...formData, date_of_birth: e.target.value })}
            className="form-input"
          />
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="form-label">Phone</label>
          <input
            type="tel"
            value={formData.phone}
            onChange={e => setFormData({ ...formData, phone: e.target.value })}
            className="form-input"
            placeholder="Phone number"
          />
        </div>
        <div>
          <label className="form-label">Email</label>
          <input
            type="email"
            value={formData.email}
            onChange={e => setFormData({ ...formData, email: e.target.value })}
            className="form-input"
            placeholder="Email address"
          />
        </div>
      </div>
      <button
        type="submit"
        disabled={loading}
        className="w-full py-2.5 rounded-lg text-white font-semibold transition-all bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 disabled:opacity-50 flex items-center justify-center gap-2"
      >
        {loading ? <><Loader size={16} className="animate-spin" /> Registering…</> : 'Create Account'}
      </button>
      <p className="text-xs text-center text-gray-500 mt-4">
        Your unique username and chest number will be generated automatically.
      </p>
    </form>
  );
}

/* ─── Main Login page ─────────────────────────────────────────── */
export default function Login() {
  const adminSectionRef = useRef<HTMLDivElement>(null);
  const [activeTab, setActiveTab] = useState<'login' | 'register'>('login');

  const routeAfterLogin = (user: any, navigate: any) => {
    if (user.mustChangePassword && user.role !== 'student') { navigate('/change-password'); return; }
    const routes: Record<string, string> = {
      superadmin: '/superadmin',
      admin: '/admin',
      judge: '/judge',
      student: '/student',
    };
    navigate(routes[user.role] || '/');
  };

  const scrollToAdmin = () => {
    adminSectionRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-emerald-950 to-slate-900">

      {/* ══════════════════════════════════════
          HERO / STUDENT SECTION  (full screen)
          ══════════════════════════════════════ */}
      <section className="min-h-screen flex flex-col items-center justify-center p-4 relative">

        {/* Background decorative blobs */}
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <div className="absolute -top-40 -right-40 w-96 h-96 bg-emerald-500/10 rounded-full" />
          <div className="absolute -bottom-40 -left-40 w-96 h-96 bg-teal-500/10 rounded-full" />
        </div>

        <div className="relative w-full max-w-md">

          {/* Brand header */}
          <div className="text-center mb-8">
            <div className="inline-flex items-center justify-center w-20 h-20 bg-white/10 rounded-3xl mb-5 ring-1 ring-white/20">
              <Award size={40} className="text-emerald-400" />
            </div>
            <h1 className="text-4xl font-extrabold text-white tracking-tight">
              Sports &amp; Arts
            </h1>
            <p className="text-emerald-300/80 mt-1 text-lg">Management System</p>

            {/* Event category pills */}
            <div className="flex items-center justify-center gap-2 mt-4 flex-wrap">
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-purple-500/20 text-purple-300 text-xs font-medium">
                <Music size={11} /> Arts
              </span>
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-medium">
                <Trophy size={11} /> Sports
              </span>
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-amber-500/20 text-amber-300 text-xs font-medium">
                <Zap size={11} /> Track &amp; Field
              </span>
            </div>
          </div>

          {/* Student login/register card */}
          <div className="bg-white rounded-2xl shadow-xl overflow-hidden">
            {/* Tabs */}
            <div className="flex border-b border-gray-100">
              <button
                onClick={() => setActiveTab('login')}
                className={`flex-1 py-4 text-sm font-semibold transition-colors flex items-center justify-center gap-2 ${
                  activeTab === 'login' ? 'text-emerald-600 border-b-2 border-emerald-600 bg-emerald-50/50' : 'text-gray-500 hover:bg-gray-50'
                }`}
              >
                <GraduationCap size={18} /> Login
              </button>
              <button
                onClick={() => setActiveTab('register')}
                className={`flex-1 py-4 text-sm font-semibold transition-colors flex items-center justify-center gap-2 ${
                  activeTab === 'register' ? 'text-emerald-600 border-b-2 border-emerald-600 bg-emerald-50/50' : 'text-gray-500 hover:bg-gray-50'
                }`}
              >
                <UserPlus size={18} /> Register
              </button>
            </div>

            <div className="p-6">
              {activeTab === 'login' ? (
                <>
                  <div className="mb-6">
                    <h2 className="text-xl font-bold text-gray-900">Student Login</h2>
                    <p className="text-sm text-gray-500 mt-1">Access your profile, events &amp; results</p>
                  </div>
                  <LoginForm
                    accentColor="emerald"
                    buttonClass="bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800"
                    onSuccess={routeAfterLogin}
                    identifierLabel="PRN"
                  />
                  <div className="mt-5 p-3 bg-emerald-50 border border-emerald-100 rounded-lg">
                    <p className="text-xs text-emerald-700 text-center">
                      🎓 <strong>Pre-registered students:</strong> Your default password is <code className="bg-emerald-100 px-1 rounded font-mono">123</code>.
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <div className="mb-6">
                    <h2 className="text-xl font-bold text-gray-900">Student Registration</h2>
                    <p className="text-sm text-gray-500 mt-1">Create an account to participate in events</p>
                  </div>
                  <RegisterForm onBackToLogin={() => setActiveTab('login')} />
                </>
              )}
            </div>
          </div>

          {/* Tutor link & Scroll-down hint */}
          <div className="mt-6 flex flex-col items-center gap-4">
            <Link
              to="/tutor/login"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-indigo-200 hover:text-white transition-colors"
            >
              <Shield size={14} className="text-indigo-300" /> Tutor Login
            </Link>
            <button
              onClick={scrollToAdmin}
              className="inline-flex flex-col items-center gap-1 text-white/40 hover:text-white/70 transition-colors group"
            >
              <span className="text-xs">Admin / Staff login</span>
              <ChevronDown
                size={20}
                className="animate-bounce group-hover:text-white/80"
              />
            </button>
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════
          ADMIN SECTION  (below the fold)
          ══════════════════════════════════════ */}
      <section
        ref={adminSectionRef}
        className="min-h-screen flex flex-col items-center justify-center p-4 bg-slate-950 relative"
      >
        {/* Background decorative blob */}
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <div className="absolute top-20 right-20 w-80 h-80 bg-indigo-500/5 rounded-full blur-3xl" />
          <div className="absolute bottom-20 left-20 w-80 h-80 bg-blue-500/5 rounded-full blur-3xl" />
        </div>

        <div className="relative w-full max-w-2xl">

          {/* Section header */}
          <div className="text-center mb-10">
            <div className="inline-flex items-center justify-center w-12 h-12 bg-white/5 rounded-2xl mb-3 ring-1 ring-white/10">
              <Lock size={22} className="text-gray-400" />
            </div>
            <h2 className="text-2xl font-bold text-white">Staff Portal</h2>
            <p className="text-gray-500 mt-1 text-sm">
              For administrators and judges — credentials are provided by your institution
            </p>
          </div>

          {/* Two-column cards: Super Admin + Admin */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">

            {/* Super Admin card */}
            <div className="bg-gray-900 rounded-2xl overflow-hidden ring-1 ring-white/10">
              <div className="bg-gradient-to-r from-indigo-700 to-violet-700 p-4 flex items-center gap-3">
                <div className="w-9 h-9 bg-white/20 rounded-xl flex items-center justify-center">
                  <Shield size={18} className="text-white" />
                </div>
                <div>
                  <h3 className="font-bold text-white text-sm">Super Admin</h3>
                  <p className="text-indigo-200 text-xs">Full system control</p>
                </div>
              </div>
              <div className="p-5">
                <LoginForm
                  accentColor="indigo"
                  buttonClass="bg-indigo-600 hover:bg-indigo-700"
                  onSuccess={routeAfterLogin}
                />
              </div>
            </div>

            {/* Admin card */}
            <div className="bg-gray-900 rounded-2xl overflow-hidden ring-1 ring-white/10">
              <div className="bg-gradient-to-r from-blue-700 to-cyan-700 p-4 flex items-center gap-3">
                <div className="w-9 h-9 bg-white/20 rounded-xl flex items-center justify-center">
                  <UserCog size={18} className="text-white" />
                </div>
                <div>
                  <h3 className="font-bold text-white text-sm">Admin</h3>
                  <p className="text-blue-200 text-xs">Manage students &amp; events</p>
                </div>
              </div>
              <div className="p-5">
                <LoginForm
                  accentColor="blue"
                  buttonClass="bg-blue-600 hover:bg-blue-700"
                  onSuccess={routeAfterLogin}
                />
              </div>
            </div>
          </div>

          {/* Judge info banner */}
          <div className="bg-gray-900/60 border border-white/10 rounded-xl p-5 text-center ring-1 ring-white/5">
            <div className="flex items-center justify-center gap-2 mb-2">
              <div className="w-7 h-7 bg-purple-500/20 rounded-lg flex items-center justify-center">
                <Trophy size={14} className="text-purple-400" />
              </div>
              <span className="text-white font-semibold text-sm">Judge Access</span>
            </div>
            <p className="text-gray-400 text-xs leading-relaxed max-w-sm mx-auto">
              Judge accounts are created and assigned by administrators.
              If you are a judge, your login credentials will be provided to you
              when you are assigned to an event. Use the same login page above
              with your provided username &amp; password.
            </p>
          </div>

          <div className="mt-6 flex items-center justify-center gap-5 flex-wrap">
            <Link to="/tutor/login" className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-300 hover:text-indigo-200 underline underline-offset-4">
              <Shield size={14} /> Tutor Login
            </Link>
            <Link to="/verify-certificate" className="inline-flex items-center gap-2 text-xs font-semibold text-indigo-300 hover:text-indigo-200 underline underline-offset-4">
              <Award size={14} /> Public Certificate Verification Portal
            </Link>
          </div>

          <p className="text-center text-gray-600 text-xs mt-4">
            © {new Date().getFullYear()} Sports &amp; Arts Management System. All rights reserved.
          </p>
        </div>
      </section>
    </div>
  );
}
