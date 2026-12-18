import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Info } from 'lucide-react';
import type { ShapContribution } from '../core/types';

interface ShapPanelProps {
  contributions: ShapContribution[];
  baseValue: number;
  predictedScore: number;
  defaultAudience?: 'doctor' | 'patient';
}

export function ShapPanel({
  contributions,
  baseValue,
  predictedScore,
  defaultAudience = 'doctor',
}: ShapPanelProps) {
  const [audience, setAudience] = useState<'doctor' | 'patient'>(defaultAudience);

  const chartData = contributions.slice(0, 8).map((c) => ({
    name: c.label.replace(/^Reported /, ''),
    shapValue: Number(c.shapValue.toFixed(4)),
    featureValue: String(c.featureValue),
  }));

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-100 pb-4">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            Explainable AI — SHAP Feature Attributions
          </h3>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            Baseline expectation E[f(X)]: {baseValue.toFixed(3)} · Model log-odds score:{' '}
            {predictedScore.toFixed(3)}
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setAudience('doctor')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              audience === 'doctor'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Clinician Detail
          </button>
          <button
            type="button"
            onClick={() => setAudience('patient')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              audience === 'patient'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Patient Summary
          </button>
        </div>
      </div>

      {chartData.length > 0 ? (
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={chartData}
              layout="vertical"
              margin={{ top: 6, right: 24, left: 20, bottom: 6 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
              <XAxis
                type="number"
                tick={{ fontSize: 11, fill: '#475569' }}
                axisLine={{ stroke: '#cbd5e1' }}
              />
              <YAxis
                type="category"
                dataKey="name"
                width={150}
                tick={{ fontSize: 11, fill: '#0f172a' }}
                axisLine={{ stroke: '#cbd5e1' }}
              />
              <ReferenceLine x={0} stroke="#64748b" strokeWidth={1.5} />
              <Tooltip
                formatter={(value: unknown) => [
                  `${Number(value) >= 0 ? '+' : ''}${Number(value).toFixed(4)}`,
                  'SHAP Contribution',
                ]}
                contentStyle={{
                  backgroundColor: '#0f172a',
                  border: 'none',
                  borderRadius: '8px',
                  color: '#f8fafc',
                  fontSize: '12px',
                }}
              />
              <Bar dataKey="shapValue" radius={[4, 4, 4, 4]}>
                {chartData.map((entry, idx) => (
                  <Cell
                    key={`cell-${idx}`}
                    fill={entry.shapValue >= 0 ? '#dc2626' : '#0d9488'}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="text-sm text-slate-500">No SHAP feature attributions available for this case.</p>
      )}

      <div className="space-y-2.5">
        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>Factors influencing this model output</span>
          <span className="tabular-nums">
            Positive (+): increases acuity score · Negative (-): reduces acuity score
          </span>
        </div>
        <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
          {contributions.slice(0, 6).map((c) => (
            <div
              key={c.feature}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-3 bg-white text-sm"
            >
              <div className="space-y-0.5">
                <div className="font-medium text-slate-900">
                  {c.label}{' '}
                  <span className="text-xs font-normal text-slate-500">
                    ({String(c.featureValue)})
                  </span>
                </div>
                <p className="text-xs text-slate-600">
                  {audience === 'doctor' ? c.doctorSummary : c.patientSummary}
                </p>
              </div>
              <span
                className={`font-mono text-xs font-semibold tabular-nums whitespace-nowrap shrink-0 ${
                  c.shapValue > 0.015
                    ? 'text-red-700'
                    : c.shapValue < -0.015
                      ? 'text-teal-700'
                      : 'text-slate-500'
                }`}
              >
                {c.shapValue >= 0 ? '+' : ''}
                {c.shapValue.toFixed(4)}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="flex items-start gap-2.5 p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600">
        <Info className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" aria-hidden="true" />
        <p>
          SHAP explains how input features influenced this demonstration model output. It does not
          establish medical causation or replace clinical judgment.
        </p>
      </div>
    </section>
  );
}
