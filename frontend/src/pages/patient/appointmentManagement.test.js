import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { computeNextFocusWrapIndex } from '../../components/appointments/modalFocusTrap.js';

import { createHospitalService } from '../../services/hospitalService.js';
import {
  generateIdempotencyKey,
  isValidUuidV4,
} from '../../utils/idempotencyKey.js';
import {
  APPOINTMENT_OPERATION_STORAGE_KEY,
  APPOINTMENT_OPERATION_TYPES,
  MAX_PENDING_APPOINTMENT_OPERATIONS,
  PERMITTED_APPOINTMENT_STORAGE_FIELDS,
  UNRESOLVED_APPOINTMENT_AGE_WARNING_MS,
  clearPendingAppointmentOperations,
  isAppointmentOperationMetadataAged,
  loadPendingAppointmentOperations,
  pickPermittedAppointmentOperationMetadata,
  savePendingAppointmentOperations,
} from './appointmentOperationStorage.js';
import {
  APPOINTMENT_MUTATION_ACTIONS,
  APPOINTMENT_OUTCOME_KINDS,
  APPOINTMENT_RECOVERY_STATES,
  APPOINTMENT_UNKNOWN_SUBSTATES,
  KEYED_APPOINTMENT_MUTATION_TIMEOUT_MS,
  MAX_AUTO_RECONCILIATION_ATTEMPTS,
  UNCERTAIN_APPOINTMENT_MESSAGE,
  UNRESOLVED_PHASES,
  canCheckAppointmentOperationStatus,
  canRetryAppointmentOperation,
  classifyAppointmentMutationOutcome,
  classifyKeyedAppointmentReconcileOutcome,
  classifyKeyedAppointmentWriteOutcome,
  deriveAppointmentEligibility,
  evaluateRefreshedAppointmentOutcome,
  extractDateOnly,
  formatAppointmentDateDisplay,
  isValidDateOnly,
  parseRetryAfterSeconds,
  resolveAppointmentRecoveryCapabilities,
  validateRescheduleSelection,
} from './appointmentManagementModel.js';
import { createAppointmentManagementStore } from './appointmentManagementStore.js';
import { resolvePatientAccountScope } from '../../context/useAppointmentManagement.js';

function sampleAppointment(overrides = {}) {
  return {
    id: 18,
    doctor_id: 7,
    doctor_name: 'Avery Patel',
    specialization: 'Cardiology',
    department_name: 'Cardiology',
    appointment_date: '2099-12-01 10:30',
    time_slot: '10:30 AM',
    reason: 'Follow-up consultation',
    status: 'REQUESTED',
    notes: null,
    can_cancel: true,
    can_reschedule: true,
    eligibility_reason: null,
    ...overrides,
  };
}

function sampleAvailability(overrides = {}) {
  return {
    success: true,
    timezone: 'Asia/Kolkata',
    doctor_id: 7,
    doctor_name: 'Dr. Avery Patel',
    date: '2099-12-02',
    hospital_date: '2026-12-04',
    is_working_day: true,
    slots: ['09:00 AM', '10:30 AM', '11:00 AM', '11:30 AM'],
    available_slots: ['11:00 AM', '11:30 AM'],
    unavailable_slots: ['09:00 AM', '10:30 AM'],
    booked_slots_count: 2,
    message: 'Found 2 available slots.',
    ...overrides,
  };
}

// ── 1. Eligibility & Fail-Closed Handling ────────────────────────────────────

test('eligibility honors authoritative backend flags and fails closed when missing, invalid, or missing doctor_id', () => {
  const eligible = deriveAppointmentEligibility(sampleAppointment());
  assert.equal(eligible.canCancel, true);
  assert.equal(eligible.canReschedule, true);
  assert.equal(eligible.eligibilityUnavailable, false);

  const completed = deriveAppointmentEligibility(
    sampleAppointment({
      status: 'COMPLETED',
      can_cancel: false,
      can_reschedule: false,
      eligibility_reason: 'VISIT_WORKFLOW_REQUIRED',
    })
  );
  assert.equal(completed.canCancel, false);
  assert.equal(completed.canReschedule, false);
  assert.match(completed.reasonText, /visit workflow/i);

  // Missing or non-boolean flags fail closed even if status looks active
  const missingFlags = deriveAppointmentEligibility(
    sampleAppointment({
      status: 'REQUESTED',
      can_cancel: undefined,
      can_reschedule: 'true',
    })
  );
  assert.equal(missingFlags.canCancel, false);
  assert.equal(missingFlags.canReschedule, false);
  assert.equal(missingFlags.eligibilityUnavailable, true);
  assert.match(missingFlags.reasonText, /could not be verified/i);

  // Missing doctor_id on GET /appointments/my fails closed for rescheduling without guessing from name, while keeping cancel permitted
  const missingDoctorId = deriveAppointmentEligibility(
    sampleAppointment({ doctor_id: undefined, can_cancel: true, can_reschedule: true })
  );
  assert.equal(missingDoctorId.canCancel, true);
  assert.equal(missingDoctorId.canReschedule, false);
  assert.equal(missingDoctorId.rescheduleDoctorUnavailable, true);
  assert.match(missingDoctorId.reasonText, /physician identifier/i);

  // Backend eligibility takes precedence over frontend status assumptions
  const backendOverridesStatus = deriveAppointmentEligibility(
    sampleAppointment({
      status: 'COMPLETED',
      can_cancel: true,
      can_reschedule: false,
      eligibility_reason: null,
    })
  );
  assert.equal(backendOverridesStatus.canCancel, true);
  assert.equal(backendOverridesStatus.canReschedule, false);
});

// ── 2. Service Contract & Regression Compatibility ───────────────────────────

test('hospitalService calls BE-002 endpoints with empty cancel body, minimal reschedule payload, and preserves existing exports', async () => {
  const calls = [];
  const mockHttp = {
    get: async (url, config) => {
      calls.push({ method: 'GET', url, config });
      return { data: [] };
    },
    post: async (...args) => {
      calls.push({ method: 'POST', args });
      return {
        data: {
          id: 18,
          doctor_id: 7,
          appointment_date: '2099-12-02 11:00',
          time_slot: '11:00 AM',
          status: 'REQUESTED',
        },
      };
    },
    put: async (url, body) => {
      calls.push({ method: 'PUT', url, body });
      return { data: { message: 'ok' } };
    },
  };

  const svc = createHospitalService(mockHttp);

  await svc.cancelPatientAppointment(18);
  assert.deepEqual(calls[0], { method: 'POST', args: ['/appointments/18/cancel'] });

  await svc.reschedulePatientAppointment(18, {
    appointment_date: '2099-12-02',
    time_slot: '11:00 AM',
    doctor_id: 99,
    patient_id: 22,
  });
  assert.deepEqual(calls[1], {
    method: 'POST',
    args: [
      '/appointments/18/reschedule',
      { appointment_date: '2099-12-02', time_slot: '11:00 AM' },
    ],
  });

  // Invalid date or ID fails locally before issuing HTTP call
  await assert.rejects(() => svc.cancelPatientAppointment(null), /appointment identifier/i);
  await assert.rejects(
    () =>
      svc.reschedulePatientAppointment(18, {
        appointment_date: '2099-02-30',
        time_slot: '11:00 AM',
      }),
    /calendar date/i
  );
  assert.equal(calls.length, 2);

  // Existing booking & doctor methods stay intact
  await svc.bookAppointment({
    doctor_id: 7,
    department_id: 3,
    appointment_date: '2099-12-01',
    time_slot: '10:30 AM',
  });
  await svc.getAppointmentAvailability(7, '2099-12-01');
  await svc.getMyAppointments();
  await svc.getDoctorAppointments();
  await svc.updateAppointmentStatus(18, 'CONFIRMED', 'Confirmed');
  assert.equal(calls[2].args[0], '/appointments');
  assert.equal(calls[3].url, '/appointments/doctor/7/availability');
  assert.deepEqual(calls[3].config, { params: { date_str: '2099-12-01' } });
  assert.equal(calls[4].url, '/appointments/my');
  assert.equal(calls[5].url, '/appointments/doctor');
  assert.equal(calls[6].url, '/appointments/18/status');
});

// ── 3. Cancellation Workflow ─────────────────────────────────────────────────

test('cancellation requires explicit confirmation, prevents duplicates, refreshes list, and handles repeated conflict', async () => {
  let cancelCalls = 0;
  let resolveFirstCancel;
  let myApps = [sampleAppointment()];

  const svc = createHospitalService({
    get: async (url) => {
      if (url === '/appointments/my') return { data: myApps };
      throw new Error(`Unexpected GET ${url}`);
    },
    post: (url) => {
      if (url === '/appointments/18/cancel') {
        cancelCalls += 1;
        if (cancelCalls === 1) {
          return new Promise((resolve) => {
            resolveFirstCancel = () => {
              myApps = [
                sampleAppointment({
                  status: 'CANCELLED',
                  can_cancel: false,
                  can_reschedule: false,
                  eligibility_reason: 'INVALID_STATE',
                }),
              ];
              resolve({
                data: {
                  id: 18,
                  doctor_id: 7,
                  appointment_date: '2099-12-01 10:30',
                  time_slot: '10:30 AM',
                  status: 'CANCELLED',
                },
              });
            };
          });
        }
        return Promise.reject({
          response: {
            status: 409,
            data: {
              detail: {
                code: 'INVALID_STATE',
                message: 'This appointment cannot be cancelled from its current status.',
              },
            },
          },
        });
      }
      throw new Error(`Unexpected POST ${url}`);
    },
  });

  const store = createAppointmentManagementStore({ service: svc });
  store.setAccountScope('22');
  await store.loadAppointments();

  // Opening dialog does NOT mutate until submitCancel
  const opened = store.openCancelDialog(18);
  assert.equal(opened.opened, true);
  assert.equal(cancelCalls, 0);

  // Rapid duplicate cancellation and conflicting reschedule are blocked while in flight
  const firstCancel = store.submitCancel(18);
  const duplicateCancel = await store.submitCancel(18);
  const conflictingReschedule = store.openRescheduleDialog(18);
  assert.equal(duplicateCancel.blocked, true);
  assert.equal(conflictingReschedule.blocked, true);
  assert.equal(cancelCalls, 1);

  // Closing the dialog while in-flight must NOT clear the in-flight lock
  store.closeCancelDialog();
  assert.equal(store.getState().inFlightByAppointmentId[18], 'cancel');

  resolveFirstCancel();
  const res = await firstCancel;
  assert.equal(res.outcome.kind, APPOINTMENT_OUTCOME_KINDS.COMMITTED);
  assert.equal(store.getState().appointments[0].status, 'CANCELLED');
  assert.equal(store.getState().appointments[0].can_cancel, false);
  assert.equal(store.getState().appointments[0].can_reschedule, false);

  // Simulate stale UI button triggering a repeated cancellation conflict (409 INVALID_STATE)
  const staleStore = createAppointmentManagementStore({
    service: createHospitalService({
      get: async () => ({
        data: [
          sampleAppointment({
            status: 'CANCELLED',
            can_cancel: false,
            can_reschedule: false,
            eligibility_reason: 'INVALID_STATE',
          }),
        ],
      }),
      post: async () => {
        throw {
          response: {
            status: 409,
            data: {
              detail: {
                code: 'INVALID_STATE',
                message: 'Already cancelled.',
              },
            },
          },
        };
      },
    }),
  });
  staleStore.setAccountScope('22');
  // Seed stale state first with an eligible flag
  const conflictSvc = {
    getMyAppointments: async () => [
      sampleAppointment({
        status: 'CANCELLED',
        can_cancel: false,
        can_reschedule: false,
        eligibility_reason: 'INVALID_STATE',
      }),
    ],
    cancelPatientAppointment: async () => {
      throw {
        response: {
          status: 409,
          data: { detail: { code: 'INVALID_STATE', message: 'Already cancelled.' } },
        },
      };
    },
  };
  let listCall = 0;
  conflictSvc.getMyAppointments = async () => {
    listCall += 1;
    if (listCall === 1) return [sampleAppointment()];
    return [
      sampleAppointment({
        status: 'CANCELLED',
        can_cancel: false,
        can_reschedule: false,
        eligibility_reason: 'INVALID_STATE',
      }),
    ];
  };
  const conflictStore = createAppointmentManagementStore({ service: conflictSvc });
  conflictStore.setAccountScope('22');
  await conflictStore.loadAppointments();
  conflictStore.openCancelDialog(18);
  const conflictRes = await conflictStore.submitCancel(18);
  assert.equal(conflictRes.outcome.code, 'INVALID_STATE');
  assert.equal(listCall, 2);
  assert.equal(conflictStore.getState().appointments[0].status, 'CANCELLED');
  assert.equal(conflictStore.getState().activeCancelAppointmentId, null);
});

// ── 4. Rescheduling Workflow & Race Protection ───────────────────────────────

test('rescheduling preserves doctor, clears stale slot on date change, ignores out-of-order availability, and keeps original on conflict', async () => {
  let resolveDec01;
  let resolveDec02;
  let dec01DeferredUsed = false;
  let dec02DeferredUsed = false;
  const postPayloads = [];
  let currentAppointments = [sampleAppointment({ status: 'CONFIRMED' })];

  const svc = {
    getMyAppointments: async () => currentAppointments,
    getAppointmentAvailability: (doctorId, dateStr) => {
      assert.equal(doctorId, 7);
      if (dateStr === '2099-12-01' && !dec01DeferredUsed) {
        dec01DeferredUsed = true;
        return new Promise((resolve) => {
          resolveDec01 = () =>
            resolve(
              sampleAvailability({
                date: '2099-12-01',
                available_slots: ['09:00 AM'],
              })
            );
        });
      }
      if (dateStr === '2099-12-02' && !dec02DeferredUsed) {
        dec02DeferredUsed = true;
        return new Promise((resolve) => {
          resolveDec02 = () =>
            resolve(
              sampleAvailability({
                date: '2099-12-02',
                available_slots: ['11:00 AM', '11:30 AM'],
              })
            );
        });
      }
      return Promise.resolve(
        sampleAvailability({
          date: dateStr,
          available_slots: ['11:00 AM', '11:30 AM'],
        })
      );
    },
    reschedulePatientAppointment: async (id, payload) => {
      postPayloads.push({ id, payload });
      if (payload.time_slot === '11:00 AM') {
        throw {
          response: {
            status: 409,
            data: {
              detail: {
                code: 'SLOT_UNAVAILABLE',
                message: 'This appointment slot is no longer available.',
              },
            },
          },
        };
      }
      currentAppointments = [
        sampleAppointment({
          id: 18,
          doctor_id: 7,
          appointment_date: '2099-12-02 11:30',
          time_slot: '11:30 AM',
          status: 'REQUESTED',
        }),
      ];
      return {
        id: 18,
        doctor_id: 7,
        appointment_date: '2099-12-02 11:30',
        time_slot: '11:30 AM',
        status: 'REQUESTED',
      };
    },
  };

  const store = createAppointmentManagementStore({ service: svc });
  store.setAccountScope('22');
  await store.loadAppointments();

  assert.equal(store.openRescheduleDialog(18).opened, true);

  // Trigger Dec 01, then quickly switch to Dec 02 before Dec 01 resolves
  const pDec01 = store.setRescheduleDate('2099-12-01');
  const pDec02 = store.setRescheduleDate('2099-12-02');

  resolveDec02();
  await pDec02;
  assert.equal(store.getState().rescheduleAvailability.date, '2099-12-02');

  store.setRescheduleSlot('11:00 AM');
  assert.equal(store.getState().rescheduleDraft.targetSlot, '11:00 AM');

  // Out-of-order Dec 01 response arrives late — MUST be ignored and MUST NOT clear newer slot or overwrite Dec 02!
  resolveDec01();
  const staleResult = await pDec01;
  assert.equal(staleResult.stale, true);
  assert.equal(store.getState().rescheduleAvailability.date, '2099-12-02');
  assert.equal(store.getState().rescheduleDraft.targetSlot, '11:00 AM');

  // Date change clears stale slot selection immediately
  const pDec03 = store.setRescheduleDate('2099-12-03');
  assert.equal(store.getState().rescheduleDraft.targetSlot, '');
  await pDec03;

  // Return to Dec 02 and hit occupied-slot conflict (409 SLOT_UNAVAILABLE)
  await store.setRescheduleDate('2099-12-02');
  store.setRescheduleSlot('11:00 AM');
  // Override availability to drop 11:00 AM when refreshed after conflict
  svc.getAppointmentAvailability = async (doctorId, dateStr) =>
    sampleAvailability({ date: dateStr, available_slots: ['11:30 AM'] });

  const conflictOutcome = await store.submitReschedule(18);
  assert.equal(conflictOutcome.outcome.code, 'SLOT_UNAVAILABLE');
  // Original appointment MUST remain untouched on failure
  assert.equal(store.getState().appointments[0].appointment_date, '2099-12-01 10:30');
  assert.equal(store.getState().appointments[0].time_slot, '10:30 AM');
  assert.equal(store.getState().appointments[0].status, 'CONFIRMED');
  // Stale slot cleared and availability refreshed
  assert.equal(store.getState().rescheduleDraft.targetSlot, '');
  assert.deepEqual(store.getState().rescheduleAvailability.available_slots, ['11:30 AM']);

  // Select newly available canonical slot 11:30 AM and confirm
  store.setRescheduleSlot('11:30 AM');
  const successOutcome = await store.submitReschedule(18);
  assert.equal(successOutcome.outcome.kind, APPOINTMENT_OUTCOME_KINDS.COMMITTED);
  assert.equal(postPayloads[1].id, 18);
  assert.deepEqual(postPayloads[1].payload, {
    appointment_date: '2099-12-02',
    time_slot: '11:30 AM',
  });
  // Identity preserved and status accurately shows REQUESTED (never CONFIRMED)
  assert.equal(store.getState().appointments[0].id, 18);
  assert.equal(store.getState().appointments[0].doctor_id, 7);
  assert.equal(store.getState().appointments[0].status, 'REQUESTED');
  assert.equal(store.getState().appointments[0].time_slot, '11:30 AM');
});

test('date helpers extract YYYY-MM-DD and format display cleanly without UTC shift', () => {
  assert.equal(extractDateOnly('2099-12-01 10:30'), '2099-12-01');
  assert.equal(extractDateOnly('2099-12-01'), '2099-12-01');
  assert.equal(extractDateOnly('2099-02-30 10:30'), null);
  assert.equal(isValidDateOnly('2099-12-01'), true);
  assert.equal(isValidDateOnly('2099-02-29'), false);
  assert.equal(formatAppointmentDateDisplay('2099-12-01 00:00'), '1 Dec 2099 (2099-12-01)');

  const invalidSelection = validateRescheduleSelection({
    appointment: sampleAppointment(),
    targetDate: '2099-12-02',
    targetSlot: '09:00 AM',
    availability: sampleAvailability({ available_slots: ['11:00 AM'] }),
  });
  assert.equal(invalidSelection.valid, false);
});

// ── 5. Uncertain Mutation Outcomes & Account/Session Isolation ───────────────

test('timeout and ambiguous 500 preserve unresolved state without retry and reconcile accurately against GET /appointments/my', async () => {
  let cancelCalls = 0;
  let getMode = 'fail';
  let serverAppointments = [sampleAppointment()];

  const svc = {
    getMyAppointments: async () => {
      if (getMode === 'fail') {
        throw new Error('Network Error');
      }
      return serverAppointments;
    },
    cancelPatientAppointment: async () => {
      cancelCalls += 1;
      const err = new Error('timeout of 5000ms exceeded');
      err.code = 'ECONNABORTED';
      throw err;
    },
  };

  const store = createAppointmentManagementStore({
    service: svc,
    nowFn: () => 1_700_000_000_000,
  });
  store.setAccountScope('22');
  getMode = 'ok';
  await store.loadAppointments();

  const outcome = await store.submitCancel(18);
  assert.equal(outcome.outcome.kind, APPOINTMENT_OUTCOME_KINDS.UNCERTAIN);
  // Must NEVER auto-retry
  assert.equal(cancelCalls, 1);
  assert.equal(
    store.getState().unresolvedByAppointmentId[18].message,
    UNCERTAIN_APPOINTMENT_MESSAGE
  );
  // Blocks subsequent unsafe mutations immediately
  assert.equal((await store.submitCancel(18)).blocked, true);
  assert.equal(store.openRescheduleDialog(18).blocked, true);

  // Failed status refresh MUST NOT unblock unsafe submission
  getMode = 'fail';
  const failedRefresh = await store.checkAppointmentStatus(18);
  assert.equal(failedRefresh.unresolved.phase, UNRESOLVED_PHASES.REFRESH_FAILED);
  assert.equal((await store.submitCancel(18)).blocked, true);

  // Non-matching server state does NOT assume rollback or auto-resend
  getMode = 'ok';
  const differingRefresh = await store.checkAppointmentStatus(18);
  assert.equal(differingRefresh.unresolved.phase, UNRESOLVED_PHASES.OBSERVED_DIFFERING);
  assert.equal(cancelCalls, 1);
  assert.equal((await store.submitCancel(18)).blocked, true);

  // Matching authoritative state updates UI accurately without claiming causal proof
  serverAppointments = [
    sampleAppointment({
      status: 'CANCELLED',
      can_cancel: false,
      can_reschedule: false,
      eligibility_reason: 'INVALID_STATE',
    }),
  ];
  const matchedRefresh = await store.checkAppointmentStatus(18);
  assert.equal(matchedRefresh.unresolved.phase, UNRESOLVED_PHASES.OBSERVED_MATCHING);
  assert.match(matchedRefresh.unresolved.message, /currently shows this appointment as CANCELLED/i);
  assert.equal(/caused|this request/i.test(matchedRefresh.unresolved.message), false);
});

test('ambiguous 503/500 vs 503 SCHEDULING_NOT_READY classification and reschedule reconciliation comparison', () => {
  const generic503 = classifyAppointmentMutationOutcome({
    action: APPOINTMENT_MUTATION_ACTIONS.RESCHEDULE,
    expectedAppointmentId: 18,
    error: { response: { status: 503, data: { detail: 'Upstream unavailable' } } },
  });
  assert.equal(generic503.kind, APPOINTMENT_OUTCOME_KINDS.UNCERTAIN);

  const config503 = classifyAppointmentMutationOutcome({
    action: APPOINTMENT_MUTATION_ACTIONS.RESCHEDULE,
    expectedAppointmentId: 18,
    error: {
      response: {
        status: 503,
        data: { detail: { code: 'SCHEDULING_NOT_READY', message: 'Not ready' } },
      },
    },
  });
  assert.equal(config503.kind, APPOINTMENT_OUTCOME_KINDS.DEFINITIVE_ERROR);
  assert.equal(config503.code, 'SCHEDULING_NOT_READY');

  const unresolved = {
    appointmentId: 18,
    action: APPOINTMENT_MUTATION_ACTIONS.RESCHEDULE,
    requested: {
      appointmentDate: '2099-12-02',
      timeSlot: '11:00 AM',
      expectedStatus: 'REQUESTED',
    },
  };
  const matched = evaluateRefreshedAppointmentOutcome(unresolved, [
    sampleAppointment({
      id: 18,
      appointment_date: '2099-12-02 11:00',
      time_slot: '11:00 AM',
      status: 'REQUESTED',
    }),
  ]);
  assert.equal(matched.phase, UNRESOLVED_PHASES.OBSERVED_MATCHING);

  const wrongStatus = evaluateRefreshedAppointmentOutcome(unresolved, [
    sampleAppointment({
      id: 18,
      appointment_date: '2099-12-02 11:00',
      time_slot: '11:00 AM',
      status: 'CONFIRMED',
    }),
  ]);
  assert.equal(wrongStatus.phase, UNRESOLVED_PHASES.OBSERVED_DIFFERING);

  const missingRow = evaluateRefreshedAppointmentOutcome(unresolved, []);
  assert.equal(missingRow.phase, UNRESOLVED_PHASES.MISSING);

  // BE-002 structured error & ambiguous 500/malformed payload checks
  assert.equal(
    classifyAppointmentMutationOutcome({
      action: APPOINTMENT_MUTATION_ACTIONS.CANCEL,
      expectedAppointmentId: 18,
      data: {},
    }).kind,
    APPOINTMENT_OUTCOME_KINDS.UNCERTAIN
  );
  assert.equal(
    classifyAppointmentMutationOutcome({
      action: APPOINTMENT_MUTATION_ACTIONS.RESCHEDULE,
      expectedAppointmentId: 18,
      error: { response: { status: 500, data: { detail: 'Internal error' } } },
    }).kind,
    APPOINTMENT_OUTCOME_KINDS.UNCERTAIN
  );
  assert.equal(
    classifyAppointmentMutationOutcome({
      action: APPOINTMENT_MUTATION_ACTIONS.RESCHEDULE,
      expectedAppointmentId: 18,
      error: { response: { status: 401 } },
    }).kind,
    APPOINTMENT_OUTCOME_KINDS.AUTH_ERROR
  );
  for (const [status, code, refreshApps, refreshAvail] of [
    [400, 'PAST_SLOT', false, false],
    [403, 'PATIENT_REQUIRED', true, false],
    [404, 'NOT_FOUND', true, false],
    [409, 'VISIT_WORKFLOW_REQUIRED', true, false],
    [409, 'DOCTOR_UNAVAILABLE', false, true],
    [409, 'UNCHANGED_SLOT', false, false],
    [422, null, false, false],
  ]) {
    const classified = classifyAppointmentMutationOutcome({
      action: APPOINTMENT_MUTATION_ACTIONS.RESCHEDULE,
      expectedAppointmentId: 18,
      error: {
        response: {
          status,
          data: { detail: code ? { code, message: 'Rejected' } : [{ msg: 'Invalid' }] },
        },
      },
    });
    assert.equal(classified.kind, APPOINTMENT_OUTCOME_KINDS.DEFINITIVE_ERROR);
    assert.equal(classified.refreshAppointments, refreshApps);
    assert.equal(classified.refreshAvailability, refreshAvail);
  }
});

test('logout, cross-account change, and late list responses never leak or overwrite newer authoritative state', async () => {
  let resolveSlowList;
  let resolveSlowCancel;
  let listCount = 0;

  const svc = {
    getMyAppointments: () => {
      listCount += 1;
      if (listCount === 1) {
        return Promise.resolve([sampleAppointment({ id: 18, doctor_name: 'Account 22 Doctor' })]);
      }
      if (listCount === 2) {
        // Slow initial/background list fetch that resolves AFTER a mutation
        return new Promise((resolve) => {
          resolveSlowList = () =>
            resolve([
              sampleAppointment({
                id: 18,
                status: 'REQUESTED',
                can_cancel: true,
                can_reschedule: true,
              }),
            ]);
        });
      }
      return Promise.resolve([
        sampleAppointment({
          id: 18,
          status: 'CANCELLED',
          can_cancel: false,
          can_reschedule: false,
        }),
      ]);
    },
    cancelPatientAppointment: () =>
      new Promise((resolve) => {
        resolveSlowCancel = () =>
          resolve({
            id: 18,
            doctor_id: 7,
            appointment_date: '2099-12-01 10:30',
            time_slot: '10:30 AM',
            status: 'CANCELLED',
          });
      }),
  };

  const store = createAppointmentManagementStore({ service: svc });
  store.setAccountScope('22');
  await store.loadAppointments();

  // Start slow list fetch, then start & complete cancel
  const slowListPromise = store.loadAppointments();
  const cancelPromise = store.submitCancel(18);
  resolveSlowCancel();
  await cancelPromise;
  // Stale list fetch resolves late — MUST NOT revert status back to REQUESTED
  resolveSlowList();
  const lateListRes = await slowListPromise;
  assert.equal(lateListRes.stale, true);
  assert.equal(store.getState().appointments[0].status, 'CANCELLED');

  // Now test logout during in-flight mutation
  const svc2 = {
    getMyAppointments: async () => [sampleAppointment({ id: 44, doctor_name: 'Patient 22 Sensitive' })],
    cancelPatientAppointment: () =>
      new Promise((resolve) => {
        resolveSlowCancel = () =>
          resolve({
            id: 44,
            doctor_id: 7,
            appointment_date: '2099-12-01 10:30',
            time_slot: '10:30 AM',
            status: 'CANCELLED',
          });
      }),
  };
  const store2 = createAppointmentManagementStore({ service: svc2 });
  store2.setAccountScope('22');
  await store2.loadAppointments();
  const pendingLogoutCancel = store2.submitCancel(44);

  // Logout clears state immediately
  store2.setAccountScope(null);
  assert.deepEqual(store2.getState().appointments, []);
  assert.deepEqual(store2.getState().inFlightByAppointmentId, {});

  // Another patient signs in before Account 22's request returns
  store2.setAccountScope('99');
  resolveSlowCancel();
  const staleAfterSwitch = await pendingLogoutCancel;
  assert.equal(staleAfterSwitch.stale, true);
  assert.deepEqual(store2.getState().appointments, []);
  assert.equal(store2.getState().noticeBanner, null);
});

test('FE-002 / FE-008 appointment modules enforce strict storage boundaries', () => {
  const zeroStorageFiles = [
    new URL('./appointmentManagementModel.js', import.meta.url),
    new URL('./appointmentManagementStore.js', import.meta.url),
    new URL('./Appointments.jsx', import.meta.url),
    new URL('../../context/AppointmentManagementContext.jsx', import.meta.url),
    new URL('../../context/useAppointmentManagement.js', import.meta.url),
    new URL('../../components/appointments/AppointmentCard.jsx', import.meta.url),
    new URL('../../components/appointments/AppointmentDateSlotFields.jsx', import.meta.url),
    new URL('../../components/appointments/CancelAppointmentModal.jsx', import.meta.url),
    new URL('../../components/appointments/RescheduleAppointmentModal.jsx', import.meta.url),
  ];

  for (const fileUrl of zeroStorageFiles) {
    const content = readFileSync(fileUrl, 'utf8');
    assert.equal(/localStorage|sessionStorage|indexedDB|document\.cookie/i.test(content), false);
  }

  const storageSource = readFileSync(new URL('./appointmentOperationStorage.js', import.meta.url), 'utf8');
  assert.equal(/localStorage|indexedDB|document\.cookie/i.test(storageSource), false);
  assert.match(storageSource, /sessionStorage/);
});

test('FE-002A aligns with BE-002A doctor_id, avoids doctor-name matching, and keeps cancel independent', async () => {
  const availabilityDoctorIds = [];
  const appointments = [
    sampleAppointment({
      id: 21,
      doctor_id: 7,
      doctor_name: 'Jordan Kim',
      can_cancel: true,
      can_reschedule: true,
    }),
    sampleAppointment({
      id: 22,
      doctor_id: 99,
      doctor_name: 'Jordan Kim',
      can_cancel: true,
      can_reschedule: true,
    }),
    sampleAppointment({
      id: 23,
      doctor_id: null,
      doctor_name: 'Jordan Kim',
      can_cancel: true,
      can_reschedule: true,
    }),
    sampleAppointment({
      id: 24,
      doctor_id: 0,
      doctor_name: 'Jordan Kim',
      can_cancel: true,
      can_reschedule: true,
    }),
  ];

  const store = createAppointmentManagementStore({
    service: {
      getMyAppointments: async () => appointments,
      getAppointmentAvailability: async (doctorId, targetDate) => {
        availabilityDoctorIds.push(doctorId);
        return sampleAvailability({
          doctor_id: doctorId,
          date: targetDate,
          available_slots: ['11:00 AM', '11:30 AM'],
        });
      },
    },
  });

  store.setAccountScope('22');
  await store.loadAppointments();

  const openFirst = store.openRescheduleDialog(21);
  assert.equal(openFirst.opened, true);
  await store.setRescheduleDate('2099-12-02');
  store.openRescheduleDialog(22);
  await store.setRescheduleDate('2099-12-02');
  assert.deepEqual(availabilityDoctorIds, [7, 99]);
  store.closeRescheduleDialog();

  for (const invalidDoctorAppId of [23, 24]) {
    const elig = deriveAppointmentEligibility(
      appointments.find((item) => item.id === invalidDoctorAppId)
    );
    assert.equal(elig.canReschedule, false);
    assert.equal(elig.rescheduleDoctorUnavailable, true);
    assert.equal(elig.canCancel, true);
    assert.equal(store.openRescheduleDialog(invalidDoctorAppId).blocked, true);
    assert.equal(store.openCancelDialog(invalidDoctorAppId).opened, true);
    store.closeCancelDialog();
  }
  // Name matching was never invoked; availability calls remained strictly [7, 99]
  assert.deepEqual(availabilityDoctorIds, [7, 99]);
});

test('FE-002A removes acknowledgement unlock and retains unresolved safety restrictions across differing, missing, failed, and mutable matching outcomes', async () => {
  let getMode = 'ok';
  let rescheduleCalls = 0;
  let serverAppointments = [
    sampleAppointment({
      id: 18,
      doctor_id: 7,
      appointment_date: '2099-12-01 10:30',
      time_slot: '10:30 AM',
      status: 'REQUESTED',
      can_cancel: true,
      can_reschedule: true,
    }),
    sampleAppointment({
      id: 19,
      doctor_id: 7,
      appointment_date: '2099-12-04 09:00',
      time_slot: '09:00 AM',
      status: 'CONFIRMED',
      can_cancel: true,
      can_reschedule: false,
    }),
  ];

  const store = createAppointmentManagementStore({
    service: {
      getMyAppointments: async () => {
        if (getMode === 'fail') {
          throw new Error('Gateway error');
        }
        return serverAppointments;
      },
      getAppointmentAvailability: async (doctorId, targetDate) =>
        sampleAvailability({
          doctor_id: doctorId,
          date: targetDate,
          available_slots: ['11:00 AM', '11:30 AM'],
        }),
      reschedulePatientAppointment: async () => {
        rescheduleCalls += 1;
        const err = new Error('Gateway Timeout');
        err.response = { status: 504, data: { detail: 'Upstream timeout' } };
        throw err;
      },
      cancelPatientAppointment: async () => {
        const err = new Error('timeout of 5000ms exceeded');
        err.code = 'ECONNABORTED';
        throw err;
      },
    },
    nowFn: () => 1_700_000_000_000,
  });

  // No acknowledgement-only unlock method on the store
  assert.equal('acknowledgeDifferingOutcome' in store, false);

  store.setAccountScope('22');
  await store.loadAppointments();

  store.openRescheduleDialog(18);
  await store.setRescheduleDate('2099-12-03');
  store.setRescheduleSlot('11:00 AM');
  const resOutcome = await store.submitReschedule(18);
  assert.equal(resOutcome.outcome.kind, APPOINTMENT_OUTCOME_KINDS.UNCERTAIN);
  assert.equal(rescheduleCalls, 1);
  assert.equal(store.getState().unresolvedByAppointmentId[18].phase, UNRESOLVED_PHASES.UNRESOLVED);
  assert.equal(store.dismissUnresolvedOutcome(18).blocked, true);

  // Failed refresh retains unresolved safety state
  getMode = 'fail';
  const refreshErr = await store.checkAppointmentStatus(18);
  assert.equal(refreshErr.unresolved.phase, UNRESOLVED_PHASES.REFRESH_FAILED);
  assert.equal(store.openCancelDialog(18).blocked, true);
  assert.equal(store.openRescheduleDialog(18).blocked, true);
  assert.equal(store.dismissUnresolvedOutcome(18).blocked, true);

  // Missing appointment row retains unresolved safety state and blocks dismissal
  getMode = 'ok';
  serverAppointments = [serverAppointments[1]];
  const missingRes = await store.checkAppointmentStatus(18);
  assert.equal(missingRes.unresolved.phase, UNRESOLVED_PHASES.MISSING);
  assert.equal(store.dismissUnresolvedOutcome(18).blocked, true);
  assert.ok(store.getState().unresolvedByAppointmentId[18]);

  // Differing state retains unresolved safety block with no acknowledgement unlock
  serverAppointments = [
    sampleAppointment({
      id: 18,
      doctor_id: 7,
      appointment_date: '2099-12-01 10:30',
      time_slot: '10:30 AM',
      status: 'REQUESTED',
      can_cancel: true,
      can_reschedule: true,
    }),
    serverAppointments[0],
  ];
  const differingRes = await store.checkAppointmentStatus(18);
  assert.equal(differingRes.unresolved.phase, UNRESOLVED_PHASES.OBSERVED_DIFFERING);
  assert.equal(store.dismissUnresolvedOutcome(18).blocked, true);
  assert.equal(store.openCancelDialog(18).blocked, true);
  assert.equal(store.openRescheduleDialog(18).blocked, true);

  // Matching mutable reschedule target displays observed state without causal proof AND keeps actions paused
  serverAppointments[0] = sampleAppointment({
    id: 18,
    doctor_id: 7,
    appointment_date: '2099-12-03 11:00',
    time_slot: '11:00 AM',
    status: 'REQUESTED',
    can_cancel: true,
    can_reschedule: true,
  });
  const matchingReschedule = await store.checkAppointmentStatus(18);
  assert.equal(matchingReschedule.unresolved.phase, UNRESOLVED_PHASES.OBSERVED_MATCHING);
  assert.equal(/caused|proved/i.test(matchingReschedule.unresolved.message), false);
  const pausedElig = deriveAppointmentEligibility(serverAppointments[0], {
    unresolvedOutcome: matchingReschedule.unresolved,
  });
  assert.equal(pausedElig.blockedByUnresolved, true);
  assert.equal(pausedElig.canCancel, false);
  assert.equal(pausedElig.canReschedule, false);
  assert.equal(store.openCancelDialog(18).blocked, true);
  assert.equal(store.dismissUnresolvedOutcome(18).blocked, true);
  assert.equal(rescheduleCalls, 1);

  // Terminal CANCEL OBSERVED_MATCHING sees backend ineligible flags and allows dismissing the status note safely
  await store.openCancelDialog(19);
  const cancelUncertain = await store.submitCancel(19);
  assert.equal(cancelUncertain.outcome.kind, APPOINTMENT_OUTCOME_KINDS.UNCERTAIN);
  serverAppointments[1] = sampleAppointment({
    id: 19,
    doctor_id: 7,
    appointment_date: '2099-12-04 09:00',
    time_slot: '09:00 AM',
    status: 'CANCELLED',
    can_cancel: false,
    can_reschedule: false,
    eligibility_reason: 'INVALID_STATE',
  });
  const cancelMatched = await store.checkAppointmentStatus(19);
  assert.equal(cancelMatched.unresolved.phase, UNRESOLVED_PHASES.OBSERVED_MATCHING);
  assert.equal(store.dismissUnresolvedOutcome(19).dismissed, true);
  assert.equal(deriveAppointmentEligibility(serverAppointments[1]).canCancel, false);
});

test('FE-002A preserves in-flight and unresolved state across route navigation and clears on logout or account switch', async () => {
  assert.equal(resolvePatientAccountScope({ id: 22, role: 'patient' }), '22');
  assert.equal(resolvePatientAccountScope({ id: 22 }), '22');
  assert.equal(resolvePatientAccountScope({ id: 5, role: 'doctor' }), null);
  assert.equal(resolvePatientAccountScope({ id: 1, role: 'admin' }), null);
  assert.equal(resolvePatientAccountScope(null), null);

  let rejectRescheduleDeferred;
  let resolveCheckDeferred;
  const rowsByAccount = {
    22: [
      sampleAppointment({
        id: 51,
        doctor_id: 7,
        appointment_date: '2099-12-01 10:30',
        time_slot: '10:30 AM',
        status: 'REQUESTED',
        can_cancel: true,
        can_reschedule: true,
      }),
    ],
    99: [
      sampleAppointment({
        id: 88,
        doctor_id: 3,
        doctor_name: 'Patient 99 Doctor',
        status: 'CONFIRMED',
        can_cancel: true,
        can_reschedule: false,
      }),
    ],
  };
  let activeServerAccount = '22';

  const sharedStore = createAppointmentManagementStore({
    service: {
      getMyAppointments: async () => rowsByAccount[activeServerAccount],
      getAppointmentAvailability: async (doctorId, targetDate) =>
        sampleAvailability({
          doctor_id: doctorId,
          date: targetDate,
          available_slots: ['11:00 AM'],
        }),
      reschedulePatientAppointment: () =>
        new Promise((_, reject) => {
          rejectRescheduleDeferred = reject;
        }),
      cancelPatientAppointment: async () => ({
        id: 51,
        doctor_id: 7,
        appointment_date: '2099-12-01 10:30',
        time_slot: '10:30 AM',
        status: 'CANCELLED',
      }),
    },
  });

  // Initial mount of Appointments page for patient 22
  sharedStore.setAccountScope('22');
  await sharedStore.loadAppointments();
  sharedStore.openRescheduleDialog(51);
  await sharedStore.setRescheduleDate('2099-12-02');
  sharedStore.setRescheduleSlot('11:00 AM');
  const pendingReschedule = sharedStore.submitReschedule(51);

  // User navigates to /dashboard (Appointments unmounts, provider store stays mounted) and navigates back
  sharedStore.setAccountScope('22');
  assert.equal(sharedStore.getState().inFlightByAppointmentId[51], 'reschedule');
  await sharedStore.loadAppointments();
  assert.equal(sharedStore.getState().inFlightByAppointmentId[51], 'reschedule');

  // While user is away again on /dashboard, the in-flight request times out -> UNRESOLVED
  const err = new Error('Network Error');
  rejectRescheduleDeferred(err);
  await pendingReschedule;
  assert.equal(sharedStore.getState().inFlightByAppointmentId[51], undefined);
  assert.equal(sharedStore.getState().unresolvedByAppointmentId[51].phase, UNRESOLVED_PHASES.UNRESOLVED);

  // Returning to /appointments triggers loadAppointments(), which MUST preserve unresolved safety state
  await sharedStore.loadAppointments();
  assert.equal(sharedStore.getState().unresolvedByAppointmentId[51].phase, UNRESOLVED_PHASES.UNRESOLVED);
  assert.equal(sharedStore.openCancelDialog(51).blocked, true);

  // Start a status check, then logout before it returns
  sharedStore.setAccountScope('22');
  const svcCheckStore = createAppointmentManagementStore({
    service: {
      getMyAppointments: () =>
        new Promise((resolve) => {
          resolveCheckDeferred = () => resolve(rowsByAccount['22']);
        }),
    },
  });
  svcCheckStore.setAccountScope('22');
  await (() => {
    const p = svcCheckStore.loadAppointments();
    resolveCheckDeferred();
    return p;
  })();
  const pendingCheckAfterLogout = svcCheckStore.loadAppointments();

  // Logout / cross-account switch immediately clears state and suppresses stale response
  svcCheckStore.setAccountScope(null);
  assert.deepEqual(svcCheckStore.getState().appointments, []);
  assert.deepEqual(svcCheckStore.getState().unresolvedByAppointmentId, {});

  activeServerAccount = '99';
  svcCheckStore.setAccountScope('99');
  resolveCheckDeferred();
  const staleRes = await pendingCheckAfterLogout;
  assert.equal(staleRes.stale, true);
  assert.deepEqual(svcCheckStore.getState().appointments, []);
});

test('FE-002A wires AppointmentManagementProvider in App.jsx and removes acknowledgement unlock from UI modules', () => {
  const appSource = readFileSync(new URL('../../App.jsx', import.meta.url), 'utf8');
  const pageSource = readFileSync(new URL('./Appointments.jsx', import.meta.url), 'utf8');
  const cardSource = readFileSync(
    new URL('../../components/appointments/AppointmentCard.jsx', import.meta.url),
    'utf8'
  );

  assert.match(appSource, /<AppointmentManagementProvider>/);
  assert.match(pageSource, /useAppointmentManagement/);
  assert.equal(/createAppointmentManagementStore/.test(pageSource), false);
  assert.equal(/Acknowledge|onAcknowledgeDiffering/i.test(pageSource), false);
  assert.equal(/Acknowledge|onAcknowledgeDiffering/i.test(cardSource), false);
  assert.match(cardSource, /Check appointment status/);
});

test('appointment modal focus trap wraps Tab and Shift+Tab within dialog bounds', () => {
  assert.equal(computeNextFocusWrapIndex({ count: 3, activeIndex: 2, shiftKey: false }), 0);
  assert.equal(computeNextFocusWrapIndex({ count: 3, activeIndex: -1, shiftKey: false }), 0);
  assert.equal(computeNextFocusWrapIndex({ count: 3, activeIndex: 0, shiftKey: false }), -1);
  assert.equal(computeNextFocusWrapIndex({ count: 3, activeIndex: 0, shiftKey: true }), 2);
  assert.equal(computeNextFocusWrapIndex({ count: 3, activeIndex: -1, shiftKey: true }), 2);
  assert.equal(computeNextFocusWrapIndex({ count: 3, activeIndex: 2, shiftKey: true }), -1);

  const cancelModal = readFileSync(
    new URL('../../components/appointments/CancelAppointmentModal.jsx', import.meta.url),
    'utf8'
  );
  const rescheduleModal = readFileSync(
    new URL('../../components/appointments/RescheduleAppointmentModal.jsx', import.meta.url),
    'utf8'
  );
  assert.match(cancelModal, /useDialogAccessibility/);
  assert.match(rescheduleModal, /useDialogAccessibility/);
});

// ── 6. FE-008 Durable Keyed Appointment Recovery ─────────────────────────────

function createMemoryStorage() {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => {
      data.set(k, String(v));
    },
    removeItem: (k) => {
      data.delete(k);
    },
    dump: () => Object.fromEntries(data.entries()),
  };
}

function createSequenceCrypto(keys) {
  let idx = 0;
  return {
    randomUUID: () => {
      const next = keys[idx];
      idx += 1;
      if (!next) throw new Error('Test UUID sequence exhausted');
      return next;
    },
  };
}

const KEY_1 = '9fcb2a8e-6b87-4f54-a76f-c7d1eb5bd141';
const KEY_2 = '03ecfda8-46c5-4891-8d33-75a22309297f';
const KEY_3 = 'a7e3c5f1-2890-4c9d-9a11-112233445566';
const ENABLED_CAPS = Object.freeze({
  keyedMutationsEnabled: true,
  reconciliationEndpointEnabled: true,
});

test('FE-008 UUIDv4 helper generates canonical lowercase UUIDv4 and rejects invalid keys', () => {
  assert.equal(isValidUuidV4(KEY_1), true);
  assert.equal(isValidUuidV4(KEY_1.toUpperCase()), false);
  assert.equal(isValidUuidV4('9fcb2a8e-6b87-1f54-a76f-c7d1eb5bd141'), false); // v1
  assert.equal(isValidUuidV4('not-a-uuid'), false);

  const generated = generateIdempotencyKey({
    getRandomValues: (buf) => {
      for (let i = 0; i < buf.length; i += 1) buf[i] = i + 1;
      return buf;
    },
  });
  assert.equal(isValidUuidV4(generated), true);
  assert.throws(() => generateIdempotencyKey({}), /unavailable/i);
});

test('FE-008 keeps keyed workflow disabled by default and blocks unsupported endpoint calls', async () => {
  let networkCalled = false;
  const mockHttp = {
    get: async () => {
      networkCalled = true;
      return { data: [] };
    },
    post: async () => {
      networkCalled = true;
      return { data: {} };
    },
  };

  const defaultCaps = resolveAppointmentRecoveryCapabilities();
  assert.equal(defaultCaps.keyedMutationsEnabled, false);
  assert.equal(defaultCaps.reconciliationEndpointEnabled, false);

  const svc = createHospitalService(mockHttp);
  assert.deepEqual(svc.getCapabilities(), {
    keyedMutationsEnabled: false,
    reconciliationEndpointEnabled: false,
  });

  await assert.rejects(
    () =>
      svc.cancelPatientAppointment(18, {
        idempotencyKey: KEY_1,
        requireIdempotencyKey: true,
      }),
    (err) => err.code === 'KEYED_APPOINTMENT_WORKFLOW_DISABLED' && err.status === 503
  );
  await assert.rejects(
    () => svc.reconcileAppointmentOperation(APPOINTMENT_OPERATION_TYPES.CANCEL, KEY_1),
    (err) => err.code === 'RECONCILIATION_ENDPOINT_DISABLED' && err.status === 503
  );
  assert.equal(networkCalled, false);

  const defaultStore = createAppointmentManagementStore({ service: svc });
  assert.equal(defaultStore.getState().keyedRecoveryEnabled, false);
});

test('FE-008 service sends Idempotency-Key, 15000 ms timeout, and reconciles when explicitly enabled', async () => {
  const calls = [];
  const svc = createHospitalService(
    {
      post: async (url, body, config) => {
        calls.push({ method: 'POST', url, body, config });
        return {
          status: 200,
          headers: { 'idempotency-replayed': 'false', 'cache-control': 'no-store' },
          data: {
            id: 18,
            doctor_id: 7,
            appointment_date: '2099-12-02 11:00',
            time_slot: '11:00 AM',
            status: 'REQUESTED',
          },
        };
      },
      get: async (url, config) => {
        calls.push({ method: 'GET', url, config });
        return {
          status: 202,
          headers: { 'retry-after': '4', 'cache-control': 'no-store' },
          data: null,
        };
      },
    },
    ENABLED_CAPS
  );

  const res = await svc.reschedulePatientAppointment(
    18,
    { appointment_date: '2099-12-02', time_slot: '11:00 AM' },
    { idempotencyKey: KEY_1, requireIdempotencyKey: true, includeMeta: true }
  );
  assert.equal(res.replayed, false);
  assert.equal(calls[0].config.headers['Idempotency-Key'], KEY_1);
  assert.equal(calls[0].config.timeout, KEYED_APPOINTMENT_MUTATION_TIMEOUT_MS);
  assert.equal(KEYED_APPOINTMENT_MUTATION_TIMEOUT_MS, 15_000);

  const rec = await svc.reconcileAppointmentOperation(
    APPOINTMENT_OPERATION_TYPES.RESCHEDULE,
    KEY_1
  );
  assert.equal(calls[1].url, `/appointments/operations/appointment_reschedule/${KEY_1}`);
  assert.equal(rec.status, 202);
  assert.equal(rec.retryAfterSeconds, 4);

  await assert.rejects(
    () => svc.reconcileAppointmentOperation('invalid_type', KEY_1),
    (err) => err.code === 'INVALID_OPERATION_TYPE'
  );
  await assert.rejects(
    () => svc.reconcileAppointmentOperation(APPOINTMENT_OPERATION_TYPES.CANCEL, 'bad-key'),
    (err) => err.code === 'INVALID_IDEMPOTENCY_KEY'
  );
});

test('FE-008 storage enforces 6-field nonclinical allowlist, 20-entry cap, >24h retention, and failure handling', () => {
  const storage = createMemoryStorage();
  const baseEntry = {
    key: KEY_1,
    operationType: APPOINTMENT_OPERATION_TYPES.RESCHEDULE,
    appointmentId: 18,
    accountScopeId: '22',
    status: 'unknown_outcome',
    createdAt: 1_700_000_000_000,
    appointment_date: '2099-12-02',
    time_slot: '11:00 AM',
    doctor_name: 'Secret Doctor',
    notes: 'Private clinical note',
    token: 'secret-jwt',
    originalPayload: { appointment_date: '2099-12-02', time_slot: '11:00 AM' },
  };

  const sanitized = pickPermittedAppointmentOperationMetadata(baseEntry);
  assert.deepEqual(Object.keys(sanitized).sort(), [...PERMITTED_APPOINTMENT_STORAGE_FIELDS].sort());
  assert.equal(sanitized.appointment_date, undefined);
  assert.equal(sanitized.time_slot, undefined);
  assert.equal(sanitized.token, undefined);

  // Aged >24h entry is retained on load and flagged as aged
  const map20 = {};
  for (let i = 1; i <= MAX_PENDING_APPOINTMENT_OPERATIONS; i += 1) {
    map20[i] = {
      key: `9fcb2a8e-6b87-4f54-a76f-${String(i).padStart(12, '0')}`,
      operationType: APPOINTMENT_OPERATION_TYPES.CANCEL,
      appointmentId: i,
      accountScopeId: '22',
      status: 'unknown_outcome',
      createdAt: 1_700_000_000_000,
    };
  }
  assert.equal(savePendingAppointmentOperations(map20, '22', storage).ok, true);

  // 21st entry fails with CAPACITY_EXCEEDED without evicting any existing entry
  const map21 = {
    ...map20,
    21: {
      key: KEY_2,
      operationType: APPOINTMENT_OPERATION_TYPES.CANCEL,
      appointmentId: 21,
      accountScopeId: '22',
      status: 'unknown_outcome',
      createdAt: 1_700_000_000_000,
    },
  };
  assert.deepEqual(savePendingAppointmentOperations(map21, '22', storage), {
    ok: false,
    reason: 'CAPACITY_EXCEEDED',
    count: 21,
  });

  const loadedSameAccount = loadPendingAppointmentOperations('22', storage);
  assert.equal(Object.keys(loadedSameAccount.operationsByAppointmentId).length, 20);
  assert.equal(
    isAppointmentOperationMetadataAged(
      loadedSameAccount.operationsByAppointmentId[1],
      1_700_000_000_000 + UNRESOLVED_APPOINTMENT_AGE_WARNING_MS + 1000
    ),
    true
  );

  // Cross-account isolation purges immediately
  const loadedOtherAccount = loadPendingAppointmentOperations('99', storage);
  assert.deepEqual(loadedOtherAccount.operationsByAppointmentId, {});
  assert.equal(storage.getItem(APPOINTMENT_OPERATION_STORAGE_KEY), null);

  // Storage unavailability reports explicit error
  const brokenStorage = {
    getItem: () => {
      throw new Error('Quota/Security error');
    },
    setItem: () => {
      throw new Error('QuotaExceededError');
    },
    removeItem: () => {},
  };
  assert.equal(loadPendingAppointmentOperations('22', brokenStorage).storageAvailable, false);
  assert.equal(
    savePendingAppointmentOperations({ 1: map20[1] }, '22', brokenStorage).reason,
    'STORAGE_UNAVAILABLE'
  );
  clearPendingAppointmentOperations(storage);
});

test('FE-008 frozen same-key retry, replay refresh ordering, and lost response reconciliation', async () => {
  const storage = createMemoryStorage();
  const postCalls = [];
  let postMode = 'timeout';
  let reconcileMode = '200';
  let listMode = 'ok';
  let serverAppointments = [
    sampleAppointment({
      id: 18,
      doctor_id: 7,
      appointment_date: '2099-12-01 10:30',
      time_slot: '10:30 AM',
      status: 'REQUESTED',
      can_cancel: true,
      can_reschedule: true,
    }),
  ];

  const svc = createHospitalService(
    {
      get: async (url) => {
        if (url === '/appointments/my') {
          if (listMode === 'fail') throw new Error('List refresh failed');
          return { data: serverAppointments };
        }
        if (url.startsWith('/appointments/doctor/7/availability')) {
          return {
            data: sampleAvailability({
              date: '2099-12-02',
              available_slots: ['11:00 AM', '11:30 AM'],
            }),
          };
        }
        if (url.startsWith('/appointments/operations/')) {
          if (reconcileMode === '200') {
            return {
              status: 200,
              headers: { 'cache-control': 'no-store' },
              data: {
                operation_type: APPOINTMENT_OPERATION_TYPES.RESCHEDULE,
                appointment_id: 18,
                response_status: 200,
                response: {
                  id: 18,
                  doctor_id: 7,
                  appointment_date: '2099-12-02 11:00',
                  time_slot: '11:00 AM',
                  status: 'REQUESTED',
                },
              },
            };
          }
          throw new Error('Reconcile network error');
        }
        throw new Error(`Unexpected GET ${url}`);
      },
      post: async (url, body, config) => {
        postCalls.push({ url, body, headers: config?.headers });
        if (postMode === 'timeout') {
          const err = new Error('timeout of 15000ms exceeded');
          err.code = 'ECONNABORTED';
          throw err;
        }
        if (postMode === 'replay') {
          return {
            status: 200,
            headers: { 'idempotency-replayed': 'true', 'cache-control': 'no-store' },
            data: {
              id: 18,
              doctor_id: 7,
              appointment_date: '2099-12-02 11:00',
              time_slot: '11:00 AM',
              status: 'REQUESTED',
            },
          };
        }
        throw new Error('Unexpected mode');
      },
    },
    ENABLED_CAPS
  );

  const store = createAppointmentManagementStore({
    service: svc,
    capabilities: ENABLED_CAPS,
    storage,
    cryptoProvider: createSequenceCrypto([KEY_1, KEY_2]),
    nowFn: () => 1_700_000_000_000,
  });

  store.setAccountScope('22');
  await store.loadAppointments();
  store.openRescheduleDialog(18);
  await store.setRescheduleDate('2099-12-02');
  store.setRescheduleSlot('11:00 AM');

  // Initial keyed reschedule times out -> UNKNOWN_OUTCOME, persisted in sessionStorage
  const firstAttempt = await store.submitReschedule(18);
  assert.equal(firstAttempt.operation.state, APPOINTMENT_RECOVERY_STATES.UNKNOWN_OUTCOME);
  assert.equal(postCalls.length, 1);
  assert.equal(postCalls[0].headers['Idempotency-Key'], KEY_1);
  assert.deepEqual(postCalls[0].body, { appointment_date: '2099-12-02', time_slot: '11:00 AM' });
  assert.equal(store.openCancelDialog(18).blocked, true);

  // Storage must not contain date/slot/payload
  const rawStored = storage.getItem(APPOINTMENT_OPERATION_STORAGE_KEY);
  assert.equal(rawStored.includes('2099-12-02'), false);
  assert.equal(rawStored.includes('11:00 AM'), false);
  assert.equal(rawStored.includes(KEY_1), true);

  // Manual same-key retry uses exact frozen original payload and same KEY_1;
  // Server replays historical 200 (11:00 AM REQUESTED), while clinic has ALREADY confirmed/changed it!
  postMode = 'replay';
  serverAppointments = [
    sampleAppointment({
      id: 18,
      doctor_id: 7,
      appointment_date: '2099-12-05 09:30',
      time_slot: '09:30 AM',
      status: 'CONFIRMED',
      can_cancel: true,
      can_reschedule: false,
      eligibility_reason: 'INVALID_STATE',
    }),
  ];

  // First simulate refresh failure during replay -> mutations MUST stay blocked!
  listMode = 'fail';
  const replayRefreshFail = await store.retryAppointmentOperation(18);
  assert.equal(postCalls.length, 2);
  assert.equal(postCalls[1].headers['Idempotency-Key'], KEY_1);
  assert.deepEqual(postCalls[1].body, { appointment_date: '2099-12-02', time_slot: '11:00 AM' });
  assert.equal(replayRefreshFail.refreshFailed, true);
  assert.equal(
    store.getState().operationsByAppointmentId[18].needsAuthoritativeRefresh,
    true
  );
  // Historical snapshot MUST NOT overwrite current appointment row!
  assert.equal(store.getState().appointments[0].appointment_date, '2099-12-01 10:30');
  assert.equal(store.openCancelDialog(18).blocked, true);

  // Now authoritative refresh succeeds -> newer CONFIRMED 09:30 AM row wins, actions follow backend flags
  listMode = 'ok';
  await store.checkAppointmentOperationStatus(18);
  assert.equal(store.getState().appointments[0].status, 'CONFIRMED');
  assert.equal(store.getState().appointments[0].time_slot, '09:30 AM');
  assert.equal(store.getState().operationsByAppointmentId[18], undefined);
  assert.equal(storage.getItem(APPOINTMENT_OPERATION_STORAGE_KEY), null);
});

test('FE-008 browser refresh recovery, session expiry 401 persistence, and cross-account purge', async () => {
  const storage = createMemoryStorage();
  let listCount = 0;
  let serverStatus = 'REQUESTED';
  let serverEligible = true;

  const makeSvc = () =>
    createHospitalService(
      {
        post: async () => {
          const err = new Error('Network lost');
          throw err;
        },
        get: async (url) => {
          if (url === '/appointments/my') {
            listCount += 1;
            return {
              data: [
                sampleAppointment({
                  id: 18,
                  status: serverStatus,
                  can_cancel: serverEligible,
                  can_reschedule: serverEligible,
                  eligibility_reason: serverEligible ? null : 'INVALID_STATE',
                }),
              ],
            };
          }
          if (url === `/appointments/operations/appointment_cancel/${KEY_1}`) {
            if (listCount === 0) {
              const err = new Error('Unauthorized');
              err.response = { status: 401, data: { detail: 'Expired' } };
              throw err;
            }
            return {
              status: 200,
              headers: { 'cache-control': 'no-store' },
              data: {
                operation_type: APPOINTMENT_OPERATION_TYPES.CANCEL,
                appointment_id: 18,
                response_status: 200,
                response: {
                  id: 18,
                  doctor_id: 7,
                  appointment_date: '2099-12-01 10:30',
                  time_slot: '10:30 AM',
                  status: 'CANCELLED',
                },
              },
            };
          }
          throw new Error(`Unexpected GET ${url}`);
        },
      },
      ENABLED_CAPS
    );

  // Tab 1 before refresh: cancel fails with network error
  const store1 = createAppointmentManagementStore({
    service: makeSvc(),
    capabilities: ENABLED_CAPS,
    storage,
    cryptoProvider: createSequenceCrypto([KEY_1, KEY_2]),
    nowFn: () => 1_700_000_000_000,
  });
  store1.setAccountScope('22');
  await store1.loadAppointments();
  await store1.submitCancel(18);
  assert.ok(storage.getItem(APPOINTMENT_OPERATION_STORAGE_KEY));

  // Simulated browser refresh (brand new store instance, same sessionStorage)
  serverStatus = 'CANCELLED';
  serverEligible = false;
  const store2 = createAppointmentManagementStore({
    service: makeSvc(),
    capabilities: ENABLED_CAPS,
    storage,
    nowFn: () => 1_700_000_005_000,
  });
  store2.setAccountScope('22');
  const restoredOp = store2.getState().operationsByAppointmentId[18];
  assert.equal(restoredOp.state, APPOINTMENT_RECOVERY_STATES.UNKNOWN_OUTCOME);
  assert.equal(restoredOp.restoredFromStorage, true);
  assert.equal(restoredOp.originalPayload, null);
  // Manual retry MUST be disabled post-refresh
  assert.equal(canRetryAppointmentOperation(restoredOp, { accountScopeId: '22' }), false);

  // Simulate 401 during check -> logout (setAccountScope(null)) retains 6-field metadata
  listCount = 0;
  const authCheck = await store2.checkAppointmentOperationStatus(18);
  assert.equal(authCheck.operation.substate, APPOINTMENT_UNKNOWN_SUBSTATES.AUTH_ERROR);
  store2.setAccountScope(null);
  assert.deepEqual(store2.getState().operationsByAppointmentId, {});
  assert.ok(storage.getItem(APPOINTMENT_OPERATION_STORAGE_KEY));

  // Same patient re-authenticates -> restores and reconciles successfully
  store2.setAccountScope('22');
  await store2.loadAppointments();
  const reconciled = await store2.checkAppointmentOperationStatus(18);
  assert.equal(reconciled.operation.state, APPOINTMENT_RECOVERY_STATES.RECONCILED_SUCCESS);
  assert.equal(reconciled.operation.needsAuthoritativeRefresh, false);
  assert.equal(storage.getItem(APPOINTMENT_OPERATION_STORAGE_KEY), null);

  // Account switching purges previous account metadata immediately
  serverStatus = 'REQUESTED';
  serverEligible = true;
  store1.setAccountScope('99');
  store1.setAccountScope('22');
  await store1.loadAppointments();
  await store1.submitCancel(18);
  assert.ok(storage.getItem(APPOINTMENT_OPERATION_STORAGE_KEY));
  store1.setAccountScope('99');
  assert.deepEqual(store1.getState().operationsByAppointmentId, {});
  assert.equal(storage.getItem(APPOINTMENT_OPERATION_STORAGE_KEY), null);
});

test('FE-008 missing committed result (404 NO_COMMITTED_RESULT) stays UNKNOWN_OUTCOME and preserves metadata', async () => {
  const storage = createMemoryStorage();
  let currentServerApp = sampleAppointment({
    id: 18,
    status: 'REQUESTED',
    can_cancel: true,
    can_reschedule: true,
  });

  const svc = createHospitalService(
    {
      post: async () => {
        throw new Error('Connection dropped');
      },
      get: async (url) => {
        if (url === '/appointments/my') {
          return { data: [currentServerApp] };
        }
        if (url === `/appointments/operations/appointment_cancel/${KEY_1}`) {
          const err = new Error('Not found');
          err.response = {
            status: 404,
            headers: { 'cache-control': 'no-store' },
            data: {
              detail: {
                code: 'NO_COMMITTED_RESULT',
                message: 'No committed result was observed for this key.',
              },
            },
          };
          throw err;
        }
        throw new Error(`Unexpected GET ${url}`);
      },
    },
    ENABLED_CAPS
  );

  const store = createAppointmentManagementStore({
    service: svc,
    capabilities: ENABLED_CAPS,
    storage,
    cryptoProvider: createSequenceCrypto([KEY_1, KEY_2]),
    nowFn: () => 1_700_000_000_000,
  });
  store.setAccountScope('22');
  await store.loadAppointments();
  await store.submitCancel(18);

  // Clinic completed the appointment concurrently, while GET /operations returns 404 NO_COMMITTED_RESULT
  currentServerApp = sampleAppointment({
    id: 18,
    status: 'COMPLETED',
    can_cancel: false,
    can_reschedule: false,
    eligibility_reason: 'VISIT_WORKFLOW_REQUIRED',
  });
  const res = await store.checkAppointmentOperationStatus(18);
  assert.equal(res.operation.state, APPOINTMENT_RECOVERY_STATES.UNKNOWN_OUTCOME);
  assert.notEqual(res.operation.state, APPOINTMENT_RECOVERY_STATES.RECONCILED_REJECTION);
  assert.equal(res.operation.substate, APPOINTMENT_UNKNOWN_SUBSTATES.NO_COMMITTED_RESULT);
  assert.equal(res.operation.noCommittedResultObserved, true);
  assert.equal(res.operation.key, KEY_1);
  // Metadata is NOT automatically cleared; current state is reflected accurately without claiming failure
  assert.ok(storage.getItem(APPOINTMENT_OPERATION_STORAGE_KEY));
  assert.match(res.operation.message, /COMPLETED/i);
  assert.match(res.operation.message, /does not prove whether your original request failed/i);
  // No new key generated automatically
  assert.equal(store.getState().appointments[0].status, 'COMPLETED');
});

test('FE-008 handles delayed 202 / Retry-After, bounded polling (5 max), 503 unavailability, malformed 200, and capacity block', async () => {
  const storage = createMemoryStorage();
  let nowMs = 1_700_000_000_000;
  let postResponseMode = '409_in_progress';
  let getReconcileMode = '202';
  let reconcileCount = 0;

  const svc = createHospitalService(
    {
      get: async (url) => {
        if (url === '/appointments/my') {
          return { data: [sampleAppointment({ id: 18 })] };
        }
        if (url.startsWith('/appointments/operations/')) {
          reconcileCount += 1;
          if (getReconcileMode === '202') {
            return {
              status: 202,
              headers: { 'retry-after': '3', 'cache-control': 'no-store' },
              data: null,
            };
          }
          if (getReconcileMode === '200_bad') {
            return {
              status: 200,
              headers: { 'cache-control': 'no-store' },
              data: { operation_type: 'appointment_cancel', response_status: 200, response: {} },
            };
          }
        }
        throw new Error(`Unexpected GET ${url}`);
      },
      post: async () => {
        if (postResponseMode === '409_in_progress') {
          const err = new Error('In progress');
          err.response = {
            status: 409,
            headers: { 'retry-after': '5', 'cache-control': 'no-store' },
            data: { detail: { code: 'OPERATION_IN_PROGRESS', message: 'Still resolving' } },
          };
          throw err;
        }
        if (postResponseMode === 'malformed_200') {
          return {
            status: 200,
            headers: { 'idempotency-replayed': 'false', 'cache-control': 'no-store' },
            data: { status: 'CANCELLED' },
          };
        }
        throw new Error('Unexpected mode');
      },
    },
    ENABLED_CAPS
  );

  const store = createAppointmentManagementStore({
    service: svc,
    capabilities: ENABLED_CAPS,
    storage,
    cryptoProvider: createSequenceCrypto([KEY_1, KEY_2, KEY_3]),
    nowFn: () => nowMs,
  });
  store.setAccountScope('22');
  await store.loadAppointments();

  const waitRes = await store.submitCancel(18);
  assert.equal(waitRes.operation.substate, APPOINTMENT_UNKNOWN_SUBSTATES.WAITING_COMPLETION);
  assert.equal(waitRes.operation.retryAfterSeconds, 5);
  // Blocked before Retry-After elapses
  assert.equal(
    (await store.checkAppointmentOperationStatus(18, { automatic: true })).blocked,
    true
  );

  // Advance past Retry-After and run 5 automatic checks -> 6th automatic check blocked, manual still allowed
  for (let i = 0; i < MAX_AUTO_RECONCILIATION_ATTEMPTS; i += 1) {
    nowMs += 6000;
    const autoCheck = await store.checkAppointmentOperationStatus(18, { automatic: true });
    assert.equal(autoCheck.operation.substate, APPOINTMENT_UNKNOWN_SUBSTATES.WAITING_COMPLETION);
  }
  nowMs += 6000;
  assert.equal(
    canCheckAppointmentOperationStatus(store.getState().operationsByAppointmentId[18], {
      accountScopeId: '22',
      now: nowMs,
      automatic: true,
    }),
    false
  );
  assert.equal(
    canCheckAppointmentOperationStatus(store.getState().operationsByAppointmentId[18], {
      accountScopeId: '22',
      now: nowMs,
      automatic: false,
    }),
    true
  );
  assert.equal(
    (await store.checkAppointmentOperationStatus(18, { automatic: true })).blocked,
    true
  );
  assert.equal(reconcileCount, 5);
  // Manual check remains permitted!
  getReconcileMode = '200_bad';
  const badReconcile = await store.checkAppointmentOperationStatus(18, { automatic: false });
  assert.equal(badReconcile.operation.state, APPOINTMENT_RECOVERY_STATES.UNKNOWN_OUTCOME);
  assert.equal(badReconcile.operation.errorCode, 'RESPONSE_UNAVAILABLE');

  // Pre-write 503 IDEMPOTENCY_CONFIG_UNAVAILABLE vs retry-attempt 503 IDEMPOTENCY_CONFIG_UNAVAILABLE
  const firstPreWrite503 = classifyKeyedAppointmentWriteOutcome({
    action: APPOINTMENT_MUTATION_ACTIONS.CANCEL,
    expectedAppointmentId: 18,
    isRetryAttempt: false,
    error: {
      response: {
        status: 503,
        data: { detail: { code: 'IDEMPOTENCY_CONFIG_UNAVAILABLE', message: 'Config missing' } },
      },
    },
  });
  assert.equal(firstPreWrite503.state, APPOINTMENT_RECOVERY_STATES.CONFIRMED_REJECTION);
  assert.equal(firstPreWrite503.isPreWriteRejection, true);

  const retry503 = classifyKeyedAppointmentWriteOutcome({
    action: APPOINTMENT_MUTATION_ACTIONS.CANCEL,
    expectedAppointmentId: 18,
    isRetryAttempt: true,
    error: {
      response: {
        status: 503,
        data: { detail: { code: 'IDEMPOTENCY_CONFIG_UNAVAILABLE', message: 'Config missing' } },
      },
    },
  });
  assert.equal(retry503.state, APPOINTMENT_RECOVERY_STATES.UNKNOWN_OUTCOME);
  assert.equal(retry503.substate, APPOINTMENT_UNKNOWN_SUBSTATES.RECOVERY_UNAVAILABLE);
  assert.equal(retry503.canCheckViaGet, true);

  // Malformed 200 response classifies conservatively as UNKNOWN_OUTCOME
  const malformedWrite = classifyKeyedAppointmentWriteOutcome({
    action: APPOINTMENT_MUTATION_ACTIONS.CANCEL,
    expectedAppointmentId: 18,
    data: { id: 999 },
    headers: {},
  });
  assert.equal(malformedWrite.state, APPOINTMENT_RECOVERY_STATES.UNKNOWN_OUTCOME);
  assert.equal(malformedWrite.code, 'MALFORMED_RESPONSE');

  // 409 IDEMPOTENCY_KEY_REUSED blocks submission
  const keyReused = classifyKeyedAppointmentWriteOutcome({
    action: APPOINTMENT_MUTATION_ACTIONS.RESCHEDULE,
    expectedAppointmentId: 18,
    error: {
      response: {
        status: 409,
        data: { detail: { code: 'IDEMPOTENCY_KEY_REUSED', message: 'Mismatch' } },
      },
    },
  });
  assert.equal(keyReused.state, APPOINTMENT_RECOVERY_STATES.UNKNOWN_OUTCOME);
  assert.equal(keyReused.substate, APPOINTMENT_UNKNOWN_SUBSTATES.CONTRACT_BLOCKED);

  // 503 IDEMPOTENCY_HISTORICAL_KEY_UNAVAILABLE on GET allows retry check
  const histUnavailable = classifyKeyedAppointmentReconcileOutcome({
    expectedAppointmentId: 18,
    expectedOperationType: APPOINTMENT_OPERATION_TYPES.CANCEL,
    error: {
      response: {
        status: 503,
        data: { detail: { code: 'IDEMPOTENCY_HISTORICAL_KEY_UNAVAILABLE', message: 'Key gone' } },
      },
    },
  });
  assert.equal(histUnavailable.substate, APPOINTMENT_UNKNOWN_SUBSTATES.RECOVERY_UNAVAILABLE);
  assert.equal(histUnavailable.canCheckViaGet, true);

  // Storage write failure blocks supposedly durable keyed mutation BEFORE sending POST
  let blockedStoragePostCalls = 0;
  const failStorage = {
    getItem: () => null,
    setItem: () => {
      throw new Error('Storage disabled');
    },
    removeItem: () => {},
  };
  const noStorageStore = createAppointmentManagementStore({
    service: createHospitalService(
      {
        get: async () => ({ data: [sampleAppointment({ id: 18 })] }),
        post: async () => {
          blockedStoragePostCalls += 1;
          return { data: {} };
        },
      },
      ENABLED_CAPS
    ),
    capabilities: ENABLED_CAPS,
    storage: failStorage,
    cryptoProvider: createSequenceCrypto([KEY_1]),
  });
  noStorageStore.setAccountScope('22');
  await noStorageStore.loadAppointments();
  const storageBlocked = await noStorageStore.submitCancel(18);
  assert.equal(storageBlocked.blocked, true);
  assert.equal(storageBlocked.reason, 'STORAGE_UNAVAILABLE');
  assert.equal(blockedStoragePostCalls, 0);
  assert.equal(noStorageStore.getState().storageAvailable, false);
  assert.match(noStorageStore.getState().storageWarning, /not submitted|cannot be saved/i);

  // 20-entry capacity blocks 21st keyed mutation without silent eviction
  const fullStorage = createMemoryStorage();
  const seeded20 = {};
  const list21 = [];
  for (let i = 1; i <= 21; i += 1) {
    list21.push(sampleAppointment({ id: i }));
    if (i <= 20) {
      seeded20[i] = {
        key: `9fcb2a8e-6b87-4f54-a76f-${String(i).padStart(12, '0')}`,
        operationType: APPOINTMENT_OPERATION_TYPES.CANCEL,
        appointmentId: i,
        accountScopeId: '22',
        status: 'unknown_outcome',
        createdAt: 1_700_000_000_000,
      };
    }
  }
  savePendingAppointmentOperations(seeded20, '22', fullStorage);
  const fullStore = createAppointmentManagementStore({
    service: createHospitalService(
      {
        get: async () => ({ data: list21 }),
        post: async () => {
          throw new Error('Should not send POST when capacity reached');
        },
      },
      ENABLED_CAPS
    ),
    capabilities: ENABLED_CAPS,
    storage: fullStorage,
    cryptoProvider: createSequenceCrypto([KEY_1]),
  });
  fullStore.setAccountScope('22');
  await fullStore.loadAppointments();
  const blocked21 = await fullStore.submitCancel(21);
  assert.equal(blocked21.blocked, true);
  assert.equal(blocked21.reason, 'PENDING_CAPACITY_REACHED');
  assert.equal(Object.keys(fullStore.getState().operationsByAppointmentId).length, 20);
  assert.equal(parseRetryAfterSeconds({ 'retry-after': '120' }), 60);
});

test('FE-008 GET 400/403 lookup failures stay UNKNOWN_OUTCOME, preserve metadata, keep locked, and distinguish lookup vs mutation failure', async () => {
  for (const [status, code, expectedSubstate] of [
    [400, 'INVALID_IDEMPOTENCY_KEY', APPOINTMENT_UNKNOWN_SUBSTATES.CONTRACT_BLOCKED],
    [403, 'PATIENT_REQUIRED', APPOINTMENT_UNKNOWN_SUBSTATES.LOOKUP_DENIED],
  ]) {
    const storage = createMemoryStorage();
    const store = createAppointmentManagementStore({
      service: createHospitalService(
        {
          get: async (url) => {
            if (url === '/appointments/my') {
              return { data: [sampleAppointment({ id: 18 })] };
            }
            if (url.startsWith('/appointments/operations/')) {
              const err = new Error('Lookup error');
              err.response = {
                status,
                headers: { 'cache-control': 'no-store' },
                data: { detail: { code, message: 'Lookup rejected' } },
              };
              throw err;
            }
            throw new Error(`Unexpected GET ${url}`);
          },
          post: async () => {
            throw new Error('Network interrupted');
          },
        },
        ENABLED_CAPS
      ),
      capabilities: ENABLED_CAPS,
      storage,
      cryptoProvider: createSequenceCrypto([KEY_1]),
      nowFn: () => 1_700_000_000_000,
    });

    store.setAccountScope('22');
    await store.loadAppointments();
    await store.submitCancel(18);

    const checkRes = await store.checkAppointmentOperationStatus(18);
    assert.equal(checkRes.operation.state, APPOINTMENT_RECOVERY_STATES.UNKNOWN_OUTCOME);
    assert.notEqual(checkRes.operation.state, APPOINTMENT_RECOVERY_STATES.RECONCILED_REJECTION);
    assert.equal(checkRes.operation.substate, expectedSubstate);
    assert.match(checkRes.operation.message, /lookup/i);
    assert.match(checkRes.operation.message, /does not prove whether your original appointment update succeeded or failed/i);

    // Metadata preserved and mutations remain blocked; cannot dismiss automatically or manually
    assert.ok(storage.getItem(APPOINTMENT_OPERATION_STORAGE_KEY));
    assert.equal(store.openCancelDialog(18).blocked, true);
    assert.equal(store.openRescheduleDialog(18).blocked, true);
    assert.equal(store.dismissAppointmentOperation(18).blocked, true);
  }
});

test('FE-008 confirmed successful operation remains recoverable across refresh when authoritative list refresh fails', async () => {
  const storage = createMemoryStorage();
  let listFail = false;
  let committed = false;

  const makeSvc = () =>
    createHospitalService(
      {
        get: async (url) => {
          if (url === '/appointments/my') {
            if (listFail) throw new Error('503 List refresh failed');
            return {
              data: [
                sampleAppointment({
                  id: 18,
                  status: committed ? 'CANCELLED' : 'REQUESTED',
                  can_cancel: !committed,
                  can_reschedule: !committed,
                  eligibility_reason: committed ? 'INVALID_STATE' : null,
                }),
              ],
            };
          }
          throw new Error(`Unexpected GET ${url}`);
        },
        post: async () => {
          committed = true;
          return {
            status: 200,
            headers: { 'idempotency-replayed': 'false', 'cache-control': 'no-store' },
            data: {
              id: 18,
              doctor_id: 7,
              appointment_date: '2099-12-01 10:30',
              time_slot: '10:30 AM',
              status: 'CANCELLED',
            },
          };
        },
      },
      ENABLED_CAPS
    );

  // Initial load succeeds, then list refresh fails right after fresh 200 POST commit
  const store1 = createAppointmentManagementStore({
    service: makeSvc(),
    capabilities: ENABLED_CAPS,
    storage,
    cryptoProvider: createSequenceCrypto([KEY_1]),
    nowFn: () => 1_700_000_000_000,
  });
  store1.setAccountScope('22');
  await store1.loadAppointments();

  listFail = true;
  const commitWithRefreshFail = await store1.submitCancel(18);
  assert.equal(commitWithRefreshFail.refreshFailed, true);
  assert.equal(commitWithRefreshFail.operation.needsAuthoritativeRefresh, true);
  // Persisted as refresh_required across browser refresh
  assert.ok(storage.getItem(APPOINTMENT_OPERATION_STORAGE_KEY));
  assert.match(storage.getItem(APPOINTMENT_OPERATION_STORAGE_KEY), /refresh_required/);
  assert.equal(store1.dismissAppointmentOperation(18).blocked, true);

  // Simulate browser refresh while list refresh had failed
  const store2 = createAppointmentManagementStore({
    service: makeSvc(),
    capabilities: ENABLED_CAPS,
    storage,
    nowFn: () => 1_700_000_005_000,
  });
  store2.setAccountScope('22');
  const restored = store2.getState().operationsByAppointmentId[18];
  assert.equal(restored.state, APPOINTMENT_RECOVERY_STATES.RECONCILED_SUCCESS);
  assert.equal(restored.needsAuthoritativeRefresh, true);

  // List recovers -> verifying current status clears pending storage cleanly
  listFail = false;
  const verified = await store2.checkAppointmentOperationStatus(18);
  assert.equal(verified.operation.needsAuthoritativeRefresh, false);
  assert.equal(storage.getItem(APPOINTMENT_OPERATION_STORAGE_KEY), null);
});
