import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  deriveHealthStatusBadge,
  deriveUserDisplayName,
  filterQuickLinks,
  getRoleQuickLinks,
  getUserInitials,
} from './clinicalHeaderModel.js';

const readSrc = (relativePath) => readFileSync(new URL(relativePath, import.meta.url), 'utf8');

test('deriveHealthStatusBadge maps backend /health payloads honestly without fabricating connected status', () => {
  assert.equal(deriveHealthStatusBadge(null).label, 'Checking status…');
  assert.equal(deriveHealthStatusBadge({ status: 'checking' }).label, 'Checking status…');
  assert.equal(
    deriveHealthStatusBadge({ status: 'healthy', connected: true }).label,
    'System Healthy'
  );
  assert.equal(
    deriveHealthStatusBadge({ status: 'unhealthy', connected: false }).label,
    'Database Degraded'
  );
  assert.equal(
    deriveHealthStatusBadge({ status: 'unavailable', connected: null }).label,
    'Status Unavailable'
  );
});

test('deriveUserDisplayName and getUserInitials never fall back to hardcoded personal identities', () => {
  assert.equal(deriveUserDisplayName({ full_name: 'Dr. Jane Doe', role: 'doctor' }), 'Dr. Jane Doe');
  assert.equal(getUserInitials({ full_name: 'Dr. Jane Doe', role: 'doctor' }), 'DJ');

  assert.equal(deriveUserDisplayName({ role: 'doctor' }), 'Clinician');
  assert.equal(getUserInitials({ role: 'doctor' }), 'DR');

  assert.equal(deriveUserDisplayName({ role: 'department_admin' }), 'Administrator');
  assert.equal(getUserInitials({ role: 'department_admin' }), 'AD');

  assert.equal(deriveUserDisplayName({ role: 'patient' }), 'Patient');
  assert.equal(getUserInitials({ role: 'patient' }), 'PT');

  assert.equal(deriveUserDisplayName(null), 'Guest User');
  assert.equal(getUserInitials(null), 'GU');
});

test('getRoleQuickLinks and filterQuickLinks isolate role routes and preserve Profile/Settings access', () => {
  const patientLinks = getRoleQuickLinks('patient');
  assert.equal(patientLinks.some((l) => l.path === '/profile'), true);
  assert.equal(patientLinks.some((l) => l.path === '/settings'), true);
  assert.equal(patientLinks.some((l) => l.path === '/clinical-telemetry'), true);
  assert.equal(patientLinks.some((l) => l.path.startsWith('/admin')), false);

  const doctorLinks = getRoleQuickLinks('doctor');
  assert.equal(doctorLinks.some((l) => l.path === '/doctor/dashboard'), true);
  assert.equal(doctorLinks.some((l) => l.path === '/appointments'), false);

  const deptAdminLinks = getRoleQuickLinks('department_admin');
  assert.equal(deptAdminLinks.some((l) => l.path === '/pharmacy'), true);
  assert.equal(deptAdminLinks.some((l) => l.path === '/laboratory'), true);
  assert.equal(deptAdminLinks.some((l) => l.path === '/radiology'), true);
  assert.equal(deptAdminLinks.some((l) => l.path === '/inventory'), true);

  const filtered = filterQuickLinks(patientLinks, 'billing');
  assert.deepEqual(
    filtered.map((l) => l.path),
    ['/my-billing']
  );
});

test('ClinicalHeader, PatientHeader, and Sidebar remove fabricated status/identities and expose profile/settings navigation', () => {
  const clinicalHeader = readSrc('./ClinicalHeader.jsx');
  const patientHeader = readSrc('./PatientDashboard/PatientHeader.jsx');
  const sidebar = readSrc('./Sidebar.jsx');
  const profile = readSrc('../pages/Profile.jsx');

  assert.equal(/Live Status/.test(clinicalHeader), false);
  assert.match(clinicalHeader, /api\.get\('\/health'\)/);
  assert.match(clinicalHeader, /notificationService\.getMyNotifications/);
  assert.match(clinicalHeader, /to="\/profile"/);
  assert.match(clinicalHeader, /to="\/settings"/);

  assert.equal(/Krunalsinh Mori/.test(patientHeader), false);
  assert.equal(/Krunalsinh Mori/.test(profile), false);
  assert.match(patientHeader, /to="\/settings"/);
  assert.match(patientHeader, /role="dialog"/);

  assert.match(sidebar, /path: '\/own-report'/);
  assert.match(sidebar, /path: '\/profile'/);
  assert.match(sidebar, /path: '\/settings'/);
});

test('App.jsx fixes React Refresh export, routes Dashboard, and DoctorAppointments imports FileText', () => {
  const app = readSrc('../App.jsx');
  const layoutContext = readSrc('../context/LayoutContext.js');
  const doctorApps = readSrc('../pages/doctor/DoctorAppointments.jsx');

  assert.equal(/export const useLayout/.test(app), false);
  assert.match(layoutContext, /export const useLayout/);
  assert.match(app, /path="\/clinical-telemetry"/);
  assert.match(doctorApps, /\bFileText\b[\s\S]*from 'lucide-react'/);
});

test('Clinical operations workspaces and modals avoid window.prompt and gate role-specific CTAs', () => {
  const filesWithoutPrompt = [
    '../pages/laboratory/LaboratoryWorkspace.jsx',
    '../pages/radiology/RadiologyWorkspace.jsx',
    '../pages/InpatientWorkspace.jsx',
    '../pages/NursingWorkspace.jsx',
    '../pages/doctor/DoctorEncounterWorkspace.jsx',
    '../pages/doctor/ClinicalOrdersPanel.jsx',
    '../pages/doctor/MedicationOrdersPanel.jsx',
    '../pages/admin/EncounterQueue.jsx',
  ];

  for (const file of filesWithoutPrompt) {
    assert.equal(/window\.prompt\s*\(/.test(readSrc(file)), false, `Unexpected window.prompt in ${file}`);
  }

  const deptsPage = readSrc('../pages/departments/DepartmentsPage.jsx');
  const deptModal = readSrc('./DepartmentDetailsModal.jsx');
  const deptDrawer = readSrc('./DepartmentSelectDrawer.jsx');
  const doctorsPage = readSrc('../pages/patient/DoctorsPage.jsx');

  assert.match(deptsPage, /canBookAsPatient/);
  assert.match(deptModal, /canUsePatientFlows/);
  assert.match(deptModal, /useDialogAccessibility/);
  assert.match(deptDrawer, /useDialogAccessibility/);
  assert.match(deptDrawer, /role="dialog"/);
  assert.match(doctorsPage, /loadError/);
});
