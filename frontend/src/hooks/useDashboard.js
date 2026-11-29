import { useState, useEffect, useCallback } from 'react';
import { dashboardService } from '../services/dashboardService';
import { buildDashboardState } from '../pages/patient/patientDashboardModel';

export const useDashboard = () => {
  const [vitals, setVitals] = useState(null);
  const [healthScore, setHealthScore] = useState(null);
  const [chartData, setChartData] = useState([]);
  const [telemetry, setTelemetry] = useState([]);
  const [riskData, setRiskData] = useState({ low: 0, moderate: 0, high: 0 });
  const [insights, setInsights] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [partialError, setPartialError] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(null);

  const fetchAll = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    setPartialError(false);

    try {
      const results = await Promise.allSettled([
        dashboardService.getDiabetesHistory(),
        dashboardService.getHeartHistory(),
        dashboardService.getHypertensionHistory(),
        dashboardService.getCbcHistory()
      ]);

      const [diabetesRes, heartRes, htnRes, cbcRes] = results;
      const rejectedCount = results.filter((r) => r.status === 'rejected').length;

      if (rejectedCount === results.length) {
        setError('Unable to load clinical measurements from the server.');
        setVitals(null);
        setHealthScore(null);
        setChartData([]);
        setTelemetry([]);
        setRiskData({ low: 0, moderate: 0, high: 0 });
        setInsights(null);
        return;
      }

      if (rejectedCount > 0) {
        setPartialError(true);
      }

      const dHistory =
        diabetesRes.status === 'fulfilled' && Array.isArray(diabetesRes.value?.reports)
          ? diabetesRes.value.reports
          : [];
      const hHistory =
        heartRes.status === 'fulfilled' && Array.isArray(heartRes.value?.reports)
          ? heartRes.value.reports
          : [];
      const htnHistory =
        htnRes.status === 'fulfilled' && Array.isArray(htnRes.value?.reports)
          ? htnRes.value.reports
          : [];
      const cbcHistory =
        cbcRes.status === 'fulfilled' && Array.isArray(cbcRes.value?.reports)
          ? cbcRes.value.reports
          : [];

      const nextState = buildDashboardState({
        diabetesReports: dHistory,
        heartReports: hHistory,
        hypertensionReports: htnHistory,
        cbcReports: cbcHistory
      });

      setVitals(nextState.vitals);
      setHealthScore(nextState.healthScore);
      setChartData(nextState.chartData);
      setTelemetry(nextState.telemetry);
      setRiskData(nextState.riskData);
      setInsights(nextState.insights);
      setLastUpdated(new Date());
    } catch (err) {
      console.error('Dashboard clinical telemetry fetch failed:', err);
      setError('Unable to load clinical measurements from the server.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
    const interval = setInterval(() => fetchAll(true), 60000);
    return () => clearInterval(interval);
  }, [fetchAll]);

  return {
    vitals,
    healthScore,
    chartData,
    telemetry,
    riskData,
    insights,
    loading,
    error,
    partialError,
    lastUpdated,
    refetch: () => fetchAll(false)
  };
};
