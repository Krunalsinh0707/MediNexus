import React, { useState, useEffect, useCallback } from 'react';
import { AlertTriangle, RefreshCw, ShieldCheck, Info } from 'lucide-react';
import { 
  AreaChart, Area, XAxis, YAxis, CartesianGrid, 
  Tooltip as RechartsTooltip, ResponsiveContainer, Legend 
} from 'recharts';
import { useDashboard } from '../../hooks/useDashboard';
import api from '../../services/api';
import { deriveAnalyticsDisplay } from '../clinicalDashboardViewModel';

const AnalyticsPage = () => {
  const { chartData, healthScore, riskData, loading, error, partialError, refetch } = useDashboard();
  const [patientAnalytics, setPatientAnalytics] = useState(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(true);
  const [analyticsError, setAnalyticsError] = useState(null);

  const fetchAnalytics = useCallback(async () => {
    setAnalyticsLoading(true);
    setAnalyticsError(null);
    try {
      const res = await api.get('/analytics/patient');
      setPatientAnalytics(res.data);
    } catch (err) {
      console.error("Patient analytics load notice:", err);
      setPatientAnalytics(null);
      setAnalyticsError('Unable to load patient analytics summary.');
    } finally {
      setAnalyticsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAnalytics();
  }, [fetchAnalytics]);

  const handleRetryAll = () => {
    refetch();
    fetchAnalytics();
  };

  const display = deriveAnalyticsDisplay({
    chartData,
    healthScore,
    riskData,
    dashboardError: error,
    patientAnalytics,
    analyticsError
  });

  const isLoading = loading || analyticsLoading;
  const hasCombinedError = Boolean(error && analyticsError);
  const hasPartialIssue = !hasCombinedError && Boolean(error || analyticsError || partialError);

  return (
    <div className="min-h-screen bg-[#F6F9FB] p-6 lg:p-8">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Page Header */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#0F9D8A] bg-teal-50 px-2.5 py-0.5 rounded">
                Clinical Intelligence
              </span>
              <span className="text-xs text-slate-400 font-medium">• Longitudinal Telemetry</span>
            </div>
            <h1 className="text-xl font-bold text-slate-900 mt-1">Health Analytics & Physiological Trajectory</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Comprehensive telemetry assessment, risk stratification, and multi-parameter trajectory analysis.
            </p>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-center">
            <span className="text-xs text-slate-500 font-medium">Composite Health Score:</span>
            <span className={`px-3 py-1 text-sm font-bold rounded-lg border ${
              display.hasScore
                ? 'bg-teal-50 border-teal-200 text-[#0F9D8A]'
                : 'bg-slate-50 border-slate-200 text-slate-500'
            }`}>
              {isLoading && !display.hasScore ? 'Loading...' : display.scoreDisplay}
            </span>
          </div>
        </div>

        {hasCombinedError && (
          <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-rose-700">
            <div className="flex items-center gap-2.5 text-sm font-semibold">
              <AlertTriangle size={18} className="shrink-0" />
              <span>Unable to load clinical analytics from the server.</span>
            </div>
            <button onClick={handleRetryAll} className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider hover:underline self-start sm:self-center">
              <RefreshCw size={13} /> Retry
            </button>
          </div>
        )}

        {hasPartialIssue && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-amber-800">
            <div className="flex items-center gap-2.5 text-sm font-medium">
              <Info size={18} className="shrink-0" />
              <span>Some analytics endpoints could not be reached. Displayed counts and trajectories reflect only available records.</span>
            </div>
            <button onClick={handleRetryAll} className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider hover:underline self-start sm:self-center">
              <RefreshCw size={13} /> Refresh
            </button>
          </div>
        )}

        {/* Risk Stratification Breakdown */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-1">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Low Risk Scans</span>
            <div className={`text-2xl font-bold ${display.riskSummary.low === null ? 'text-slate-400' : 'text-emerald-600'}`}>
              {display.riskSummary.low ?? 'Unavailable'}
            </div>
            <p className="text-[11px] text-slate-400">Normal reference parameters</p>
          </div>

          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-1">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Moderate Risk</span>
            <div className={`text-2xl font-bold ${display.riskSummary.moderate === null ? 'text-slate-400' : 'text-amber-600'}`}>
              {display.riskSummary.moderate ?? 'Unavailable'}
            </div>
            <p className="text-[11px] text-slate-400">Pre-hypertensive or lifestyle focus</p>
          </div>

          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-1">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Elevated Risk</span>
            <div className={`text-2xl font-bold ${display.riskSummary.high === null ? 'text-slate-400' : 'text-rose-600'}`}>
              {display.riskSummary.high ?? 'Unavailable'}
            </div>
            <p className="text-[11px] text-slate-400">Requires physician consultation</p>
          </div>

          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-1">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Total Reports Analyzed</span>
            <div className={`text-2xl font-bold ${display.totalReports === null ? 'text-slate-400' : 'text-slate-800'}`}>
              {analyticsLoading && display.totalReports === null ? 'Loading...' : (display.totalReports ?? 'Unavailable')}
            </div>
            <p className="text-[11px] text-slate-400">Verified clinical documents</p>
          </div>
        </div>

        {/* Longitudinal Trajectory Chart */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 uppercase tracking-tight">
                Physiological Parameter Progression
              </h2>
              <p className="text-xs text-slate-500">
                Recorded blood pressure and fasting glucose measurements from verified clinical assessments.
              </p>
            </div>
          </div>

          <div className="w-full h-[320px]">
            {loading && display.trajectorySeries.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm font-semibold text-slate-400">
                Loading physiological trajectory...
              </div>
            ) : display.trajectorySeries.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-6 bg-slate-50/70 rounded-xl border border-dashed border-slate-200">
                <p className="text-sm font-bold text-slate-600">No physiological trajectory data available</p>
                <p className="text-xs text-slate-400 mt-1">
                  {error
                    ? 'Unable to retrieve recorded vital measurements.'
                    : 'Recorded blood pressure or glucose assessments are required to display a trajectory.'}
                </p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%" minHeight={300} minWidth={250}>
                <AreaChart data={display.trajectorySeries} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="chartTeal" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#0F9D8A" stopOpacity={0.25} />
                      <stop offset="95%" stopColor="#0F9D8A" stopOpacity={0.0} />
                    </linearGradient>
                    <linearGradient id="chartNavy" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#1E293B" stopOpacity={0.2} />
                      <stop offset="95%" stopColor="#1E293B" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" vertical={false} />
                  <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={{ stroke: '#E2E8F0' }} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <RechartsTooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderRadius: '8px',
                      border: '1px solid #E2E8F0',
                      fontSize: '12px'
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '10px' }} />
                  {display.hasSystolicSeries && (
                    <Area type="monotone" name="Systolic BP (mmHg)" dataKey="bpSys" stroke="#0F9D8A" strokeWidth={2} fillOpacity={1} fill="url(#chartTeal)" />
                  )}
                  {display.hasDiastolicSeries && (
                    <Area type="monotone" name="Diastolic BP (mmHg)" dataKey="bpDia" stroke="#1E293B" strokeWidth={1.5} fillOpacity={1} fill="url(#chartNavy)" />
                  )}
                  {display.hasGlucoseSeries && (
                    <Area type="monotone" name="Glucose (mg/dL)" dataKey="glucose" stroke="#6366F1" strokeWidth={1.5} fillOpacity={0} />
                  )}
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>



        {/* Clinical Disclaimer Box */}
        <div className="p-4 bg-teal-50/50 border border-teal-100 rounded-xl text-xs text-slate-700 leading-relaxed space-y-1">
          <div className="flex items-center gap-1.5 font-bold text-slate-900">
            <ShieldCheck size={16} className="text-[#0F9D8A]" />
            <span>Clinical Intelligence Protocol</span>
          </div>
          <p className="text-[11px] text-slate-600">
            All physiological trajectory markers and risk probabilities represent statistical decision-support pre-analyses. Verified clinical diagnoses are executed exclusively by licensed medical practitioners at MediNexus Hospital.
          </p>
        </div>
      </div>
    </div>
  );
};

export default AnalyticsPage;
