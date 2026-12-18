import { useEffect, useState, type FormEvent } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CheckCircle2, Search } from 'lucide-react';
import { UserRole } from '../core/types';
import { api } from '../services/api';
import type { AdminAnalyticsResponse, AdminUserRecord, AuditLogRecord } from '../types/api';

const URGENCY_COLORS: Record<string, string> = {
  RED: '#dc2626',
  ORANGE: '#d97706',
  YELLOW: '#eab308',
  GREEN: '#0d9488',
};

export function AnalyticsCharts({ analytics }: { analytics: AdminAnalyticsResponse }) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h2 className="text-base font-semibold text-slate-900">Triage Urgency Distribution</h2>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={analytics.urgencyDistribution}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#334155' }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#334155' }} />
              <Tooltip />
              <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                {analytics.urgencyDistribution.map((item) => (
                  <Cell key={item.level} fill={URGENCY_COLORS[item.level] ?? '#0f172a'} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h2 className="text-base font-semibold text-slate-900">Daily Assessment &amp; Review Volume</h2>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={analytics.dailyTrends}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#475569' }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
              <Tooltip />
              <Area
                type="monotone"
                dataKey="total"
                name="Total Submissions"
                stroke="#0f172a"
                fill="#cbd5e1"
              />
              <Area
                type="monotone"
                dataKey="reviewed"
                name="Clinician Confirmed"
                stroke="#0d9488"
                fill="#99f6e4"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>
    </div>
  );
}

export function AnalyticsView() {
  const [analytics, setAnalytics] = useState<AdminAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    api
      .getAdminAnalytics()
      .then((res) => {
        if (active) setAnalytics(res);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading || !analytics) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
        Loading clinical analytics...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Clinical &amp; Platform Analytics</h1>
        <p className="text-sm text-slate-600 mt-1">
          Live triage volume trends, urgency distribution, clinician review completion, and ML
          model performance.
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Registered Patients</div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {analytics.overview.totalPatients}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Total Assessments</div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {analytics.overview.totalAssessments}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Red-Flag Escalations</div>
          <div className="text-2xl font-bold text-red-700 mt-1 tabular-nums">
            {analytics.overview.redFlagEscalations}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Review Completion Rate</div>
          <div className="text-2xl font-bold text-teal-700 mt-1 tabular-nums">
            {analytics.overview.reviewCompletionRate}%
          </div>
        </div>
      </div>

      <AnalyticsCharts analytics={analytics} />
    </div>
  );
}

export function AdminDashboard() {
  const [analytics, setAnalytics] = useState<AdminAnalyticsResponse | null>(null);
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [logFilter, setLogFilter] = useState('');
  const [urgentDays, setUrgentDays] = useState(5);
  const [ageThreshold, setAgeThreshold] = useState(65);
  const [enableRedFlags, setEnableRedFlags] = useState(true);
  const [settingsSaved, setSettingsSaved] = useState(false);
  const [loading, setLoading] = useState(true);

  async function loadAll() {
    setLoading(true);
    try {
      const [an, us, lg, st] = await Promise.all([
        api.getAdminAnalytics(),
        api.getAdminUsers(),
        api.getAuditLogs(),
        api.getTriageSettings(),
      ]);
      setAnalytics(an);
      setUsers(us.users);
      setLogs(lg.logs);
      setUrgentDays(st.triageConfig.urgentDurationThresholdDays);
      setAgeThreshold(st.triageConfig.elevatedAgeThreshold);
      setEnableRedFlags(st.triageConfig.enableRedFlagRules);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handleRoleChange(userId: string, role: UserRole) {
    await api.updateAdminUserRole(userId, { role });
    loadAll();
  }

  async function handleToggleActive(userId: string, currentActive: boolean) {
    await api.updateAdminUserRole(userId, { isActive: !currentActive });
    loadAll();
  }

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    setSettingsSaved(false);
    await api.updateTriageSettings({
      urgentDurationThresholdDays: urgentDays,
      elevatedAgeThreshold: ageThreshold,
      enableRedFlagRules: enableRedFlags,
    });
    setSettingsSaved(true);
    loadAll();
  }

  const filteredLogs = logs.filter((l) => {
    const q = logFilter.trim().toLowerCase();
    if (!q) return true;
    return (
      l.action.toLowerCase().includes(q) ||
      l.actorName.toLowerCase().includes(q) ||
      l.resourceType.toLowerCase().includes(q)
    );
  });

  if (loading || !analytics) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
        Loading administrative console...
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Administrative Governance Console</h1>
        <p className="text-sm text-slate-600 mt-1">
          Manage clinical staff roles, configurable triage rules, model oversight, and immutable
          system audit logs.
        </p>
      </div>

      {/* Top KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Patients</div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {analytics.overview.totalPatients}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Doctors</div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {analytics.overview.totalDoctors}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Assessments</div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {analytics.overview.totalAssessments}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Urgent Cases</div>
          <div className="text-2xl font-bold text-red-700 mt-1 tabular-nums">
            {analytics.overview.urgentCases}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Model Holdout F1</div>
          <div className="text-2xl font-bold text-teal-700 mt-1 tabular-nums">
            {(analytics.modelMetrics.macroF1 * 100).toFixed(1)}%
          </div>
        </div>
      </div>

      {/* Analytics Charts */}
      <AnalyticsCharts analytics={analytics} />

      {/* User & Role Management + Triage Rule Settings */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">User Accounts &amp; Role Control</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Name</th>
                  <th className="py-3 px-4">Email</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Account Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-3 px-4 font-medium text-slate-900">{u.fullName}</td>
                    <td className="py-3 px-4 text-xs text-slate-600 font-mono">{u.email}</td>
                    <td className="py-3 px-4">
                      <select
                        aria-label={`Role for ${u.fullName}`}
                        value={u.role}
                        onChange={(e) => handleRoleChange(u.id, e.target.value as UserRole)}
                        className="px-2.5 py-1 rounded border border-slate-300 text-xs bg-white"
                      >
                        <option value={UserRole.PATIENT}>PATIENT</option>
                        <option value={UserRole.DOCTOR}>DOCTOR</option>
                        <option value={UserRole.ADMIN}>ADMIN</option>
                      </select>
                    </td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => handleToggleActive(u.id, u.isActive)}
                        className={`px-2.5 py-1 rounded text-xs font-medium border ${
                          u.isActive
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-slate-100 text-slate-600 border-slate-300'
                        }`}
                      >
                        {u.isActive ? 'Active' : 'Suspended'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <form
          onSubmit={handleSaveSettings}
          className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-4 self-start"
        >
          <h2 className="text-base font-semibold text-slate-900">
            Triage Classification Settings
          </h2>
          {settingsSaved && (
            <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Triage rules updated and audited.</span>
            </div>
          )}
          <div>
            <label htmlFor="cfg-dur" className="block text-xs font-medium text-slate-700 mb-1">
              Urgent Fever Duration Threshold (days)
            </label>
            <input
              id="cfg-dur"
              type="number"
              min={1}
              max={30}
              value={urgentDays}
              onChange={(e) => setUrgentDays(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label htmlFor="cfg-age" className="block text-xs font-medium text-slate-700 mb-1">
              Elevated Priority Age Threshold (years)
            </label>
            <input
              id="cfg-age"
              type="number"
              min={40}
              max={95}
              value={ageThreshold}
              onChange={(e) => setAgeThreshold(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={enableRedFlags}
              onChange={(e) => setEnableRedFlags(e.target.checked)}
              className="rounded border-slate-300 text-teal-600"
            />
            <span>Enforce emergency red-flag override rules</span>
          </label>
          <button
            type="submit"
            className="w-full px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
          >
            Save Triage Policy
          </button>
        </form>
      </div>

      {/* System Audit Logs */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900">System Security &amp; Triage Audit Logs</h2>
          <div className="relative w-full sm:w-64">
            <Search
              className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={logFilter}
              onChange={(e) => setLogFilter(e.target.value)}
              placeholder="Filter audit events..."
              aria-label="Filter audit logs"
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 text-xs"
            />
          </div>
        </div>
        <div className="overflow-x-auto max-h-96 overflow-y-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                <th className="py-2.5 px-4">Timestamp</th>
                <th className="py-2.5 px-4">Actor</th>
                <th className="py-2.5 px-4">Action</th>
                <th className="py-2.5 px-4">Resource</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredLogs.map((log) => (
                <tr key={log.id}>
                  <td className="py-2.5 px-4 font-mono text-slate-500 tabular-nums whitespace-nowrap">
                    {new Date(log.createdAt).toLocaleString()}
                  </td>
                  <td className="py-2.5 px-4 text-slate-800">
                    {log.actorName} ({log.actorRole})
                  </td>
                  <td className="py-2.5 px-4 font-mono text-slate-900">{log.action}</td>
                  <td className="py-2.5 px-4 font-mono text-slate-600">
                    {log.resourceType} {log.resourceId ? `· ${log.resourceId}` : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
