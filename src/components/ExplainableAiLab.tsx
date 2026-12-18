import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Info } from 'lucide-react';
import {
  STRUCTURED_SYMPTOMS,
  SYMPTOM_LABELS,
  type ModelEvaluationReport,
  type RiskPredictionOutput,
  type StructuredSymptom,
} from '../core/types';
import { api } from '../services/api';
import { ShapPanel } from './ShapPanel';

export function ExplainableAiLab() {
  const [reports, setReports] = useState<ModelEvaluationReport[]>([]);
  const [datasetNotice, setDatasetNotice] = useState('');
  const [loading, setLoading] = useState(true);

  // Interactive SHAP Simulator state
  const [simSymptoms, setSimSymptoms] = useState<StructuredSymptom[]>(['fever', 'cough', 'fatigue']);
  const [simAge, setSimAge] = useState(44);
  const [simDuration, setSimDuration] = useState(4);
  const [simSeverity, setSimSeverity] = useState<'mild' | 'moderate' | 'severe'>('moderate');
  const [simPrediction, setSimPrediction] = useState<RiskPredictionOutput | null>(null);
  const [simLoading, setSimLoading] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .getMlMetrics()
      .then((res) => {
        if (!active) return;
        setReports(res.reports);
        setDatasetNotice(res.datasetNotice);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function runSimulator() {
    setSimLoading(true);
    try {
      const data = await api.predictRisk({
        age: simAge,
        comorbidityCount: 1,
        durationDays: simDuration,
        severity: simSeverity,
        onset: 'gradual',
        symptoms: simSymptoms,
      });
      setSimPrediction(data.prediction);
    } finally {
      setSimLoading(false);
    }
  }

  useEffect(() => {
    runSimulator();
  }, []);

  const primaryReport = reports[0];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Explainable AI (SHAP) &amp; ML Model Evaluation
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Transparent model metrics computed from the holdout test split alongside interactive
          SHAP feature attribution analysis.
        </p>
      </div>

      <div className="flex items-start gap-2.5 p-4 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900">
        <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
        <p>
          <span className="font-semibold">Synthetic Demonstration Benchmark:</span>{' '}
          {datasetNotice ||
            'Metrics below are calculated dynamically on a 150-case test split of synthetic clinical triage records. They are not clinically validated diagnostic metrics.'}
        </p>
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
          Loading ML evaluation metrics...
        </div>
      ) : (
        <>
          {/* Model Comparison Table */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                Test-Set Model Comparison (n = {primaryReport?.testSamples ?? 150} holdout cases)
              </h2>
              <span className="text-xs text-slate-500">
                Train: {primaryReport?.trainSamples ?? 450} · Test: {primaryReport?.testSamples ?? 150}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Model</th>
                    <th className="py-3 px-4">Algorithm</th>
                    <th className="py-3 px-4 text-right">Accuracy</th>
                    <th className="py-3 px-4 text-right">Precision</th>
                    <th className="py-3 px-4 text-right">Recall</th>
                    <th className="py-3 px-4 text-right">F1-Score</th>
                    <th className="py-3 px-4 text-right">ROC-AUC</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {reports.map((rep) => (
                    <tr key={rep.modelName} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-semibold text-slate-900">{rep.modelName}</td>
                      <td className="py-3 px-4 text-xs text-slate-600">{rep.algorithm}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {(rep.accuracy * 100).toFixed(1)}%
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {(rep.macroPrecision * 100).toFixed(1)}%
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {(rep.macroRecall * 100).toFixed(1)}%
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {(rep.macroF1 * 100).toFixed(1)}%
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {rep.macroRocAuc.toFixed(3)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Confusion Matrix & Global SHAP Importance */}
          {primaryReport && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <h2 className="text-base font-semibold text-slate-900">
                  Active Ensemble Confusion Matrix
                </h2>
                <p className="text-xs text-slate-500">
                  Rows = Actual synthetic label · Columns = Predicted class
                </p>
                <div className="overflow-x-auto">
                  <table className="w-full text-center border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-2 px-2 text-left">Actual \ Pred</th>
                        {primaryReport.classLabels.map((lbl) => (
                          <th key={lbl} className="py-2 px-2 font-semibold">
                            {lbl}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {primaryReport.confusionMatrix.map((row, rIdx) => (
                        <tr key={primaryReport.classLabels[rIdx]}>
                          <td className="py-2.5 px-2 text-left font-semibold text-slate-700">
                            {primaryReport.classLabels[rIdx]}
                          </td>
                          {row.map((val, cIdx) => (
                            <td
                              key={cIdx}
                              className={`py-2.5 px-2 font-mono font-semibold tabular-nums rounded ${
                                rIdx === cIdx
                                  ? 'bg-teal-50 text-teal-900'
                                  : val > 0
                                    ? 'bg-amber-50/70 text-amber-900'
                                    : 'text-slate-400'
                              }`}
                            >
                              {val}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <h2 className="text-base font-semibold text-slate-900">
                  Global Mean |SHAP| Feature Importance
                </h2>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={primaryReport.globalFeatureImportance.slice(0, 8)}
                      layout="vertical"
                      margin={{ top: 5, right: 20, left: 20, bottom: 5 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                      <XAxis type="number" tick={{ fontSize: 11, fill: '#475569' }} />
                      <YAxis
                        type="category"
                        dataKey="label"
                        width={195}
                        tick={{ fontSize: 11, fill: '#0f172a' }}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0f172a',
                          border: 'none',
                          borderRadius: '8px',
                          color: '#fff',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="meanAbsShap" fill="#0f766e" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </section>
            </div>
          )}

          {/* Interactive What-If SHAP Explorer */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Interactive Case SHAP Simulator
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Toggle symptoms and clinical parameters to inspect live SHAP attributions from the
                  backend ML model.
                </p>
              </div>
              <button
                type="button"
                disabled={simLoading}
                onClick={runSimulator}
                className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                {simLoading ? 'Computing SHAP...' : 'Recalculate SHAP Attribution'}
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              {STRUCTURED_SYMPTOMS.map((sym) => {
                const active = simSymptoms.includes(sym);
                return (
                  <button
                    key={sym}
                    type="button"
                    onClick={() =>
                      setSimSymptoms((prev) =>
                        prev.includes(sym)
                          ? prev.length > 1
                            ? prev.filter((s) => s !== sym)
                            : prev
                          : [...prev, sym]
                      )
                    }
                    className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                      active
                        ? 'bg-teal-600 text-white border-teal-600'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    {SYMPTOM_LABELS[sym]}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="sim-age" className="block text-xs font-medium text-slate-700 mb-1">
                  Age: {simAge} yrs
                </label>
                <input
                  id="sim-age"
                  type="range"
                  min={18}
                  max={85}
                  value={simAge}
                  onChange={(e) => setSimAge(Number(e.target.value))}
                  className="w-full accent-teal-600"
                />
              </div>
              <div>
                <label htmlFor="sim-dur" className="block text-xs font-medium text-slate-700 mb-1">
                  Duration: {simDuration} days
                </label>
                <input
                  id="sim-dur"
                  type="range"
                  min={1}
                  max={14}
                  value={simDuration}
                  onChange={(e) => setSimDuration(Number(e.target.value))}
                  className="w-full accent-teal-600"
                />
              </div>
              <div>
                <label htmlFor="sim-sev" className="block text-xs font-medium text-slate-700 mb-1">
                  Severity
                </label>
                <select
                  id="sim-sev"
                  value={simSeverity}
                  onChange={(e) => setSimSeverity(e.target.value as 'mild' | 'moderate' | 'severe')}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                >
                  <option value="mild">Mild</option>
                  <option value="moderate">Moderate</option>
                  <option value="severe">Severe</option>
                </select>
              </div>
            </div>
          </section>

          {simPrediction && (
            <ShapPanel
              contributions={simPrediction.shapContributions}
              baseValue={simPrediction.baseValue}
              predictedScore={simPrediction.predictedScore}
              defaultAudience="doctor"
            />
          )}
        </>
      )}
    </div>
  );
}
