import React, { useState, useEffect, useCallback } from 'react';
import api from '../services/api';
import { ReportContext } from './useReports';

export const ReportProvider = ({ children }) => {
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchAllHistory = useCallback(async () => {
    setLoading(true);
    try {
      const [diabetesRes, heartRes, htnRes, cbcRes] = await Promise.allSettled([
        api.get('/reports/history'),
        api.get('/heart/history'),
        api.get('/hypertension/history'),
        api.get('/cbc/history'),
      ]);

      const safeExtract = (settledRes) => {
        if (settledRes?.status !== 'fulfilled') return [];
        const d = settledRes.value?.data;
        if (Array.isArray(d)) return d;
        if (d?.reports && Array.isArray(d.reports)) return d.reports;
        return [];
      };

      const rejectedCount = [diabetesRes, heartRes, htnRes, cbcRes].filter(
        (res) => res.status === 'rejected'
      ).length;

      const merged = [
        ...safeExtract(diabetesRes).map((r) => ({
          ...r,
          type: 'diabetes',
          category: 'Diabetes',
          probability: r.probability ?? r.outputs?.ml_model_insights?.probability ?? null,
        })),
        ...safeExtract(heartRes).map((r) => ({
          ...r,
          type: 'heart',
          category: 'Cardiovascular',
          probability: r.probability ?? null,
        })),
        ...safeExtract(htnRes).map((r) => ({
          ...r,
          type: 'hypertension',
          category: 'Hypertension',
          probability: r.probability ?? null,
        })),
        ...safeExtract(cbcRes).map((r) => ({
          ...r,
          type: 'cbc',
          category: 'CBC Analysis',
          probability: r.interpretation?.ml_model_insights?.probability ?? r.probability ?? null,
        })),
      ];

      merged.sort((a, b) => {
        const dateA = new Date(a.created_at || 0);
        const dateB = new Date(b.created_at || 0);
        return dateB - dateA;
      });

      setReports(merged);
      if (rejectedCount === 4) {
        setError('Unable to retrieve legacy screening history. Please retry.');
      } else if (rejectedCount > 0) {
        setError('Some legacy screening history records could not be synchronized.');
      } else {
        setError(null);
      }
    } catch (err) {
      console.error('Failed to fetch history:', err);
      setError('Some medical records could not be synchronized.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const token = localStorage.getItem('token');
    if (token) {
      fetchAllHistory();
    } else {
      setLoading(false);
      setReports([]);
    }
  }, [fetchAllHistory]);

  const saveReport = async (type, payload) => {
    try {
      let endpoint = '';
      if (type === 'diabetes') endpoint = '/reports/save';
      else if (type === 'heart') endpoint = '/heart/save';
      else if (type === 'hypertension') endpoint = '/hypertension/save';
      else if (type === 'cbc') endpoint = '/cbc/save';

      await api.post(endpoint, payload);
      setTimeout(fetchAllHistory, 500);
      return { success: true };
    } catch (err) {
      console.error(`Failed to auto-save ${type} report:`, err);
      return { success: false, error: err };
    }
  };

  return (
    <ReportContext.Provider value={{ reports, loading, error, refreshReports: fetchAllHistory, saveReport }}>
      {children}
    </ReportContext.Provider>
  );
};
