import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useDashboard } from '../../hooks/useDashboard';
import { useLayout } from '../../context/LayoutContext';
import { getMyReports } from '../../services/medicalReportsService';
import { getMyAppointments, getAllDoctors, getDepartments } from '../../services/hospitalService';
import {
  deriveHealthMetrics,
  deriveAlertData,
  deriveHistoricalData,
  deriveActivities
} from './patientDashboardModel';

// Redesigned Clinical Dashboard Components
import PatientHeader from '../../components/PatientDashboard/PatientHeader';
import WelcomeSection from '../../components/PatientDashboard/WelcomeSection';
import PriorityFocus from '../../components/PatientDashboard/PriorityFocus';
import HealthSummary from '../../components/PatientDashboard/HealthSummary';
import HealthTrendChart from '../../components/PatientDashboard/HealthTrendChart';
import UpcomingAppointments from '../../components/PatientDashboard/UpcomingAppointments';
import CareTeam from '../../components/PatientDashboard/CareTeam';
import HospitalDepartments from '../../components/PatientDashboard/HospitalDepartments';
import MedicalReports from '../../components/PatientDashboard/MedicalReports';
import RecentActivity from '../../components/PatientDashboard/RecentActivity';
import EmergencyAssistance from '../../components/PatientDashboard/EmergencyAssistance';
import ReportDetailModal from '../../components/ReportDetailModal';
import SubmitReportModal from '../../components/PatientDashboard/SubmitReportModal';

const PatientDashboard = () => {
  const { user } = useAuth();
  const { toggleSidebar } = useLayout();
  const navigate = useNavigate();

  // Core telemetry & risk calculation from hook
  const {
    vitals,
    chartData,
    refetch: refetchVitals,
    loading: vitalsLoading,
    error: vitalsError,
    partialError: vitalsPartialError
  } = useDashboard();

  // Local data state
  const [reports, setReports] = useState([]);
  const [reportsError, setReportsError] = useState('');
  const [appointments, setAppointments] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [refreshing, setRefreshing] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [dashboardError, setDashboardError] = useState(null);
  const [partialLoadWarning, setPartialLoadWarning] = useState(false);
  const [lastSyncTime, setLastSyncTime] = useState(new Date());

  // Report modals
  const [selectedReport, setSelectedReport] = useState(null);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [reportForSubmission, setReportForSubmission] = useState(null);
  const [isSubmitModalOpen, setIsSubmitModalOpen] = useState(false);

  // Fetch real hospital data
  const fetchDashboardData = useCallback(async () => {
    setDashboardError(null);
    setPartialLoadWarning(false);

    try {
      const results = await Promise.allSettled([
        getMyReports(),
        getMyAppointments(),
        getAllDoctors(),
        getDepartments()
      ]);

      const [repRes, appRes, docRes, deptRes] = results;
      const rejectedCount = results.filter((r) => r.status === 'rejected').length;

      setReports(repRes.status === 'fulfilled' && Array.isArray(repRes.value) ? repRes.value : []);
      setReportsError(repRes.status === 'rejected' ? 'Unable to load medical reports.' : '');
      setAppointments(appRes.status === 'fulfilled' && Array.isArray(appRes.value) ? appRes.value : []);
      setDoctors(docRes.status === 'fulfilled' && Array.isArray(docRes.value) ? docRes.value : []);
      setDepartments(deptRes.status === 'fulfilled' && Array.isArray(deptRes.value) ? deptRes.value : []);

      if (rejectedCount === results.length) {
        setDashboardError('Unable to load your dashboard records. Please try again.');
      } else if (rejectedCount > 0) {
        setPartialLoadWarning(true);
      }

      setLastSyncTime(new Date());
    } catch (err) {
      console.error('Dashboard clinical sync error:', err);
      setDashboardError('Unable to load your dashboard records. Please try again.');
    } finally {
      setRefreshing(false);
      setInitialLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  const handleManualRefresh = async () => {
    setRefreshing(true);
    await Promise.all([
      fetchDashboardData(),
      refetchVitals()
    ]);
  };

  // Derive Patient Health Metrics for Section 6 (Current Health)
  const healthMetrics = useMemo(() => deriveHealthMetrics(vitals), [vitals]);

  // Derive Priority Focus Alert Data
  const alertData = useMemo(
    () => deriveAlertData(healthMetrics, reports),
    [healthMetrics, reports]
  );

  // Next Appointment
  const nextAppointment = useMemo(() => {
    const valid = appointments.filter((a) => a.status === 'CONFIRMED' || a.status === 'REQUESTED');
    if (valid.length === 0) return null;
    valid.sort((a, b) => new Date(a.appointment_date) - new Date(b.appointment_date));
    return valid[0];
  }, [appointments]);

  // Historical data for Health Trends chart (real data only)
  const historicalData = useMemo(() => deriveHistoricalData(chartData), [chartData]);

  // Derived real activity list (real reports & appointments only)
  const derivedActivities = useMemo(
    () => deriveActivities(reports, appointments),
    [reports, appointments]
  );

  const handleOpenReportDetail = (report) => {
    setSelectedReport(report);
    setIsReportModalOpen(true);
  };

  const handleOpenSubmitModal = (report) => {
    setReportForSubmission(report);
    setIsSubmitModalOpen(true);
  };

  const handleReportSubmitted = () => {
    fetchDashboardData();
  };

  const isLoading = initialLoading || (vitalsLoading && !vitals && !vitalsError);
  const combinedError = dashboardError || vitalsError;
  const hasPartialWarning = !combinedError && (partialLoadWarning || vitalsPartialError);

  return (
    <div className="min-h-screen bg-[#F6F9FB] text-slate-800 flex flex-col">
      {/* ── TOP HEADER (Logo, Search, Notifications, Patient Avatar & Profile) ── */}
      <PatientHeader
        user={user}
        onToggleSidebar={toggleSidebar}
      />

      {/* ── MAIN DASHBOARD CONTAINER ── */}
      <main className="flex-1 max-w-[1600px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-7 sm:py-9">
        {isLoading ? (
          /* Clean Skeleton Loader */
          <div className="space-y-8 animate-pulse">
            <div className="h-20 bg-slate-200/70 rounded-2xl w-2/3" />
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="h-44 bg-slate-200/70 rounded-2xl" />
              <div className="h-44 bg-slate-200/70 rounded-2xl" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="h-32 bg-slate-200/70 rounded-2xl" />
              <div className="h-32 bg-slate-200/70 rounded-2xl" />
              <div className="h-32 bg-slate-200/70 rounded-2xl" />
              <div className="h-32 bg-slate-200/70 rounded-2xl" />
            </div>
          </div>
        ) : (
          <>
            {/* ── SECTION 4: WELCOME SECTION ── */}
            <WelcomeSection
              userName={user?.full_name}
              lastSyncTime={lastSyncTime}
              refreshing={refreshing}
              onRefresh={handleManualRefresh}
            />

            {(combinedError || hasPartialWarning) && (
              <div
                role="alert"
                className={`mb-6 rounded-2xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  combinedError
                    ? 'bg-red-50 border-red-200 text-red-800'
                    : 'bg-amber-50 border-amber-200 text-amber-900'
                }`}
              >
                <p className="text-xs sm:text-sm font-medium">
                  {combinedError ||
                    'Some clinical data sources could not be reached. Available records are shown below; missing items are marked unavailable.'}
                </p>
                <button
                  type="button"
                  onClick={handleManualRefresh}
                  className="self-start sm:self-auto px-3 py-1.5 rounded-lg text-xs font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  Retry sync
                </button>
              </div>
            )}

            {/* ── SECTION 5: PRIORITY FOCUS (2 Prominent Cards) ── */}
            <PriorityFocus
              alertData={alertData}
              nextAppointment={nextAppointment}
              onViewAppointmentDetails={() => navigate('/appointments')}
              onOpenConsultation={() => navigate('/patient/chat')}
            />

            {/* ── SECTION 6: CURRENT HEALTH (4 Metric Cards) ── */}
            <HealthSummary
              metrics={healthMetrics}
            />

            {/* ── 2-COLUMN LAYOUT BELOW: LEFT MAIN (66%) & RIGHT RAIL (34%) ── */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">

              {/* ── LEFT COLUMN (8 cols): Trends, AI Insights, Reports, Activity ── */}
              <div className="lg:col-span-8 space-y-8 min-w-0">

                {/* SECTION 7: Health Trends */}
                <HealthTrendChart
                  historicalData={historicalData}
                />

                {/* SECTION 12: Medical Reports */}
                <MedicalReports
                  reports={reports}
                  loading={initialLoading}
                  error={reportsError}
                  onRetry={handleManualRefresh}
                  onViewReport={handleOpenReportDetail}
                  onSubmitReportToDoctor={handleOpenSubmitModal}
                />

                {/* SECTION 14: Recent Activity */}
                <RecentActivity
                  activities={derivedActivities}
                />
              </div>

              {/* ── RIGHT COLUMN (4 cols): Appointments, Care Team, Departments, Emergency ── */}
              <div className="lg:col-span-4 space-y-6 min-w-0">

                {/* SECTION 8: Upcoming Appointments */}
                <UpcomingAppointments
                  appointments={appointments}
                />

                {/* SECTION 9: My Care Team */}
                <CareTeam
                  doctors={doctors}
                />

                {/* SECTION 10: Hospital Departments */}
                <HospitalDepartments
                  departments={departments}
                />

                {/* SECTION 15: Emergency Assistance */}
                <EmergencyAssistance />
              </div>
            </div>
          </>
        )}
      </main>

      {/* ── MODALS: REPORT DETAIL & REPORT SUBMISSION TO DOCTOR ── */}
      <ReportDetailModal
        report={selectedReport}
        reportCategory="medical_report"
        actorRole={user?.role || 'patient'}
        currentUserId={user?.id ?? user?.user_id ?? null}
        isOpen={isReportModalOpen}
        onClose={() => setIsReportModalOpen(false)}
      />

      <SubmitReportModal
        report={reportForSubmission}
        doctors={doctors}
        departments={departments}
        isOpen={isSubmitModalOpen}
        onClose={() => setIsSubmitModalOpen(false)}
        onSubmitted={handleReportSubmitted}
      />
    </div>
  );
};

export default PatientDashboard;
