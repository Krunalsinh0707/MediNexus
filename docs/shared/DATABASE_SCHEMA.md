# Source-defined database schema

## BE-008-NATIVE — new verified disposable baseline (2026-12-11)

The single approved owner transaction installed d3e4f5a6b7c8 → f0a1b2c3d4e5 on medinexus_lab_disposable_test, system ID 7716479205329244196. Independent admin, owner and restricted test-role proof verifies 105 application tables, 1,095 columns, zero rows, zero prepared transactions, exact new appointment_operations objects/ACLs and unchanged existing guards/slots/chat structures. Required new-object permissions came from existing verified owner defaults; no manual privilege expansion. Native parent-deletion attempts were blocked by new RESTRICT constraints (PostgreSQL restrict_violation23001 supported). Test sequences may advance; not reset. Disposable container restored stopped, upgraded schema retained. This is the new disposable baseline, not an application DB migration or deployed claim. Historical harnesses pinned to d3 must not be blindly advanced. [Execution evidence](../../backend/docs/be008_appointment_reliability.md).

## BE-008 — source-only appointment operation persistence (2026-12-11)

New source revision `f0a1b2c3d4e5`, parent `d3e4f5a6b7c8`, adds only `appointment_operations`: 14 columns, bigint identity PK, actor users FK RESTRICT, target appointments FK RESTRICT, operation type, UUID key, HMAC+key/canonicalization versions, terminal outcome/status/schema-version/JSONB snapshot, timezone-aware creation/completion timestamps. Unique(actor_user_id,operation_type,key), appointment_id index and five CHECK constraints. Current metadata expected:105 application tables/1095 columns; previous baseline:104/1081. No migration was executed. No old table/clinical guard/slot index/chat operation structure or frozen module snapshot changed. Linux fresh bootstrap now verifies/stamps the new head; independent old-baseline verification is explicitly revision-scoped. Downgrade locks and refuses populated identities. [Migration, privacy/retention and native approval plan](../../backend/docs/be008_appointment_reliability.md).

## DB-003B installed disposable schema (2026-12-03)

Independent read-only connections after the corrected owner-role Alembic upgrade found revision `d3e4f5a6b7c8`, 104 application tables and 1,081 application columns, matching current metadata; all application tables were empty. `clinical_chat_operations` has 13 nonnull columns: bigint generated-by-default identity PK, integer actor/conversation FKs with `ON DELETE RESTRICT`, UUID key, bytea HMAC, smallint versions/status, JSONB response and timezone-aware timestamps. The database enforces unique `(actor_user_id, operation_type, key)`, type/HMAC-length/version/status checks, and a conversation index. Three operation indexes (PK, identity unique, conversation) were observed. The owner role owns the table and identity sequence; restricted test-role table DML and sequence USAGE/SELECT were verified. Existing appointment constraints/index, three public functions, four triggers and protected identity helper remained intact. This is disposable installed-schema evidence, not historical production-schema proof. Live fresh bootstrap and archive restore were not exercised.

## DB-003 attempted upgrade (not installed, 2026-12-03)

Read-only independent connections before and after the single Alembic attempt confirmed the approved disposable target at `c0d1e2f3a4b5`, 103 application tables, 1,068 columns and zero rows. The new operation table was absent afterward. Alembic printed an upgrade step and exited 0, but its connection guard had begun an implicit transaction; the uncommitted DDL appears to have rolled back on connection close. No migration retry or restore occurred. Source metadata remains 104 tables/1,081 columns; installed schema remains the old baseline. DB-003 installed verification and live fresh-bootstrap verification remain open.

## BE-006B source migration (not installed)

Source Alembic head is now `d3e4f5a6b7c8`, following `c0d1e2f3a4b5`. `clinical_chat_operations` stores only completed patient chat outcomes: bigint identity PK; integer actor and conversation FKs with `RESTRICT` deletion; operation type; UUID key; 32-byte HMAC digest and key/canonicalization versions; HTTP 200 and response schema version; JSONB patient-safe snapshot; timezone-aware creation/completion timestamps. Unique `(actor_user_id, operation_type, key)`, conversation index and type/version/digest/status checks are in the model and migration. Downgrade refuses to discard nonempty operation identity history. The existing disposable installation remains at the previously verified `c0d1e2f3a4b5`; no migration or connection occurred in BE-006B. DB-003 must verify upgrade and fresh-bootstrap compatibility separately.

Purpose: catalog ORM table declarations and migrations. Owner: Codex. Updated: 2026-11-28. Source: [core models](../../backend/src/models.py), module model files and [migrations](../../backend/alembic/versions). Related: [architecture](SYSTEM_ARCHITECTURE.md), [deployment](DEPLOYMENT_GUIDE.md), [tasks](REMAINING_TASKS.md). Verification: static AST inspection only; installed schema and revision are NOT_VERIFIED. Dynamic declarations may not be extracted.

## Foundation and invariants

PostgreSQL, SQLAlchemy and Alembic are source-defined. Core and module model registries coexist. Foreign keys and the source ref/reference helpers indicate many-to-one references; service authorization and relationship semantics require separate review. Appointment source uses timezone-naive appointment_date, a canonical active-slot check, and a partial unique doctor/start index. Do not reinterpret legacy timestamps as UTC. Sequences, including MRN generation, are nontransactional and installed state is NOT_VERIFIED.

## Domain relationship sketches

~~~mermaid
erDiagram
 users ||--o{ appointments : patient_id
 doctors ||--o{ appointments : doctor_id
 appointments ||--o| encounters : checkin
 encounters ||--o{ clinical_orders : encounter_id
 clinical_orders ||--o{ laboratory_order_workflows : order_id
 clinical_orders ||--o{ radiology_workflows : order_id
~~~

~~~mermaid
erDiagram
 laboratory_order_workflows ||--o{ laboratory_specimens : workflow_id
 laboratory_order_workflows ||--o{ laboratory_result_revisions : workflow_id
 radiology_workflows ||--o{ imaging_studies : workflow_id
 radiology_workflows ||--o{ radiology_report_revisions : workflow_id
 clinical_orders ||--o{ medication_order_details : order_id
 clinical_orders ||--o{ pharmacy_dispense_workflows : order_id
~~~

~~~mermaid
erDiagram
 inpatient_admissions ||--o{ inpatient_bed_assignments : admission_id
 inpatient_beds ||--o{ inpatient_bed_assignments : bed_id
 inpatient_admissions ||--o{ nursing_observations : admission_id
 inventory_items ||--o{ inventory_batches : item_id
~~~

~~~mermaid
erDiagram
 billing_invoices ||--o{ billing_charges : invoice_id
 billing_invoices ||--o{ insurance_claims : invoice_id
 insurance_claims ||--o{ insurance_claim_lines : claim_id
 workforce_shifts ||--o{ workforce_attendance : shift_id
~~~

These relationships follow source FK declarations; exact cardinality beyond FK direction and installed schema are NOT_VERIFIED. The full FK table below is authoritative for source targets.

## Migration chain in source

| File | Revision | Parent |
|---|---|---|
| [3e35c85acf8b_describe_the_actual_change.py](../../backend/alembic/versions/3e35c85acf8b_describe_the_actual_change.py) | ? | ? |
| [738d5dcc499c_initial.py](../../backend/alembic/versions/738d5dcc499c_initial.py) | ? | ? |
| [a8b9c0d1e2f3_medical_review_revisions.py](../../backend/alembic/versions/a8b9c0d1e2f3_medical_review_revisions.py) | 'a8b9c0d1e2f3' | 'f6a7b8c9d0e1' |
| [b9c0d1e2f3a4_module_database_foundation.py](../../backend/alembic/versions/b9c0d1e2f3a4_module_database_foundation.py) | 'b9c0d1e2f3a4' | 'a8b9c0d1e2f3' |
| [c0d1e2f3a4b5_appointment_slot_guard.py](../../backend/alembic/versions/c0d1e2f3a4b5_appointment_slot_guard.py) | 'c0d1e2f3a4b5' | 'b9c0d1e2f3a4' |
| [c1a2b3c4d5e6_add_clinical_chat_subsystem.py](../../backend/alembic/versions/c1a2b3c4d5e6_add_clinical_chat_subsystem.py) | ? | ? |
| [d2e3f4a5b6c7_add_workflow_state_and_report_review_requests.py](../../backend/alembic/versions/d2e3f4a5b6c7_add_workflow_state_and_report_review_requests.py) | ? | ? |
| [e4f5a6b7c8d9_patient_identity_and_registration.py](../../backend/alembic/versions/e4f5a6b7c8d9_patient_identity_and_registration.py) | 'e4f5a6b7c8d9' | 'd2e3f4a5b6c7' |
| [f6a7b8c9d0e1_encounter_management.py](../../backend/alembic/versions/f6a7b8c9d0e1_encounter_management.py) | 'f6a7b8c9d0e1' | 'e4f5a6b7c8d9' |

Source migration chain is not proof of installed database state.

## ORM table inventory

### models.py

Source: [backend/src/models.py](../../backend/src/models.py).

#### users (User)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| email | String(255) |  | none declared |
| mobile_no | String(20) |  | none declared |
| blood_group | String(5) |  | none declared |
| password_hash | String(255) |  | none declared |
| full_name | String(255) | NOT NULL | none declared |
| mrn | String(32) |  | none declared |
| date_of_birth | Date |  | none declared |
| role | Enum('user', 'admin', 'patient', 'doctor', 'department_admin', 'hospital_admin', 'emergency_doctor', name='user_role_enum') |  | 'patient' |
| email_verified | Integer |  | 1 |
| mobile_verified | Integer |  | 1 |
| profile_data | JSON |  | text("'{}'::jsonb") |
| created_at | DateTime(timezone=True) |  | func.now() |
| updated_at | DateTime(timezone=True) |  | none declared |

Named indexes/constraints extracted: ck_users_credentialed_accounts_have_contacts, uq_users_credentialed_email_normalized, uq_users_credentialed_mobile_normalized, uq_users_mrn.

#### departments (Department)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| name | String(100) | NOT NULL, UNIQUE | none declared |
| code | String(32) | NOT NULL, UNIQUE | none declared |
| description | Text |  | none declared |
| head_doctor_id | Integer |  | none declared |
| created_at | DateTime(timezone=True) |  | func.now() |

Named indexes/constraints extracted: none found by static extractor.

#### doctors (Doctor)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| user_id | Integer | FK: users.id, NOT NULL, UNIQUE | none declared |
| department_id | Integer | FK: departments.id | none declared |
| specialization | String(150) | NOT NULL | none declared |
| qualification | String(150) | NOT NULL | none declared |
| license_number | String(64) |  | none declared |
| experience_years | Integer |  | 0 |
| availability | JSON |  | none declared |
| status | Enum('Active', 'OnLeave', 'Inactive', name='doctor_status_enum') |  | 'Active' |
| created_at | DateTime(timezone=True) |  | func.now() |

Named indexes/constraints extracted: none found by static extractor.

#### appointments (Appointment)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| patient_id | Integer | FK: users.id, NOT NULL | none declared |
| doctor_id | Integer | FK: doctors.id, NOT NULL | none declared |
| department_id | Integer | FK: departments.id | none declared |
| appointment_date | DateTime | NOT NULL | none declared |
| time_slot | String(32) |  | none declared |
| status | Enum('REQUESTED', 'CONFIRMED', 'REJECTED', 'CANCELLED', 'COMPLETED', 'NO_SHOW', name='appointment_status_enum') |  | 'REQUESTED' |
| reason | Text |  | none declared |
| notes | Text |  | none declared |
| created_at | DateTime(timezone=True) |  | func.now() |

Named indexes/constraints extracted: ck_appointments_active_canonical_slot, uq_appointments_active_doctor_start.

#### medical_reports (MedicalReport)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| patient_id | Integer | FK: users.id, NOT NULL | none declared |
| doctor_id | Integer | FK: doctors.id | none declared |
| department_id | Integer | FK: departments.id | none declared |
| report_source | Enum('hospital', 'existing_upload', name='report_source_enum') |  | 'existing_upload' |
| report_title | String(255) | NOT NULL | none declared |
| report_type | String(100) |  | none declared |
| report_date | DateTime |  | func.now() |
| status | Enum('UPLOADED', 'OCR_EXTRACTED', 'VALIDATED', 'AI_PRE_ANALYZED', 'DOCTOR_REVIEWED', 'FINALIZED', name='medical_report_status_enum') |  | 'UPLOADED' |
| original_filename | String(255) |  | none declared |
| file_path | String(500) |  | none declared |
| created_at | DateTime(timezone=True) |  | func.now() |

Named indexes/constraints extracted: none found by static extractor.

#### report_extractions (ReportExtraction)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| report_id | Integer | FK: medical_reports.id, NOT NULL, UNIQUE | none declared |
| ocr_raw_text | Text |  | none declared |
| extracted_json | JSON |  | none declared |
| validation_status | Enum('VALID', 'NEEDS_REVIEW', 'FAILED', name='extraction_validation_status_enum') |  | 'VALID' |
| confidence_score | Float |  | 1.0 |
| created_at | DateTime(timezone=True) |  | func.now() |

Named indexes/constraints extracted: none found by static extractor.

#### ai_analyses (AIAnalysis)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| report_id | Integer | FK: medical_reports.id, NOT NULL, UNIQUE | none declared |
| department_slug | String(64) |  | none declared |
| model_name | String(100) | NOT NULL | none declared |
| model_version | String(32) |  | '1.0' |
| prediction | String(100) | NOT NULL | none declared |
| probability | Float |  | none declared |
| risk_level | Enum('LOW', 'MODERATE', 'HIGH', 'CRITICAL', name='ai_risk_level_enum') |  | 'LOW' |
| important_factors | JSON |  | none declared |
| explanation | Text |  | none declared |
| requires_doctor_review | Boolean |  | True |
| created_at | DateTime(timezone=True) |  | func.now() |

Named indexes/constraints extracted: none found by static extractor.

#### doctor_reviews (DoctorReview)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| report_id | Integer | FK: medical_reports.id, NOT NULL, UNIQUE | none declared |
| doctor_id | Integer | FK: doctors.id, NOT NULL | none declared |
| review_status | Enum('APPROVED', 'MODIFIED', 'REJECTED', name='review_status_enum') |  | 'APPROVED' |
| clinical_notes | Text |  | none declared |
| final_assessment | Text |  | none declared |
| reviewed_at | DateTime(timezone=True) |  | func.now() |

Named indexes/constraints extracted: none found by static extractor.

#### medical_review_revisions (MedicalReviewRevision)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| report_id | Integer | FK: medical_reports.id, NOT NULL | none declared |
| original_review_id | Integer | FK: doctor_reviews.id, NOT NULL | none declared |
| revision_number | Integer | NOT NULL | none declared |
| previous_revision_id | Integer | FK: medical_review_revisions.id | none declared |
| author_user_id | Integer | FK: users.id, NOT NULL | none declared |
| author_doctor_id | Integer | FK: doctors.id, NOT NULL | none declared |
| review_status | Enum('APPROVED', 'MODIFIED', 'REJECTED', name='review_status_enum') | NOT NULL | none declared |
| clinical_notes | Text |  | none declared |
| final_assessment | Text |  | none declared |
| corrected_parameters | JSON |  | none declared |
| amendment_reason | Text | NOT NULL | none declared |
| created_at | DateTime(timezone=True) | NOT NULL | func.now() |
| signed_at | DateTime(timezone=True) | NOT NULL | func.now() |

Named indexes/constraints extracted: ck_medical_review_revision_number, ck_medical_review_revision_predecessor, ck_medical_review_revision_reason, ix_medical_review_revisions_author_doctor_id, ix_medical_review_revisions_author_user_id, ix_medical_review_revisions_original_review_id, uq_medical_review_revision_number, uq_medical_review_revision_previous.

#### medical_records (MedicalRecord)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| patient_id | Integer | FK: users.id, NOT NULL | none declared |
| summary | Text |  | none declared |
| medical_history_json | JSON |  | none declared |
| allergies | Text |  | none declared |
| current_medications | Text |  | none declared |
| created_at | DateTime(timezone=True) |  | func.now() |
| updated_at | DateTime(timezone=True) |  | none declared |

Named indexes/constraints extracted: none found by static extractor.

#### emergency_requests (EmergencyRequest)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| patient_id | Integer | FK: users.id, NOT NULL | none declared |
| severity | Enum('LOW', 'MEDIUM', 'HIGH', 'CRITICAL', name='emergency_severity_enum') |  | 'HIGH' |
| status | Enum('REQUESTED', 'ACKNOWLEDGED', 'ASSIGNED', 'IN_REVIEW', 'IN_TREATMENT', 'RESOLVED', 'CANCELLED', name='emergency_status_enum') |  | 'REQUESTED' |
| symptoms | Text |  | none declared |
| location | String(255) |  | none declared |
| contact_phone | String(32) |  | none declared |
| assigned_doctor_id | Integer | FK: doctors.id | none declared |
| created_at | DateTime(timezone=True) |  | func.now() |
| resolved_at | DateTime |  | none declared |

Named indexes/constraints extracted: none found by static extractor.

#### patient_doctor_messages (PatientDoctorMessage)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| appointment_id | Integer | FK: appointments.id | none declared |
| patient_id | Integer | FK: users.id, NOT NULL | none declared |
| doctor_id | Integer | FK: doctors.id, NOT NULL | none declared |
| sender_id | Integer | FK: users.id, NOT NULL | none declared |
| message | Text | NOT NULL | none declared |
| is_read | Boolean |  | False |
| created_at | DateTime(timezone=True) |  | func.now() |

Named indexes/constraints extracted: none found by static extractor.

#### notifications (Notification)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| user_id | Integer | FK: users.id, NOT NULL | none declared |
| title | String(255) | NOT NULL | none declared |
| message | Text | NOT NULL | none declared |
| type | String(64) |  | 'INFO' |
| is_read | Boolean |  | False |
| created_at | DateTime(timezone=True) |  | func.now() |

Named indexes/constraints extracted: none found by static extractor.

#### patient_reports (PatientReport)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| user_id | Integer | FK: users.id | none declared |
| created_at | DateTime(timezone=True) |  | func.now() |
| glucose | Float(precision=2) |  | none declared |
| blood_pressure | Float(precision=2) |  | none declared |
| skin_thickness | Float(precision=2) |  | none declared |
| insulin | Float(precision=2) |  | none declared |
| bmi | Float(precision=2) |  | none declared |
| diabetes_pedigree_function | Float(precision=4) |  | none declared |
| age | Integer |  | none declared |
| diabetes_prediction | String(64) |  | none declared |
| hypertension_prediction | String(64) |  | none declared |
| heart_disease_prediction | String(64) |  | none declared |
| risk_level | String(64) |  | none declared |
| probability | Float |  | none declared |
| abnormal_count | Integer |  | none declared |
| abnormal_json | JSON |  | none declared |
| conditions_json | JSON |  | none declared |
| specialists_json | JSON |  | none declared |
| source | String(32) |  | none declared |

Named indexes/constraints extracted: none found by static extractor.

#### cbc_reports (CbcReport)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| user_id | Integer | FK: users.id | none declared |
| created_at | DateTime(timezone=True) |  | func.now() |
| cbc_json | JSON |  | none declared |
| interpretation_json | JSON |  | none declared |
| probability | Float |  | none declared |
| source | String(32) |  | none declared |

Named indexes/constraints extracted: none found by static extractor.

#### heart_reports (HeartReport)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| user_id | Integer | FK: users.id | none declared |
| created_at | DateTime(timezone=True) |  | func.now() |
| age | Integer |  | none declared |
| sex | Integer |  | none declared |
| cp | Integer |  | none declared |
| trestbps | Integer |  | none declared |
| chol | Integer |  | none declared |
| fbs | Integer |  | none declared |
| restecg | Integer |  | none declared |
| thalach | Integer |  | none declared |
| exang | Integer |  | none declared |
| oldpeak | Float |  | none declared |
| slope | Integer |  | none declared |
| ca | Integer |  | none declared |
| thal | Integer |  | none declared |
| prediction | String(64) |  | none declared |
| probability | Float |  | none declared |

Named indexes/constraints extracted: none found by static extractor.

#### hypertension_reports (HypertensionReport)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| user_id | Integer | FK: users.id | none declared |
| created_at | DateTime(timezone=True) |  | func.now() |
| age | Integer |  | none declared |
| sex | Integer |  | none declared |
| bmi | Float |  | none declared |
| heart_rate | Integer |  | none declared |
| activity_level | Integer |  | none declared |
| smoker | Integer |  | none declared |
| family_history | Integer |  | none declared |
| prediction | String(64) |  | none declared |
| probability | Float |  | none declared |

Named indexes/constraints extracted: none found by static extractor.

#### verification_codes (VerificationCode)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| target_type | Enum('email', 'mobile', name='verification_target_enum') | NOT NULL | none declared |
| target_value | String(255) | NOT NULL | none declared |
| code | String(6) | NOT NULL | none declared |
| is_verified | Integer |  | 0 |
| expires_at | DateTime | NOT NULL | none declared |
| created_at | DateTime(timezone=True) |  | func.now() |

Named indexes/constraints extracted: none found by static extractor.

#### model_registry (ModelRegistry)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| model_name | String(64) | NOT NULL, UNIQUE | none declared |
| version | String(32) | NOT NULL | '1.0.0' |
| algorithm | String(64) | NOT NULL | none declared |
| accuracy | Float |  | none declared |
| precision | Float |  | none declared |
| recall | Float |  | none declared |
| f1_score | Float |  | none declared |
| auc_roc | Float |  | none declared |
| status | Enum('Active', 'Training', 'Deprecated', 'Idle', name='model_status_enum') |  | 'Active' |
| inference_count | Integer |  | 0 |
| last_trained | DateTime(timezone=True) |  | func.now() |
| created_at | DateTime(timezone=True) |  | func.now() |

Named indexes/constraints extracted: none found by static extractor.

#### audit_logs (AuditLog)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| user_id | Integer | FK: users.id | none declared |
| action | String(255) | NOT NULL | none declared |
| details | JSON |  | none declared |
| ip_address | String(45) |  | none declared |
| status | String(32) |  | 'Success' |
| created_at | DateTime(timezone=True) |  | func.now() |

Named indexes/constraints extracted: none found by static extractor.

#### chat_conversations (ChatConversation)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| user_id | Integer | FK: users.id, NOT NULL | none declared |
| title | String(255) |  | 'New Health Conversation' |
| created_at | DateTime(timezone=True) |  | func.now() |
| updated_at | DateTime(timezone=True) |  | func.now() |

Named indexes/constraints extracted: none found by static extractor.

#### chat_messages (ChatMessage)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| conversation_id | Integer | FK: chat_conversations.id, NOT NULL | none declared |
| sender | Enum('user', 'assistant', name='chat_sender_enum') | NOT NULL | none declared |
| message | Text | NOT NULL | none declared |
| created_at | DateTime(timezone=True) |  | func.now() |

Named indexes/constraints extracted: none found by static extractor.

#### password_reset_otp (PasswordResetOTP)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| email | String(255) | NOT NULL, INDEX | none declared |
| otp | String(255) | NOT NULL | none declared |
| attempts | Integer | NOT NULL | 0 |
| verified | Boolean | NOT NULL | False |
| created_at | DateTime(timezone=True) | NOT NULL | func.now() |
| expires_at | DateTime(timezone=True) | NOT NULL | none declared |
| ip_address | String(45) |  | none declared |
| user_agent | String(255) |  | none declared |

Named indexes/constraints extracted: none found by static extractor.

#### clinical_conversations (ClinicalConversation)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| patient_id | Integer | FK: users.id, NOT NULL, INDEX | none declared |
| title | String(255) |  | 'Clinical Conversation' |
| status | Enum('OPEN', 'AWAITING_DOCTOR', 'DOCTOR_RESPONDED', 'ESCALATED', 'RESOLVED', name='clinical_conversation_status_enum') | INDEX | 'OPEN' |
| urgency | Enum('NORMAL', 'LOW_PRIORITY', 'MODERATE', 'HIGH_PRIORITY', 'EMERGENCY_REVIEW', name='clinical_urgency_enum') | INDEX | 'NORMAL' |
| department_id | Integer | FK: departments.id, INDEX | none declared |
| assigned_doctor_id | Integer | FK: doctors.id, INDEX | none declared |
| escalation_status | Enum('NONE', 'PENDING_ACK', 'ACKNOWLEDGED', 'RESOLVED', name='escalation_status_enum') | INDEX | 'NONE' |
| source_legacy_id | Integer |  | none declared |
| workflow_state | JSON |  | none declared |
| created_at | DateTime(timezone=True) | INDEX | func.now() |
| updated_at | DateTime(timezone=True) | INDEX | func.now() |
| resolved_at | DateTime(timezone=True) |  | none declared |

Named indexes/constraints extracted: none found by static extractor.

#### clinical_messages (ClinicalMessage)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| conversation_id | Integer | FK: clinical_conversations.id, NOT NULL, INDEX | none declared |
| sender_type | Enum('patient', 'doctor', 'assistant', 'system', name='clinical_sender_type_enum') | NOT NULL | none declared |
| sender_user_id | Integer | FK: users.id | none declared |
| body | Text | NOT NULL | none declared |
| redaction_metadata | JSON |  | none declared |
| created_at | DateTime(timezone=True) | INDEX | func.now() |

Named indexes/constraints extracted: none found by static extractor.

#### clinical_assignments (ClinicalAssignment)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| conversation_id | Integer | FK: clinical_conversations.id, NOT NULL, INDEX | none declared |
| department_id | Integer | FK: departments.id, INDEX | none declared |
| doctor_id | Integer | FK: doctors.id, INDEX | none declared |
| assigned_by_user_id | Integer | FK: users.id | none declared |
| reason | Text |  | none declared |
| is_active | Boolean | INDEX | True |
| assigned_at | DateTime(timezone=True) |  | func.now() |
| unassigned_at | DateTime(timezone=True) |  | none declared |

Named indexes/constraints extracted: none found by static extractor.

#### clinical_alerts (ClinicalAlert)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| conversation_id | Integer | FK: clinical_conversations.id, NOT NULL, INDEX | none declared |
| status | Enum('TRIGGERED', 'ACKNOWLEDGED', 'RESOLVED', 'DISMISSED', name='clinical_alert_status_enum') | INDEX | 'TRIGGERED' |
| reason | Text | NOT NULL | none declared |
| urgency | Enum('NORMAL', 'LOW_PRIORITY', 'MODERATE', 'HIGH_PRIORITY', 'EMERGENCY_REVIEW', name='clinical_urgency_enum') | NOT NULL | none declared |
| department_id | Integer | FK: departments.id, INDEX | none declared |
| assigned_doctor_id | Integer | FK: doctors.id, INDEX | none declared |
| dedupe_key | String(100) | INDEX | none declared |
| escalated_at | DateTime(timezone=True) | INDEX | func.now() |
| acknowledged_at | DateTime(timezone=True) |  | none declared |
| acknowledged_by_user_id | Integer | FK: users.id | none declared |
| resolved_at | DateTime(timezone=True) |  | none declared |

Named indexes/constraints extracted: none found by static extractor.

#### clinical_events (ClinicalEvent)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| conversation_id | Integer | FK: clinical_conversations.id, NOT NULL, INDEX | none declared |
| actor_user_id | Integer | FK: users.id | none declared |
| event_type | String(64) | NOT NULL, INDEX | none declared |
| state_before | JSON |  | none declared |
| state_after | JSON |  | none declared |
| reason | Text |  | none declared |
| created_at | DateTime(timezone=True) | INDEX | func.now() |

Named indexes/constraints extracted: none found by static extractor.

#### clinical_ai_analyses (ClinicalAIAnalysis)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| conversation_id | Integer | FK: clinical_conversations.id, NOT NULL, INDEX | none declared |
| message_id | Integer | FK: clinical_messages.id | none declared |
| category | String(100) |  | none declared |
| confidence | Float |  | none declared |
| evidence_codes | JSON |  | none declared |
| model_rule_version | String(64) |  | '1.0' |
| human_review_required | Boolean |  | False |
| created_at | DateTime(timezone=True) |  | func.now() |

Named indexes/constraints extracted: none found by static extractor.

#### doctor_department_memberships (DoctorDepartmentMembership)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| doctor_id | Integer | FK: doctors.id, NOT NULL, INDEX | none declared |
| department_id | Integer | FK: departments.id, NOT NULL, INDEX | none declared |
| role | Enum('MEMBER', 'RESPONDER', 'LEAD', name='doctor_dept_role_enum') |  | 'MEMBER' |
| is_active | Boolean | INDEX | True |
| created_at | DateTime(timezone=True) |  | func.now() |

Named indexes/constraints extracted: none found by static extractor.

#### clinical_routing_rules (ClinicalRoutingRule)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| category_or_indicator | String(100) | NOT NULL, INDEX | none declared |
| department_id | Integer | FK: departments.id, NOT NULL, INDEX | none declared |
| priority | Enum('NORMAL', 'LOW_PRIORITY', 'MODERATE', 'HIGH_PRIORITY', 'EMERGENCY_REVIEW', name='clinical_urgency_enum') |  | 'NORMAL' |
| is_enabled | Boolean | INDEX | True |
| version | String(32) |  | '1.0' |
| created_at | DateTime(timezone=True) |  | func.now() |

Named indexes/constraints extracted: none found by static extractor.

#### report_review_requests (ReportReviewRequest)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| report_id | Integer | FK: medical_reports.id, NOT NULL, INDEX | none declared |
| patient_id | Integer | FK: users.id, NOT NULL, INDEX | none declared |
| doctor_id | Integer | FK: doctors.id, NOT NULL, INDEX | none declared |
| status | Enum('PENDING', 'IN_REVIEW', 'COMPLETED', 'CANCELLED', name='report_review_request_status_enum') | NOT NULL, INDEX | text("'PENDING'::report_review_request_status_enum") |
| notes | Text |  | none declared |
| created_at | DateTime(timezone=True) | NOT NULL, INDEX | func.now() |
| updated_at | DateTime(timezone=True) | NOT NULL | func.now() |
| completed_at | DateTime(timezone=True) |  | none declared |

Named indexes/constraints extracted: none found by static extractor.

### billing_models.py

Source: [backend/src/billing_models.py](../../backend/src/billing_models.py).

#### billing_staff_assignments (BillingStaffAssignment)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| user_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| department_id | Integer reference helper | FK: departments.id, NOT NULL, INDEX | none declared |
| id | Integer | PK | none declared |
| role | String(24) | NOT NULL | none declared |
| is_active | Integer | NOT NULL | text('1') |

Named indexes/constraints extracted: ck_billing_staff_active, ck_billing_staff_role, uq_billing_staff_department.

#### billing_tariffs (BillingTariff)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| department_id | Integer reference helper | FK: departments.id, NOT NULL, INDEX | none declared |
| approved_by_user_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| id | Integer | PK | none declared |
| service_code | String(64) | NOT NULL | none declared |
| description | String(255) | NOT NULL | none declared |
| unit_price | Numeric(14, 2) | NOT NULL | none declared |
| currency | String(3) | NOT NULL | none declared |
| tax_required | Integer | NOT NULL | text('0') |
| approval_reference | String(128) | NOT NULL | none declared |
| is_active | Integer | NOT NULL | text('1') |
| created_at | DateTime(timezone=True) | NOT NULL | func.now() |

Named indexes/constraints extracted: ck_billing_tariff_currency, ck_billing_tariff_flags, ck_billing_tariff_price, uq_billing_tariff_department_code.

#### billing_invoices (BillingInvoice)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| patient_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| department_id | Integer reference helper | FK: departments.id, NOT NULL, INDEX | none declared |
| appointment_id | Integer reference helper | FK: appointments.id, INDEX | none declared |
| encounter_id | Integer reference helper | FK: encounters.id, INDEX | none declared |
| admission_id | Integer reference helper | FK: inpatient_admissions.id, INDEX | none declared |
| created_by_user_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| id | Integer | PK | none declared |
| invoice_number | String(32) | NOT NULL, UNIQUE | none declared |
| creation_key | String(100) | NOT NULL | none declared |
| currency | String(3) | NOT NULL | none declared |
| status | String(16) | NOT NULL | text("'DRAFT'") |
| version | Integer | NOT NULL | text('1') |
| due_date | Date |  | none declared |
| created_at | DateTime(timezone=True) | NOT NULL | func.now() |
| issued_at | DateTime(timezone=True) |  | none declared |
| released_at | DateTime(timezone=True) |  | none declared |
| cancelled_at | DateTime(timezone=True) |  | none declared |
| cancellation_reason | Text |  | none declared |

Named indexes/constraints extracted: ck_billing_invoice_cancellation, ck_billing_invoice_currency_version, ck_billing_invoice_issue_time, ck_billing_invoice_status, ix_billing_invoice_department_created, ix_billing_invoice_patient_created, uq_billing_invoice_create_request.

#### billing_charges (BillingCharge)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| invoice_id | Integer reference helper | FK: billing_invoices.id, NOT NULL, INDEX | none declared |
| tariff_id | Integer reference helper | FK: billing_tariffs.id, NOT NULL, INDEX | none declared |
| created_by_user_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| id | Integer | PK | none declared |
| description | String(255) | NOT NULL | none declared |
| quantity | Numeric(12, 3) | NOT NULL | none declared |
| unit_price | Numeric(14, 2) | NOT NULL | none declared |
| line_total | Numeric(14, 2) | NOT NULL | none declared |
| source_type | String(24) | NOT NULL | none declared |
| source_id | Integer |  | none declared |
| idempotency_key | String(100) | NOT NULL | none declared |
| created_at | DateTime(timezone=True) | NOT NULL | func.now() |

Named indexes/constraints extracted: ck_billing_charge_amounts, ck_billing_charge_source, ck_billing_charge_source_id, uq_billing_charge_request, uq_billing_charge_source.

#### billing_adjustments (BillingAdjustment)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| invoice_id | Integer reference helper | FK: billing_invoices.id, NOT NULL, INDEX | none declared |
| requested_by_user_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| decided_by_user_id | Integer reference helper | FK: users.id, INDEX | none declared |
| id | Integer | PK | none declared |
| amount | Numeric(14, 2) | NOT NULL | none declared |
| reason | Text | NOT NULL | none declared |
| status | String(16) | NOT NULL | text("'REQUESTED'") |
| requested_at | DateTime(timezone=True) | NOT NULL | func.now() |
| decided_at | DateTime(timezone=True) |  | none declared |

Named indexes/constraints extracted: ck_billing_adjustment_amount, ck_billing_adjustment_decision, ck_billing_adjustment_status.

#### billing_payments (BillingPayment)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| invoice_id | Integer reference helper | FK: billing_invoices.id, NOT NULL, INDEX | none declared |
| recorded_by_user_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| reversed_by_user_id | Integer reference helper | FK: users.id, INDEX | none declared |
| id | Integer | PK | none declared |
| amount | Numeric(14, 2) | NOT NULL | none declared |
| currency | String(3) | NOT NULL | none declared |
| method | String(24) | NOT NULL | none declared |
| reference | String(128) | NOT NULL | none declared |
| idempotency_key | String(100) | NOT NULL | none declared |
| status | String(24) | NOT NULL | text("'MANUALLY_RECORDED'") |
| recorded_at | DateTime(timezone=True) | NOT NULL | func.now() |
| reversed_at | DateTime(timezone=True) |  | none declared |
| reversal_reason | Text |  | none declared |

Named indexes/constraints extracted: ck_billing_payment_amount, ck_billing_payment_method, ck_billing_payment_reversal, ck_billing_payment_status, uq_billing_payment_reference, uq_billing_payment_request.

#### billing_refund_requests (BillingRefundRequest)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| invoice_id | Integer reference helper | FK: billing_invoices.id, NOT NULL, INDEX | none declared |
| payment_id | Integer reference helper | FK: billing_payments.id, NOT NULL, INDEX | none declared |
| requested_by_user_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| id | Integer | PK | none declared |
| amount | Numeric(14, 2) | NOT NULL | none declared |
| reason | Text | NOT NULL | none declared |
| status | String(16) | NOT NULL | text("'REQUESTED'") |
| requested_at | DateTime(timezone=True) | NOT NULL | func.now() |

Named indexes/constraints extracted: ck_billing_refund_amount, ck_billing_refund_request_only, uq_open_billing_refund_payment.

#### billing_events (BillingEvent)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| invoice_id | Integer reference helper | FK: billing_invoices.id, NOT NULL, INDEX | none declared |
| actor_user_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| id | Integer | PK | none declared |
| sequence | Integer | NOT NULL | none declared |
| event_type | String(32) | NOT NULL | none declared |
| entity_id | Integer |  | none declared |
| reason | Text |  | none declared |
| created_at | DateTime(timezone=True) | NOT NULL | func.now() |

Named indexes/constraints extracted: uq_billing_event_sequence.

### clinical_order_models.py

Source: [backend/src/clinical_order_models.py](../../backend/src/clinical_order_models.py).

#### clinical_orders (ClinicalOrder)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| patient_id | Integer reference | FK: users.id, NOT NULL, INDEX | none declared |
| encounter_id | Integer reference | FK: encounters.id, NOT NULL, INDEX | none declared |
| requested_by_user_id | Integer reference | FK: users.id, NOT NULL, INDEX | none declared |
| requested_by_doctor_id | Integer reference | FK: doctors.id, NOT NULL, INDEX | none declared |
| destination_department_id | Integer reference | FK: departments.id, NOT NULL, INDEX | none declared |
| order_type | String(24) | NOT NULL | none declared |
| priority | String(16) | NOT NULL | text("'ROUTINE'") |
| order_code | String(64) |  | none declared |
| display_name | String(255) | NOT NULL | none declared |
| clinical_indication | Text |  | none declared |
| status | String(24) | NOT NULL | text("'DRAFT'") |
| version | Integer | NOT NULL | text('1') |
| cancellation_reason | Text |  | none declared |
| created_at | DateTime(timezone=True) | NOT NULL | func.now() |
| updated_at | DateTime(timezone=True) | NOT NULL | func.now() |
| signed_at | DateTime(timezone=True) |  | none declared |
| accepted_at | DateTime(timezone=True) |  | none declared |
| started_at | DateTime(timezone=True) |  | none declared |
| completed_at | DateTime(timezone=True) |  | none declared |
| cancelled_at | DateTime(timezone=True) |  | none declared |

Named indexes/constraints extracted: ck_clinical_order_accepted, ck_clinical_order_cancel_reason, ck_clinical_order_cancelled, ck_clinical_order_completed, ck_clinical_order_display_name, ck_clinical_order_priority, ck_clinical_order_signed, ck_clinical_order_started, ck_clinical_order_status, ck_clinical_order_type, ck_clinical_order_version, ix_clinical_order_department_status, ix_clinical_order_encounter_created, ix_clinical_order_patient_created.

#### clinical_order_events (ClinicalOrderEvent)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| order_id | Integer reference | FK: clinical_orders.id, NOT NULL, INDEX | none declared |
| sequence | Integer | NOT NULL | none declared |
| order_version | Integer | NOT NULL | none declared |
| from_status | String(24) |  | none declared |
| to_status | String(24) | NOT NULL | none declared |
| actor_user_id | Integer reference | FK: users.id, NOT NULL, INDEX | none declared |
| actor_doctor_id | Integer reference | FK: doctors.id, INDEX | none declared |
| reason | Text |  | none declared |
| created_at | DateTime(timezone=True) | NOT NULL | func.now() |

Named indexes/constraints extracted: ck_clinical_order_event_numbers, ck_clinical_order_event_target, ix_clinical_order_event_order_created, uq_clinical_order_event_sequence, uq_clinical_order_event_version.

#### medication_order_details (MedicationOrderDetail)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| order_id | Integer reference | FK: clinical_orders.id, NOT NULL, UNIQUE, INDEX | none declared |
| medication_identifier_system | String(64) | NOT NULL | text("'LOCAL'") |
| medication_identifier | String(128) | NOT NULL | none declared |
| medication_display_name | String(255) | NOT NULL | none declared |
| dose | Numeric(12, 4) | NOT NULL | none declared |
| dose_unit | String(32) | NOT NULL | none declared |
| route | String(64) | NOT NULL | none declared |
| frequency | String(128) | NOT NULL | none declared |
| duration_value | Integer |  | none declared |
| duration_unit | String(16) |  | none declared |
| quantity | Numeric(12, 3) | NOT NULL | none declared |
| quantity_unit | String(64) | NOT NULL | none declared |
| start_date | Date | NOT NULL | none declared |
| instructions | Text |  | none declared |
| allergy_review_id | Integer reference | FK: encounter_allergy_reviews.id, NOT NULL, INDEX | none declared |
| allergy_warning_snapshot | JSON | NOT NULL | text("'[]'::jsonb") |
| allergy_acknowledged_at | DateTime(timezone=True) | NOT NULL | none declared |
| created_at | DateTime(timezone=True) | NOT NULL | func.now() |

Named indexes/constraints extracted: ck_medication_order_display_name, ck_medication_order_dose_positive, ck_medication_order_dose_unit, ck_medication_order_duration_pair, ck_medication_order_duration_positive, ck_medication_order_duration_unit, ck_medication_order_frequency, ck_medication_order_identifier, ck_medication_order_quantity_positive, ck_medication_order_quantity_unit, ck_medication_order_route, ix_medication_order_start_date.

#### pharmacy_staff_assignments (PharmacyStaffAssignment)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| user_id | Integer reference | FK: users.id, NOT NULL, INDEX | none declared |
| department_id | Integer reference | FK: departments.id, NOT NULL, INDEX | none declared |
| assignment_role | String(24) | NOT NULL | text("'PHARMACY_STAFF'") |
| is_active | Integer | NOT NULL | text('1') |
| created_at | DateTime(timezone=True) | NOT NULL | func.now() |

Named indexes/constraints extracted: ck_pharmacy_staff_active, ck_pharmacy_staff_role, uq_pharmacy_staff_user_department.

#### pharmacy_dispense_workflows (PharmacyDispenseWorkflow)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| order_id | Integer reference | FK: clinical_orders.id, NOT NULL, UNIQUE, INDEX | none declared |
| pharmacy_department_id | Integer reference | FK: departments.id, NOT NULL, INDEX | none declared |
| status | String(32) | NOT NULL | none declared |
| version | Integer | NOT NULL | text('1') |
| last_reason | Text |  | none declared |
| created_at | DateTime(timezone=True) | NOT NULL | func.now() |
| updated_at | DateTime(timezone=True) | NOT NULL | func.now() |

Named indexes/constraints extracted: ck_pharmacy_workflow_reason, ck_pharmacy_workflow_status, ck_pharmacy_workflow_version, ix_pharmacy_workflow_department_status.

#### pharmacy_dispense_events (PharmacyDispenseEvent)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| workflow_id | Integer reference | FK: pharmacy_dispense_workflows.id, NOT NULL, INDEX | none declared |
| sequence | Integer | NOT NULL | none declared |
| workflow_version | Integer | NOT NULL | none declared |
| from_status | String(32) | NOT NULL | none declared |
| to_status | String(32) | NOT NULL | none declared |
| actor_user_id | Integer reference | FK: users.id, NOT NULL, INDEX | none declared |
| actor_assignment_id | Integer reference | FK: pharmacy_staff_assignments.id, NOT NULL, INDEX | none declared |
| reason | Text |  | none declared |
| created_at | DateTime(timezone=True) | NOT NULL | func.now() |

Named indexes/constraints extracted: ck_pharmacy_event_numbers, uq_pharmacy_event_sequence, uq_pharmacy_event_version.

#### pharmacy_dispense_records (PharmacyDispenseRecord)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| workflow_id | Integer reference | FK: pharmacy_dispense_workflows.id, NOT NULL, INDEX | none declared |
| event_id | Integer reference | FK: pharmacy_dispense_events.id, NOT NULL, UNIQUE, INDEX | none declared |
| quantity | Numeric(12, 3) | NOT NULL | none declared |
| quantity_unit | String(64) | NOT NULL | none declared |
| inventory_transaction_reference | String(255) | NOT NULL, UNIQUE | none declared |
| dispensed_by_user_id | Integer reference | FK: users.id, NOT NULL, INDEX | none declared |
| created_at | DateTime(timezone=True) | NOT NULL | func.now() |

Named indexes/constraints extracted: ck_pharmacy_dispense_quantity, ck_pharmacy_dispense_unit, ck_pharmacy_inventory_reference, ix_pharmacy_dispense_workflow_created.

#### laboratory_staff_assignments (LaboratoryStaffAssignment)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| user_id | Integer reference | FK: users.id, NOT NULL, INDEX | none declared |
| department_id | Integer reference | FK: departments.id, NOT NULL, INDEX | none declared |
| assignment_role | String(24) | NOT NULL | text("'LAB_STAFF'") |
| is_active | Integer | NOT NULL | text('1') |
| created_at | DateTime(timezone=True) | NOT NULL | func.now() |

Named indexes/constraints extracted: ck_lab_staff_active, ck_lab_staff_role, uq_lab_staff_user_department.

#### laboratory_order_workflows (LaboratoryOrderWorkflow)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| order_id | Integer reference | FK: clinical_orders.id, NOT NULL, UNIQUE, INDEX | none declared |
| laboratory_department_id | Integer reference | FK: departments.id, NOT NULL, INDEX | none declared |
| status | String(32) | NOT NULL | none declared |
| version | Integer | NOT NULL | text('1') |
| last_reason | Text |  | none declared |
| created_at | DateTime(timezone=True) | NOT NULL | func.now() |
| updated_at | DateTime(timezone=True) | NOT NULL | func.now() |

Named indexes/constraints extracted: ck_lab_workflow_reason, ck_lab_workflow_status, ck_lab_workflow_version, ix_lab_workflow_department_status.

#### laboratory_workflow_events (LaboratoryWorkflowEvent)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| workflow_id | Integer reference | FK: laboratory_order_workflows.id, NOT NULL, INDEX | none declared |
| sequence | Integer | NOT NULL | none declared |
| workflow_version | Integer | NOT NULL | none declared |
| from_status | String(32) | NOT NULL | none declared |
| to_status | String(32) | NOT NULL | none declared |
| actor_user_id | Integer reference | FK: users.id, NOT NULL, INDEX | none declared |
| actor_assignment_id | Integer reference | FK: laboratory_staff_assignments.id, NOT NULL, INDEX | none declared |
| reason | Text |  | none declared |
| created_at | DateTime(timezone=True) | NOT NULL | func.now() |

Named indexes/constraints extracted: ck_lab_workflow_event_numbers, uq_lab_workflow_event_sequence, uq_lab_workflow_event_version.

#### laboratory_specimens (LaboratorySpecimen)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| workflow_id | Integer reference | FK: laboratory_order_workflows.id, NOT NULL, INDEX | none declared |
| order_id | Integer reference | FK: clinical_orders.id, NOT NULL, INDEX | none declared |
| patient_id | Integer reference | FK: users.id, NOT NULL, INDEX | none declared |
| encounter_id | Integer reference | FK: encounters.id, NOT NULL, INDEX | none declared |
| specimen_identifier | String(128) | NOT NULL, UNIQUE | none declared |
| specimen_type | String(128) | NOT NULL | none declared |
| status | String(24) | NOT NULL | text("'COLLECTED'") |
| version | Integer | NOT NULL | text('1') |
| collected_by_user_id | Integer reference | FK: users.id, NOT NULL, INDEX | none declared |
| collected_at | DateTime(timezone=True) | NOT NULL | none declared |
| received_by_user_id | Integer reference | FK: users.id, INDEX | none declared |
| received_at | DateTime(timezone=True) |  | none declared |
| rejection_reason | Text |  | none declared |
| recollection_requested | Integer | NOT NULL | text('0') |
| created_at | DateTime(timezone=True) | NOT NULL | func.now() |

Named indexes/constraints extracted: ck_lab_specimen_recollection, ck_lab_specimen_rejection, ck_lab_specimen_status, ck_lab_specimen_version, ix_lab_specimen_order_created.

#### laboratory_specimen_events (LaboratorySpecimenEvent)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| specimen_id | Integer reference | FK: laboratory_specimens.id, NOT NULL, INDEX | none declared |
| sequence | Integer | NOT NULL | none declared |
| from_status | String(24) |  | none declared |
| to_status | String(24) | NOT NULL | none declared |
| actor_user_id | Integer reference | FK: users.id, NOT NULL, INDEX | none declared |
| reason | Text |  | none declared |
| created_at | DateTime(timezone=True) | NOT NULL | func.now() |

Named indexes/constraints extracted: uq_lab_specimen_event_sequence.

#### laboratory_result_revisions (LaboratoryResultRevision)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| workflow_id | Integer reference | FK: laboratory_order_workflows.id, NOT NULL, INDEX | none declared |
| order_id | Integer reference | FK: clinical_orders.id, NOT NULL, INDEX | none declared |
| specimen_id | Integer reference | FK: laboratory_specimens.id, NOT NULL, INDEX | none declared |
| test_identifier | String(128) | NOT NULL | none declared |
| test_name | String(255) | NOT NULL | none declared |
| revision_number | Integer | NOT NULL | none declared |
| previous_revision_id | Integer reference | FK: laboratory_result_revisions.id, INDEX | none declared |
| result_value | String(255) | NOT NULL | none declared |
| result_unit | String(64) |  | none declared |
| reference_range_text | String(255) |  | none declared |
| reference_range_source | String(255) |  | none declared |
| abnormality_flag | String(24) | NOT NULL | text("'NOT_ASSESSED'") |
| status | String(16) | NOT NULL | text("'DRAFT'") |
| version | Integer | NOT NULL | text('1') |
| correction_reason | Text |  | none declared |
| entered_by_user_id | Integer reference | FK: users.id, NOT NULL, INDEX | none declared |
| verified_by_user_id | Integer reference | FK: users.id, INDEX | none declared |
| finalized_by_user_id | Integer reference | FK: users.id, INDEX | none declared |
| entered_at | DateTime(timezone=True) | NOT NULL | func.now() |
| verified_at | DateTime(timezone=True) |  | none declared |
| finalized_at | DateTime(timezone=True) |  | none declared |

Named indexes/constraints extracted: ck_lab_result_abnormality, ck_lab_result_correction_reason, ck_lab_result_status, ck_lab_result_versions, ix_lab_result_order_status, uq_lab_result_test_revision.

#### laboratory_result_events (LaboratoryResultEvent)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| result_revision_id | Integer reference | FK: laboratory_result_revisions.id, NOT NULL, INDEX | none declared |
| sequence | Integer | NOT NULL | none declared |
| result_version | Integer | NOT NULL | none declared |
| from_status | String(16) |  | none declared |
| to_status | String(16) | NOT NULL | none declared |
| actor_user_id | Integer reference | FK: users.id, NOT NULL, INDEX | none declared |
| reason | Text |  | none declared |
| created_at | DateTime(timezone=True) | NOT NULL | func.now() |

Named indexes/constraints extracted: uq_lab_result_event_sequence, uq_lab_result_event_version.

#### imaging_order_details (ImagingOrderDetail)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| order_id | Integer reference | FK: clinical_orders.id, NOT NULL, UNIQUE, INDEX | none declared |
| modality | String(32) | NOT NULL | none declared |
| body_region | String(128) | NOT NULL | none declared |
| requested_procedure | String(255) | NOT NULL | none declared |
| created_at | DateTime(timezone=True) | NOT NULL | func.now() |

Named indexes/constraints extracted: ck_imaging_body_region, ck_imaging_modality.

#### radiology_staff_assignments (RadiologyStaffAssignment)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| user_id | Integer reference | FK: users.id, NOT NULL, INDEX | none declared |
| department_id | Integer reference | FK: departments.id, NOT NULL, INDEX | none declared |
| assignment_role | String(24) | NOT NULL | text("'RAD_STAFF'") |
| is_active | Integer | NOT NULL | text('1') |
| created_at | DateTime(timezone=True) | NOT NULL | func.now() |

Named indexes/constraints extracted: ck_radiology_staff_active, ck_radiology_staff_role, uq_radiology_staff_user_department.

#### radiology_workflows (RadiologyWorkflow)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| order_id | Integer reference | FK: clinical_orders.id, NOT NULL, UNIQUE, INDEX | none declared |
| department_id | Integer reference | FK: departments.id, NOT NULL, INDEX | none declared |
| status | String(40) | NOT NULL | none declared |
| version | Integer | NOT NULL | text('1') |
| scheduled_at | DateTime(timezone=True) |  | none declared |
| last_reason | Text |  | none declared |
| created_at | DateTime(timezone=True) | NOT NULL | func.now() |
| updated_at | DateTime(timezone=True) | NOT NULL | func.now() |

Named indexes/constraints extracted: ck_radiology_workflow_reason, ck_radiology_workflow_status, ck_radiology_workflow_version, ix_radiology_workflow_department_status.

#### radiology_workflow_events (RadiologyWorkflowEvent)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| workflow_id | Integer reference | FK: radiology_workflows.id, NOT NULL, INDEX | none declared |
| sequence | Integer | NOT NULL | none declared |
| workflow_version | Integer | NOT NULL | none declared |
| from_status | String(40) | NOT NULL | none declared |
| to_status | String(40) | NOT NULL | none declared |
| actor_user_id | Integer reference | FK: users.id, NOT NULL, INDEX | none declared |
| actor_assignment_id | Integer reference | FK: radiology_staff_assignments.id, NOT NULL, INDEX | none declared |
| reason | Text |  | none declared |
| created_at | DateTime(timezone=True) | NOT NULL | func.now() |

Named indexes/constraints extracted: uq_radiology_event_sequence, uq_radiology_event_version.

#### imaging_studies (ImagingStudy)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| workflow_id | Integer reference | FK: radiology_workflows.id, NOT NULL, UNIQUE, INDEX | none declared |
| order_id | Integer reference | FK: clinical_orders.id, NOT NULL, UNIQUE, INDEX | none declared |
| patient_id | Integer reference | FK: users.id, NOT NULL, INDEX | none declared |
| encounter_id | Integer reference | FK: encounters.id, NOT NULL, INDEX | none declared |
| study_identifier | String(128) | NOT NULL, UNIQUE | none declared |
| modality | String(32) | NOT NULL | none declared |
| body_region | String(128) | NOT NULL | none declared |
| status | String(32) | NOT NULL | none declared |
| version | Integer | NOT NULL | text('1') |
| acquisition_started_at | DateTime(timezone=True) |  | none declared |
| acquisition_completed_at | DateTime(timezone=True) |  | none declared |
| acquired_by_user_id | Integer reference | FK: users.id, NOT NULL, INDEX | none declared |
| created_at | DateTime(timezone=True) | NOT NULL | func.now() |

Named indexes/constraints extracted: ck_imaging_study_status, ck_imaging_study_version.

#### radiology_report_revisions (RadiologyReportRevision)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| workflow_id | Integer reference | FK: radiology_workflows.id, NOT NULL, INDEX | none declared |
| study_id | Integer reference | FK: imaging_studies.id, NOT NULL, INDEX | none declared |
| order_id | Integer reference | FK: clinical_orders.id, NOT NULL, INDEX | none declared |
| revision_number | Integer | NOT NULL | none declared |
| previous_revision_id | Integer reference | FK: radiology_report_revisions.id, INDEX | none declared |
| findings | Text | NOT NULL | none declared |
| impression | Text | NOT NULL | none declared |
| status | String(16) | NOT NULL | text("'DRAFT'") |
| version | Integer | NOT NULL | text('1') |
| amendment_reason | Text |  | none declared |
| authored_by_user_id | Integer reference | FK: users.id, NOT NULL, INDEX | none declared |
| verified_by_user_id | Integer reference | FK: users.id, INDEX | none declared |
| finalized_by_user_id | Integer reference | FK: users.id, INDEX | none declared |
| authored_at | DateTime(timezone=True) | NOT NULL | func.now() |
| verified_at | DateTime(timezone=True) |  | none declared |
| finalized_at | DateTime(timezone=True) |  | none declared |

Named indexes/constraints extracted: ck_radiology_amendment_reason, ck_radiology_report_status, ck_radiology_report_versions, uq_radiology_report_revision.

#### radiology_report_events (RadiologyReportEvent)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| report_revision_id | Integer reference | FK: radiology_report_revisions.id, NOT NULL, INDEX | none declared |
| sequence | Integer | NOT NULL | none declared |
| report_version | Integer | NOT NULL | none declared |
| from_status | String(16) |  | none declared |
| to_status | String(16) | NOT NULL | none declared |
| actor_user_id | Integer reference | FK: users.id, NOT NULL, INDEX | none declared |
| reason | Text |  | none declared |
| created_at | DateTime(timezone=True) | NOT NULL | func.now() |

Named indexes/constraints extracted: uq_radiology_report_event_sequence, uq_radiology_report_event_version.

### encounter_models.py

Source: [backend/src/encounter_models.py](../../backend/src/encounter_models.py).

#### encounters (Encounter)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| patient_id | Integer reference | FK: users.id, NOT NULL, INDEX | none declared |
| appointment_id | Integer reference | FK: appointments.id, UNIQUE, INDEX | none declared |
| doctor_id | Integer reference | FK: doctors.id, INDEX | none declared |
| department_id | Integer reference | FK: departments.id, INDEX | none declared |
| created_by_user_id | Integer reference | FK: users.id, NOT NULL, INDEX | none declared |
| creation_key | String(64) | NOT NULL | none declared |
| creation_fingerprint | String(64) | NOT NULL | none declared |
| chief_complaint | Text |  | none declared |
| status | String(24) | NOT NULL | text("'CHECKED_IN'") |
| version | Integer | NOT NULL | text('1') |
| created_at | DateTime(timezone=True) | NOT NULL | func.now() |
| checked_in_at | DateTime(timezone=True) | NOT NULL | func.now() |
| started_at | DateTime(timezone=True) |  | none declared |
| completed_at | DateTime(timezone=True) |  | none declared |
| cancelled_at | DateTime(timezone=True) |  | none declared |
| cancellation_reason | Text |  | none declared |

Named indexes/constraints extracted: ck_encounter_cancel_reason, ck_encounter_cancelled, ck_encounter_completed, ck_encounter_started, ck_encounter_status, ck_encounter_version, ix_encounter_doctor_status, ix_encounter_patient_created, uq_encounter_creation_request.

#### encounter_notes (EncounterNote)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| encounter_id | Integer reference | FK: encounters.id, NOT NULL, INDEX | none declared |
| revision | Integer | NOT NULL | none declared |
| previous_id | Integer reference | FK: encounter_notes.id, UNIQUE, INDEX | none declared |
| kind | String(16) | NOT NULL | text("'CONSULTATION'") |
| subjective | Text | NOT NULL | text("''") |
| objective | Text | NOT NULL | text("''") |
| assessment | Text | NOT NULL | text("''") |
| plan | Text | NOT NULL | text("''") |
| patient_summary | Text | NOT NULL | text("''") |
| reason | Text |  | none declared |
| author_user_id | Integer reference | FK: users.id, NOT NULL, INDEX | none declared |
| author_doctor_id | Integer reference | FK: doctors.id, NOT NULL, INDEX | none declared |
| created_at | DateTime(timezone=True) | NOT NULL | func.now() |
| signed_at | DateTime(timezone=True) |  | none declared |

Named indexes/constraints extracted: ck_addendum_attribution, ck_note_kind, ck_note_revision, uq_encounter_note_revision.

#### encounter_vitals (EncounterVitals)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| encounter_id | Integer reference | FK: encounters.id, NOT NULL, INDEX | none declared |
| previous_id | Integer reference | FK: encounter_vitals.id, UNIQUE, INDEX | none declared |
| recorded_by_user_id | Integer reference | FK: users.id, NOT NULL, INDEX | none declared |
| recorded_by_doctor_id | Integer reference | FK: doctors.id, NOT NULL, INDEX | none declared |
| measured_at | DateTime(timezone=True) | NOT NULL | none declared |
| recorded_at | DateTime(timezone=True) | NOT NULL | func.now() |
| systolic_mmhg | Numeric(7, 2) |  | none declared |
| diastolic_mmhg | Numeric(7, 2) |  | none declared |
| pulse_bpm | Numeric(7, 2) |  | none declared |
| respiratory_rate_per_min | Numeric(7, 2) |  | none declared |
| temperature_c | Numeric(7, 2) |  | none declared |
| spo2_percent | Numeric(5, 2) |  | none declared |
| weight_kg | Numeric(7, 2) |  | none declared |
| height_cm | Numeric(7, 2) |  | none declared |
| reason | Text |  | none declared |

Named indexes/constraints extracted: ck_vitals_correction_reason, ck_vitals_measurement, ck_vitals_spo2.

#### encounter_diagnoses (EncounterDiagnosis)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| encounter_id | Integer reference | FK: encounters.id, NOT NULL, INDEX | none declared |
| previous_id | Integer reference | FK: encounter_diagnoses.id, UNIQUE, INDEX | none declared |
| recorded_by_user_id | Integer reference | FK: users.id, NOT NULL, INDEX | none declared |
| recorded_by_doctor_id | Integer reference | FK: doctors.id, NOT NULL, INDEX | none declared |
| description | Text | NOT NULL | none declared |
| coding_system | String(64) |  | none declared |
| code | String(64) |  | none declared |
| status | String(24) | NOT NULL | text("'PROVISIONAL'") |
| is_primary | Boolean | NOT NULL | text('false') |
| reason | Text |  | none declared |
| recorded_at | DateTime(timezone=True) | NOT NULL | func.now() |

Named indexes/constraints extracted: ck_diagnosis_code_system, ck_diagnosis_correction_reason, ck_diagnosis_description, ck_diagnosis_status.

#### patient_allergies (PatientAllergy)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| patient_id | Integer reference | FK: users.id, NOT NULL, INDEX | none declared |
| source_encounter_id | Integer reference | FK: encounters.id, NOT NULL, INDEX | none declared |
| previous_id | Integer reference | FK: patient_allergies.id, UNIQUE, INDEX | none declared |
| substance | String(255) | NOT NULL | none declared |
| reaction | Text |  | none declared |
| severity | String(16) | NOT NULL | text("'UNKNOWN'") |
| status | String(24) | NOT NULL | text("'ACTIVE'") |
| reason | Text |  | none declared |
| recorded_by_user_id | Integer reference | FK: users.id, NOT NULL, INDEX | none declared |
| recorded_by_doctor_id | Integer reference | FK: doctors.id, NOT NULL, INDEX | none declared |
| recorded_at | DateTime(timezone=True) | NOT NULL | func.now() |

Named indexes/constraints extracted: ck_allergy_correction_reason, ck_allergy_severity, ck_allergy_status, ck_allergy_substance.

#### encounter_allergy_reviews (EncounterAllergyReview)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| id | Integer | PK | none declared |
| encounter_id | Integer reference | FK: encounters.id, NOT NULL, INDEX | none declared |
| encounter_version | Integer | NOT NULL | none declared |
| outcome | String(16) | NOT NULL | none declared |
| snapshot | JSONB | NOT NULL | none declared |
| reviewed_by_user_id | Integer reference | FK: users.id, NOT NULL, INDEX | none declared |
| reviewed_by_doctor_id | Integer reference | FK: doctors.id, NOT NULL, INDEX | none declared |
| reviewed_at | DateTime(timezone=True) | NOT NULL | func.now() |

Named indexes/constraints extracted: ck_allergy_review_outcome, uq_encounter_allergy_review_version.

### inpatient_models.py

Source: [backend/src/inpatient_models.py](../../backend/src/inpatient_models.py).

#### inpatient_wards (Ward)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| department_id | Integer reference helper | FK: departments.id, NOT NULL, INDEX | none declared |
| id | Integer | PK | none declared |
| code | String(32) | NOT NULL, UNIQUE | none declared |
| name | String(100) | NOT NULL | none declared |
| is_active | Integer | NOT NULL | text('1') |

Named indexes/constraints extracted: ck_ward_active.

#### inpatient_rooms (Room)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| ward_id | Integer reference helper | FK: inpatient_wards.id, NOT NULL, INDEX | none declared |
| id | Integer | PK | none declared |
| code | String(32) | NOT NULL | none declared |

Named indexes/constraints extracted: uq_ward_room_code.

#### inpatient_beds (Bed)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| room_id | Integer reference helper | FK: inpatient_rooms.id, NOT NULL, INDEX | none declared |
| id | Integer | PK | none declared |
| code | String(32) | NOT NULL | none declared |
| maintenance_status | String(16) | NOT NULL | text("'AVAILABLE'") |
| maintenance_reason | Text |  | none declared |
| version | Integer | NOT NULL | text('1') |

Named indexes/constraints extracted: ck_bed_maintenance_reason, ck_bed_maintenance_status, ck_bed_version, uq_room_bed_code.

#### inpatient_staff_assignments (InpatientStaffAssignment)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| user_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| ward_id | Integer reference helper | FK: inpatient_wards.id, NOT NULL, INDEX | none declared |
| id | Integer | PK | none declared |
| role | String(24) | NOT NULL | none declared |
| is_active | Integer | NOT NULL | text('1') |

Named indexes/constraints extracted: ck_inpatient_staff_active, ck_inpatient_staff_role, uq_inpatient_staff_ward.

#### inpatient_admissions (InpatientAdmission)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| patient_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| source_encounter_id | Integer reference helper | FK: encounters.id, NOT NULL, INDEX | none declared |
| requested_by_user_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| ward_id | Integer reference helper | FK: inpatient_wards.id, NOT NULL, INDEX | none declared |
| id | Integer | PK | none declared |
| status | String(16) | NOT NULL | text("'REQUESTED'") |
| version | Integer | NOT NULL | text('1') |
| request_reason | Text | NOT NULL | none declared |
| decision_reason | Text |  | none declared |
| discharge_reason | Text |  | none declared |
| requested_at | DateTime(timezone=True) | NOT NULL | func.now() |
| admitted_at | DateTime(timezone=True) |  | none declared |
| planned_discharge_at | DateTime(timezone=True) |  | none declared |
| discharged_at | DateTime(timezone=True) |  | none declared |

Named indexes/constraints extracted: ck_inpatient_admission_status, ck_inpatient_admission_version, ck_inpatient_discharge_reason, ck_inpatient_rejection_reason, ck_inpatient_request_reason, ix_inpatient_ward_status, uq_open_inpatient_patient.

#### inpatient_bed_assignments (BedAssignment)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| admission_id | Integer reference helper | FK: inpatient_admissions.id, NOT NULL, INDEX | none declared |
| bed_id | Integer reference helper | FK: inpatient_beds.id, NOT NULL, INDEX | none declared |
| assigned_by_user_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| released_by_user_id | Integer reference helper | FK: users.id, INDEX | none declared |
| id | Integer | PK | none declared |
| assigned_at | DateTime(timezone=True) | NOT NULL | func.now() |
| released_at | DateTime(timezone=True) |  | none declared |
| release_reason | String(24) |  | none declared |

Named indexes/constraints extracted: ck_bed_assignment_release_actor, uq_active_admission_assignment, uq_active_bed_assignment.

#### inpatient_bed_reservations (BedReservation)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| admission_id | Integer reference helper | FK: inpatient_admissions.id, NOT NULL, INDEX | none declared |
| bed_id | Integer reference helper | FK: inpatient_beds.id, NOT NULL, INDEX | none declared |
| reserved_by_user_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| released_by_user_id | Integer reference helper | FK: users.id, INDEX | none declared |
| id | Integer | PK | none declared |
| reserved_at | DateTime(timezone=True) | NOT NULL | func.now() |
| released_at | DateTime(timezone=True) |  | none declared |

Named indexes/constraints extracted: uq_active_admission_reservation, uq_active_bed_reservation.

#### inpatient_events (InpatientEvent)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| admission_id | Integer reference helper | FK: inpatient_admissions.id, NOT NULL, INDEX | none declared |
| from_ward_id | Integer reference helper | FK: inpatient_wards.id, INDEX | none declared |
| to_ward_id | Integer reference helper | FK: inpatient_wards.id, INDEX | none declared |
| from_bed_id | Integer reference helper | FK: inpatient_beds.id, INDEX | none declared |
| to_bed_id | Integer reference helper | FK: inpatient_beds.id, INDEX | none declared |
| actor_user_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| id | Integer | PK | none declared |
| sequence | Integer | NOT NULL | none declared |
| event_type | String(24) | NOT NULL | none declared |
| reason | Text |  | none declared |
| created_at | DateTime(timezone=True) | NOT NULL | func.now() |

Named indexes/constraints extracted: uq_inpatient_event_sequence.

#### inpatient_bed_events (BedEvent)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| bed_id | Integer reference helper | FK: inpatient_beds.id, NOT NULL, INDEX | none declared |
| actor_user_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| admission_id | Integer reference helper | FK: inpatient_admissions.id, INDEX | none declared |
| id | Integer | PK | none declared |
| bed_version | Integer | NOT NULL | none declared |
| event_type | String(24) | NOT NULL | none declared |
| reason | Text |  | none declared |
| created_at | DateTime(timezone=True) | NOT NULL | func.now() |

Named indexes/constraints extracted: uq_inpatient_bed_event_version.

### insurance_models.py

Source: [backend/src/insurance_models.py](../../backend/src/insurance_models.py).

#### insurance_policies (InsurancePolicy)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| patient_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| department_id | Integer reference helper | FK: departments.id, NOT NULL, INDEX | none declared |
| last_checked_by_user_id | Integer reference helper | FK: users.id, INDEX | none declared |
| created_by_user_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| id | Integer | PK | none declared |
| insurer_code | String(64) | NOT NULL | none declared |
| insurer_name | String(255) | NOT NULL | none declared |
| plan_code | String(64) | NOT NULL | none declared |
| member_identifier_ciphertext | LargeBinary | NOT NULL | none declared |
| member_identifier_digest | String(64) | NOT NULL | none declared |
| member_last4 | String(4) | NOT NULL | none declared |
| policyholder_relationship | String(24) | NOT NULL | none declared |
| coverage_start | Date | NOT NULL | none declared |
| coverage_end | Date |  | none declared |
| status | String(24) | NOT NULL | text("'UNVERIFIED'") |
| version | Integer | NOT NULL | text('1') |
| last_checked_at | DateTime(timezone=True) |  | none declared |
| last_check_method | String(24) |  | none declared |
| released_at | DateTime(timezone=True) |  | none declared |
| created_at | DateTime(timezone=True) | NOT NULL | func.now() |

Named indexes/constraints extracted: ck_policy_dates, ck_policy_relationship, ck_policy_status, ck_policy_version, ix_insurance_patient_department, uq_insurance_policy_member.

#### insurance_policy_events (InsurancePolicyEvent)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| policy_id | Integer reference helper | FK: insurance_policies.id, NOT NULL, INDEX | none declared |
| actor_user_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| id | Integer | PK | none declared |
| sequence | Integer | NOT NULL | none declared |
| action | String(32) | NOT NULL | none declared |
| reason | Text |  | none declared |
| changed_fields | String(255) |  | none declared |
| occurred_at | DateTime(timezone=True) | NOT NULL | func.now() |

Named indexes/constraints extracted: uq_policy_event_sequence.

#### insurance_eligibility_checks (InsuranceEligibilityCheck)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| policy_id | Integer reference helper | FK: insurance_policies.id, NOT NULL, INDEX | none declared |
| checked_by_user_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| id | Integer | PK | none declared |
| status | String(24) | NOT NULL | none declared |
| method | String(24) | NOT NULL | none declared |
| source_reference | String(128) | NOT NULL | none declared |
| checked_at | DateTime(timezone=True) | NOT NULL | func.now() |
| reason | Text |  | none declared |

Named indexes/constraints extracted: ck_eligibility_method, ck_eligibility_status.

#### insurance_claims (InsuranceClaim)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| invoice_id | Integer reference helper | FK: billing_invoices.id, NOT NULL, INDEX | none declared |
| policy_id | Integer reference helper | FK: insurance_policies.id, NOT NULL, INDEX | none declared |
| patient_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| department_id | Integer reference helper | FK: departments.id, NOT NULL, INDEX | none declared |
| encounter_id | Integer reference helper | FK: encounters.id, INDEX | none declared |
| created_by_user_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| id | Integer | PK | none declared |
| claim_number | String(40) | NOT NULL, UNIQUE | none declared |
| creation_key | String(100) | NOT NULL | none declared |
| creation_fingerprint | String(64) | NOT NULL | none declared |
| currency | String(3) | NOT NULL | none declared |
| requested_total | Numeric(14, 2) | NOT NULL | none declared |
| approved_amount | Numeric(14, 2) |  | none declared |
| denied_amount | Numeric(14, 2) |  | none declared |
| patient_responsibility | Numeric(14, 2) |  | none declared |
| status | String(24) | NOT NULL | text("'DRAFT'") |
| version | Integer | NOT NULL | text('1') |
| insurer_reference | String(128) |  | none declared |
| decision_source | String(24) |  | none declared |
| decision_reason | Text |  | none declared |
| created_at | DateTime(timezone=True) | NOT NULL | func.now() |
| submitted_at | DateTime(timezone=True) |  | none declared |
| released_at | DateTime(timezone=True) |  | none declared |

Named indexes/constraints extracted: ck_claim_approved_amount, ck_claim_denied_amount, ck_claim_patient_responsibility, ck_claim_status, ck_claim_total_version, ix_claim_department_status, ix_claim_patient_created, uq_claim_create_request, uq_claim_invoice_policy.

#### insurance_claim_lines (InsuranceClaimLine)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| claim_id | Integer reference helper | FK: insurance_claims.id, NOT NULL, INDEX | none declared |
| charge_id | Integer reference helper | FK: billing_charges.id, NOT NULL, INDEX | none declared |
| id | Integer | PK | none declared |
| billed_amount | Numeric(14, 2) | NOT NULL | none declared |
| requested_amount | Numeric(14, 2) | NOT NULL | none declared |
| review_reference | String(128) | NOT NULL | none declared |

Named indexes/constraints extracted: ck_claim_line_amount, uq_claim_charge_once.

#### insurance_claim_line_amendments (InsuranceClaimLineAmendment)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| claim_id | Integer reference helper | FK: insurance_claims.id, NOT NULL, INDEX | none declared |
| charge_id | Integer reference helper | FK: billing_charges.id, NOT NULL, INDEX | none declared |
| actor_user_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| id | Integer | PK | none declared |
| claim_version | Integer | NOT NULL | none declared |
| from_amount | Numeric(14, 2) | NOT NULL | none declared |
| to_amount | Numeric(14, 2) | NOT NULL | none declared |
| from_review_reference | String(128) | NOT NULL | none declared |
| to_review_reference | String(128) | NOT NULL | none declared |
| reason | Text | NOT NULL | none declared |
| amended_at | DateTime(timezone=True) | NOT NULL | func.now() |

Named indexes/constraints extracted: ck_claim_amendment_amounts, uq_claim_line_amendment_version.

#### insurance_claim_events (InsuranceClaimEvent)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| claim_id | Integer reference helper | FK: insurance_claims.id, NOT NULL, INDEX | none declared |
| actor_user_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| id | Integer | PK | none declared |
| sequence | Integer | NOT NULL | none declared |
| action | String(32) | NOT NULL | none declared |
| from_status | String(24) |  | none declared |
| to_status | String(24) | NOT NULL | none declared |
| source | String(24) | NOT NULL | none declared |
| source_reference | String(128) |  | none declared |
| reason | Text |  | none declared |
| requested_total | Numeric(14, 2) | NOT NULL | none declared |
| approved_amount | Numeric(14, 2) |  | none declared |
| denied_amount | Numeric(14, 2) |  | none declared |
| insurer_reference | String(128) |  | none declared |
| occurred_at | DateTime(timezone=True) | NOT NULL | func.now() |

Named indexes/constraints extracted: uq_claim_event_sequence.

#### insurance_remittances (InsuranceRemittance)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| claim_id | Integer reference helper | FK: insurance_claims.id, NOT NULL, INDEX | none declared |
| billing_payment_id | Integer reference helper | FK: billing_payments.id, NOT NULL, INDEX | none declared |
| reconciled_by_user_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| id | Integer | PK | none declared |
| amount | Numeric(14, 2) | NOT NULL | none declared |
| source | String(24) | NOT NULL | text("'MANUAL_RECONCILIATION'") |
| source_reference | String(128) | NOT NULL | none declared |
| reconciled_at | DateTime(timezone=True) | NOT NULL | func.now() |

Named indexes/constraints extracted: ck_remittance_amount, ck_remittance_source, uq_insurer_remittance_payment.

### inventory_models.py

Source: [backend/src/inventory_models.py](../../backend/src/inventory_models.py).

#### inventory_locations (InventoryLocation)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| department_id | Integer reference helper | FK: departments.id, NOT NULL, INDEX | none declared |
| id | Integer | PK | none declared |
| code | String(40) | NOT NULL, UNIQUE | none declared |
| name | String(150) | NOT NULL | none declared |
| kind | String(24) | NOT NULL | none declared |
| is_active | Integer | NOT NULL | text('1') |

Named indexes/constraints extracted: ck_inventory_location_active, ck_inventory_location_kind.

#### inventory_staff_assignments (InventoryStaffAssignment)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| user_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| location_id | Integer reference helper | FK: inventory_locations.id, NOT NULL, INDEX | none declared |
| id | Integer | PK | none declared |
| assignment_role | String(24) | NOT NULL | none declared |
| is_active | Integer | NOT NULL | text('1') |

Named indexes/constraints extracted: ck_inventory_staff_active, ck_inventory_staff_role, uq_inventory_staff_location.

#### inventory_items (InventoryItem)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| created_by_user_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| id | Integer | PK | none declared |
| code | String(128) | NOT NULL, UNIQUE | none declared |
| name | String(255) | NOT NULL | none declared |
| category | String(24) | NOT NULL | none declared |
| unit | String(32) | NOT NULL | none declared |
| description | Text |  | none declared |
| reorder_level | Numeric(14, 3) | NOT NULL | text('0') |
| supplier_reference | String(128) |  | none declared |
| is_active | Integer | NOT NULL | text('1') |
| created_at | DateTime(timezone=True) | NOT NULL | func.now() |

Named indexes/constraints extracted: ck_inventory_item_active, ck_inventory_item_category, ck_inventory_item_reorder.

#### inventory_batches (InventoryBatch)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| item_id | Integer reference helper | FK: inventory_items.id, NOT NULL, INDEX | none declared |
| location_id | Integer reference helper | FK: inventory_locations.id, NOT NULL, INDEX | none declared |
| id | Integer | PK | none declared |
| lot_number | String(128) | NOT NULL | none declared |
| quantity_received | Numeric(14, 3) | NOT NULL | none declared |
| quantity_on_hand | Numeric(14, 3) | NOT NULL | none declared |
| quantity_reserved | Numeric(14, 3) | NOT NULL | text('0') |
| unit_cost | Numeric(14, 2) |  | none declared |
| currency | String(3) |  | none declared |
| manufactured_on | Date |  | none declared |
| expires_on | Date |  | none declared |
| supplier_reference | String(128) |  | none declared |
| receipt_reference | String(128) |  | none declared |
| status | String(24) | NOT NULL | text("'AVAILABLE'") |
| version | Integer | NOT NULL | text('1') |
| created_at | DateTime(timezone=True) | NOT NULL | func.now() |

Named indexes/constraints extracted: ck_inventory_batch_cost_currency, ck_inventory_batch_quantities, ck_inventory_batch_status, ck_inventory_batch_version, ix_inventory_batch_location_expiry, uq_inventory_batch_lot_location.

#### inventory_reservations (InventoryReservation)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| batch_id | Integer reference helper | FK: inventory_batches.id, NOT NULL, INDEX | none declared |
| created_by_user_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| id | Integer | PK | none declared |
| workflow_type | String(32) | NOT NULL | none declared |
| workflow_reference | String(128) | NOT NULL | none declared |
| quantity | Numeric(14, 3) | NOT NULL | none declared |
| status | String(16) | NOT NULL | text("'ACTIVE'") |
| created_at | DateTime(timezone=True) | NOT NULL | func.now() |
| closed_at | DateTime(timezone=True) |  | none declared |

Named indexes/constraints extracted: ck_inventory_reservation_state, uq_inventory_reservation_workflow.

#### inventory_movements (InventoryMovement)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| batch_id | Integer reference helper | FK: inventory_batches.id, NOT NULL, INDEX | none declared |
| item_id | Integer reference helper | FK: inventory_items.id, NOT NULL, INDEX | none declared |
| source_location_id | Integer reference helper | FK: inventory_locations.id, INDEX | none declared |
| destination_location_id | Integer reference helper | FK: inventory_locations.id, INDEX | none declared |
| actor_user_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| related_movement_id | Integer reference helper | FK: inventory_movements.id, INDEX | none declared |
| id | Integer | PK | none declared |
| movement_type | String(24) | NOT NULL | none declared |
| quantity | Numeric(14, 3) | NOT NULL | none declared |
| request_key | String(100) | NOT NULL, UNIQUE | none declared |
| reason | Text | NOT NULL | none declared |
| reference | String(128) | NOT NULL | none declared |
| resulting_version | Integer | NOT NULL | none declared |
| occurred_at | DateTime(timezone=True) | NOT NULL | func.now() |

Named indexes/constraints extracted: ck_inventory_movement_positive, ck_inventory_movement_type, ix_inventory_movement_batch_time.

#### inventory_discrepancies (InventoryDiscrepancy)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| batch_id | Integer reference helper | FK: inventory_batches.id, NOT NULL, INDEX | none declared |
| reported_by_user_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| reviewed_by_user_id | Integer reference helper | FK: users.id, INDEX | none declared |
| id | Integer | PK | none declared |
| expected_version | Integer | NOT NULL | none declared |
| counted_quantity | Numeric(14, 3) | NOT NULL | none declared |
| status | String(16) | NOT NULL | text("'OPEN'") |
| reason | Text | NOT NULL | none declared |
| review_reason | Text |  | none declared |
| reported_at | DateTime(timezone=True) | NOT NULL | func.now() |
| reviewed_at | DateTime(timezone=True) |  | none declared |

Named indexes/constraints extracted: ck_inventory_discrepancy_count, ck_inventory_discrepancy_status.

### nursing_models.py

Source: [backend/src/nursing_models.py](../../backend/src/nursing_models.py).

#### nursing_observations (NursingObservation)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| admission_id | Integer reference helper | FK: inpatient_admissions.id, NOT NULL, INDEX | none declared |
| patient_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| encounter_id | Integer reference helper | FK: encounters.id, NOT NULL, INDEX | none declared |
| previous_id | Integer reference helper | FK: nursing_observations.id, INDEX | none declared |
| recorded_by_user_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| id | Integer | PK | none declared |
| measured_at | DateTime(timezone=True) | NOT NULL | none declared |
| recorded_at | DateTime(timezone=True) | NOT NULL | func.now() |
| systolic_mmhg | Numeric(7, 2) |  | none declared |
| diastolic_mmhg | Numeric(7, 2) |  | none declared |
| pulse_bpm | Numeric(7, 2) |  | none declared |
| respiratory_rate_per_min | Numeric(7, 2) |  | none declared |
| temperature_c | Numeric(7, 2) |  | none declared |
| spo2_percent | Numeric(5, 2) |  | none declared |
| weight_kg | Numeric(7, 2) |  | none declared |
| height_cm | Numeric(7, 2) |  | none declared |
| correction_reason | Text |  | none declared |

Named indexes/constraints extracted: ck_nursing_observation_correction, ck_nursing_observation_measurement, ck_nursing_observation_spo2, ix_nursing_observation_admission_time.

#### nursing_notes (NursingNote)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| admission_id | Integer reference helper | FK: inpatient_admissions.id, NOT NULL, INDEX | none declared |
| patient_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| encounter_id | Integer reference helper | FK: encounters.id, NOT NULL, INDEX | none declared |
| author_user_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| id | Integer | PK | none declared |
| kind | String(16) | NOT NULL | none declared |
| content | Text | NOT NULL | none declared |
| created_at | DateTime(timezone=True) | NOT NULL | func.now() |

Named indexes/constraints extracted: ck_nursing_note_content, ck_nursing_note_kind.

#### nursing_care_plans (NursingCarePlan)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| admission_id | Integer reference helper | FK: inpatient_admissions.id, NOT NULL, INDEX | none declared |
| patient_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| encounter_id | Integer reference helper | FK: encounters.id, NOT NULL, INDEX | none declared |
| created_by_user_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| id | Integer | PK | none declared |
| goal | Text | NOT NULL | none declared |
| intervention | Text | NOT NULL | none declared |
| status | String(16) | NOT NULL | text("'DRAFT'") |
| version | Integer | NOT NULL | text('1') |
| created_at | DateTime(timezone=True) | NOT NULL | func.now() |
| finalized_at | DateTime(timezone=True) |  | none declared |

Named indexes/constraints extracted: ck_nursing_plan_content, ck_nursing_plan_status, ck_nursing_plan_version.

#### nursing_tasks (NursingTask)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| plan_id | Integer reference helper | FK: nursing_care_plans.id, NOT NULL, INDEX | none declared |
| admission_id | Integer reference helper | FK: inpatient_admissions.id, NOT NULL, INDEX | none declared |
| patient_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| encounter_id | Integer reference helper | FK: encounters.id, NOT NULL, INDEX | none declared |
| created_by_user_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| completed_by_user_id | Integer reference helper | FK: users.id, INDEX | none declared |
| id | Integer | PK | none declared |
| description | Text | NOT NULL | none declared |
| status | String(16) | NOT NULL | text("'PENDING'") |
| version | Integer | NOT NULL | text('1') |
| created_at | DateTime(timezone=True) | NOT NULL | func.now() |
| completed_at | DateTime(timezone=True) |  | none declared |

Named indexes/constraints extracted: ck_nursing_task_completion, ck_nursing_task_content, ck_nursing_task_status.

#### nursing_workflow_events (NursingWorkflowEvent)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| admission_id | Integer reference helper | FK: inpatient_admissions.id, NOT NULL, INDEX | none declared |
| patient_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| encounter_id | Integer reference helper | FK: encounters.id, NOT NULL, INDEX | none declared |
| plan_id | Integer reference helper | FK: nursing_care_plans.id, INDEX | none declared |
| task_id | Integer reference helper | FK: nursing_tasks.id, INDEX | none declared |
| actor_user_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| id | Integer | PK | none declared |
| sequence | Integer | NOT NULL | none declared |
| from_status | String(16) |  | none declared |
| to_status | String(16) | NOT NULL | none declared |
| reason | Text |  | none declared |
| created_at | DateTime(timezone=True) | NOT NULL | func.now() |

Named indexes/constraints extracted: ck_nursing_event_target, uq_nursing_plan_event, uq_nursing_task_event.

### workforce_models.py

Source: [backend/src/workforce_models.py](../../backend/src/workforce_models.py).

#### workforce_assignments (WorkforceAssignment)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| user_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| department_id | Integer reference helper | FK: departments.id, NOT NULL, INDEX | none declared |
| ward_id | Integer reference helper | FK: inpatient_wards.id, INDEX | none declared |
| location_id | Integer reference helper | FK: inventory_locations.id, INDEX | none declared |
| assigned_by_user_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| id | Integer | PK | none declared |
| source_module | String(24) | NOT NULL | none declared |
| source_assignment_id | Integer | NOT NULL | none declared |
| assignment_role | String(32) | NOT NULL | none declared |
| status | String(16) | NOT NULL | text("'ACTIVE'") |
| starts_at | DateTime(timezone=True) | NOT NULL | none declared |
| expires_at | DateTime(timezone=True) |  | none declared |
| version | Integer | NOT NULL | text('1') |
| reason | Text | NOT NULL | none declared |
| created_at | DateTime(timezone=True) | NOT NULL | func.now() |

Named indexes/constraints extracted: ck_workforce_assignment_dates, ck_workforce_assignment_source, ck_workforce_assignment_status, ck_workforce_assignment_version, ix_workforce_assignment_source, ix_workforce_assignment_staff, uq_workforce_active_source.

#### workforce_assignment_events (WorkforceAssignmentEvent)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| assignment_id | Integer reference helper | FK: workforce_assignments.id, NOT NULL, INDEX | none declared |
| actor_user_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| id | Integer | PK | none declared |
| version | Integer | NOT NULL | none declared |
| from_status | String(16) |  | none declared |
| to_status | String(16) | NOT NULL | none declared |
| reason | Text | NOT NULL | none declared |
| occurred_at | DateTime(timezone=True) | NOT NULL | func.now() |

Named indexes/constraints extracted: uq_workforce_assignment_event_version.

#### workforce_shifts (WorkforceShift)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| user_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| department_id | Integer reference helper | FK: departments.id, NOT NULL, INDEX | none declared |
| ward_id | Integer reference helper | FK: inpatient_wards.id, INDEX | none declared |
| created_by_user_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| id | Integer | PK | none declared |
| title | String(100) | NOT NULL | none declared |
| starts_at | DateTime(timezone=True) | NOT NULL | none declared |
| ends_at | DateTime(timezone=True) | NOT NULL | none declared |
| status | String(16) | NOT NULL | text("'SCHEDULED'") |
| version | Integer | NOT NULL | text('1') |
| change_reason | Text |  | none declared |
| created_at | DateTime(timezone=True) | NOT NULL | func.now() |

Named indexes/constraints extracted: ck_workforce_shift_status, ck_workforce_shift_times, ck_workforce_shift_version, ix_workforce_shift_staff_time.

#### workforce_shift_events (WorkforceShiftEvent)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| shift_id | Integer reference helper | FK: workforce_shifts.id, NOT NULL, INDEX | none declared |
| actor_user_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| id | Integer | PK | none declared |
| version | Integer | NOT NULL | none declared |
| action | String(16) | NOT NULL | none declared |
| reason | Text | NOT NULL | none declared |
| occurred_at | DateTime(timezone=True) | NOT NULL | func.now() |

Named indexes/constraints extracted: uq_workforce_shift_event_version.

#### workforce_attendance (WorkforceAttendance)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| shift_id | Integer reference helper | FK: workforce_shifts.id, NOT NULL, INDEX | none declared |
| user_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| id | Integer | PK | none declared |
| clocked_in_at | DateTime(timezone=True) | NOT NULL | none declared |
| clocked_out_at | DateTime(timezone=True) |  | none declared |
| version | Integer | NOT NULL | text('1') |

Named indexes/constraints extracted: ck_workforce_attendance_times, ck_workforce_attendance_version, uq_workforce_attendance_shift_staff.

#### workforce_attendance_events (WorkforceAttendanceEvent)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| attendance_id | Integer reference helper | FK: workforce_attendance.id, NOT NULL, INDEX | none declared |
| actor_user_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| id | Integer | PK | none declared |
| sequence | Integer | NOT NULL | none declared |
| action | String(20) | NOT NULL | none declared |
| recorded_at | DateTime(timezone=True) | NOT NULL | func.now() |
| effective_at | DateTime(timezone=True) | NOT NULL | none declared |
| reason | Text |  | none declared |

Named indexes/constraints extracted: uq_workforce_attendance_event_seq.

#### workforce_correction_requests (WorkforceCorrectionRequest)

| Column | Declared type | Flags | Default |
|---|---|---|---|
| attendance_id | Integer reference helper | FK: workforce_attendance.id, NOT NULL, INDEX | none declared |
| requested_by_user_id | Integer reference helper | FK: users.id, NOT NULL, INDEX | none declared |
| reviewed_by_user_id | Integer reference helper | FK: users.id, INDEX | none declared |
| id | Integer | PK | none declared |
| proposed_clock_out_at | DateTime(timezone=True) | NOT NULL | none declared |
| reason | Text | NOT NULL | none declared |
| status | String(16) | NOT NULL | text("'PENDING'") |
| reviewed_at | DateTime(timezone=True) |  | none declared |
| review_reason | Text |  | none declared |
| created_at | DateTime(timezone=True) | NOT NULL | func.now() |

Named indexes/constraints extracted: ck_workforce_correction_status, uq_workforce_pending_correction.

## Explicit foreign keys

| Table | Column | Target |
|---|---|---|
| billing_adjustments | decided_by_user_id | users.id |
| billing_adjustments | invoice_id | billing_invoices.id |
| billing_adjustments | requested_by_user_id | users.id |
| billing_charges | created_by_user_id | users.id |
| billing_charges | invoice_id | billing_invoices.id |
| billing_charges | tariff_id | billing_tariffs.id |
| billing_events | actor_user_id | users.id |
| billing_events | invoice_id | billing_invoices.id |
| billing_invoices | admission_id | inpatient_admissions.id |
| billing_invoices | appointment_id | appointments.id |
| billing_invoices | created_by_user_id | users.id |
| billing_invoices | department_id | departments.id |
| billing_invoices | encounter_id | encounters.id |
| billing_invoices | patient_id | users.id |
| billing_payments | invoice_id | billing_invoices.id |
| billing_payments | recorded_by_user_id | users.id |
| billing_payments | reversed_by_user_id | users.id |
| billing_refund_requests | invoice_id | billing_invoices.id |
| billing_refund_requests | payment_id | billing_payments.id |
| billing_refund_requests | requested_by_user_id | users.id |
| billing_staff_assignments | department_id | departments.id |
| billing_staff_assignments | user_id | users.id |
| billing_tariffs | approved_by_user_id | users.id |
| billing_tariffs | department_id | departments.id |
| inpatient_admissions | patient_id | users.id |
| inpatient_admissions | requested_by_user_id | users.id |
| inpatient_admissions | source_encounter_id | encounters.id |
| inpatient_admissions | ward_id | inpatient_wards.id |
| inpatient_bed_assignments | admission_id | inpatient_admissions.id |
| inpatient_bed_assignments | assigned_by_user_id | users.id |
| inpatient_bed_assignments | bed_id | inpatient_beds.id |
| inpatient_bed_assignments | released_by_user_id | users.id |
| inpatient_bed_events | actor_user_id | users.id |
| inpatient_bed_events | admission_id | inpatient_admissions.id |
| inpatient_bed_events | bed_id | inpatient_beds.id |
| inpatient_bed_reservations | admission_id | inpatient_admissions.id |
| inpatient_bed_reservations | bed_id | inpatient_beds.id |
| inpatient_bed_reservations | released_by_user_id | users.id |
| inpatient_bed_reservations | reserved_by_user_id | users.id |
| inpatient_beds | room_id | inpatient_rooms.id |
| inpatient_events | actor_user_id | users.id |
| inpatient_events | admission_id | inpatient_admissions.id |
| inpatient_events | from_bed_id | inpatient_beds.id |
| inpatient_events | from_ward_id | inpatient_wards.id |
| inpatient_events | to_bed_id | inpatient_beds.id |
| inpatient_events | to_ward_id | inpatient_wards.id |
| inpatient_rooms | ward_id | inpatient_wards.id |
| inpatient_staff_assignments | user_id | users.id |
| inpatient_staff_assignments | ward_id | inpatient_wards.id |
| inpatient_wards | department_id | departments.id |
| insurance_claim_events | actor_user_id | users.id |
| insurance_claim_events | claim_id | insurance_claims.id |
| insurance_claim_line_amendments | actor_user_id | users.id |
| insurance_claim_line_amendments | charge_id | billing_charges.id |
| insurance_claim_line_amendments | claim_id | insurance_claims.id |
| insurance_claim_lines | charge_id | billing_charges.id |
| insurance_claim_lines | claim_id | insurance_claims.id |
| insurance_claims | created_by_user_id | users.id |
| insurance_claims | department_id | departments.id |
| insurance_claims | encounter_id | encounters.id |
| insurance_claims | invoice_id | billing_invoices.id |
| insurance_claims | patient_id | users.id |
| insurance_claims | policy_id | insurance_policies.id |
| insurance_eligibility_checks | checked_by_user_id | users.id |
| insurance_eligibility_checks | policy_id | insurance_policies.id |
| insurance_policies | created_by_user_id | users.id |
| insurance_policies | department_id | departments.id |
| insurance_policies | last_checked_by_user_id | users.id |
| insurance_policies | patient_id | users.id |
| insurance_policy_events | actor_user_id | users.id |
| insurance_policy_events | policy_id | insurance_policies.id |
| insurance_remittances | billing_payment_id | billing_payments.id |
| insurance_remittances | claim_id | insurance_claims.id |
| insurance_remittances | reconciled_by_user_id | users.id |
| inventory_batches | item_id | inventory_items.id |
| inventory_batches | location_id | inventory_locations.id |
| inventory_discrepancies | batch_id | inventory_batches.id |
| inventory_discrepancies | reported_by_user_id | users.id |
| inventory_discrepancies | reviewed_by_user_id | users.id |
| inventory_items | created_by_user_id | users.id |
| inventory_locations | department_id | departments.id |
| inventory_movements | actor_user_id | users.id |
| inventory_movements | batch_id | inventory_batches.id |
| inventory_movements | destination_location_id | inventory_locations.id |
| inventory_movements | item_id | inventory_items.id |
| inventory_movements | related_movement_id | inventory_movements.id |
| inventory_movements | source_location_id | inventory_locations.id |
| inventory_reservations | batch_id | inventory_batches.id |
| inventory_reservations | created_by_user_id | users.id |
| inventory_staff_assignments | location_id | inventory_locations.id |
| inventory_staff_assignments | user_id | users.id |
| nursing_care_plans | admission_id | inpatient_admissions.id |
| nursing_care_plans | created_by_user_id | users.id |
| nursing_care_plans | encounter_id | encounters.id |
| nursing_care_plans | patient_id | users.id |
| nursing_notes | admission_id | inpatient_admissions.id |
| nursing_notes | author_user_id | users.id |
| nursing_notes | encounter_id | encounters.id |
| nursing_notes | patient_id | users.id |
| nursing_observations | admission_id | inpatient_admissions.id |
| nursing_observations | encounter_id | encounters.id |
| nursing_observations | patient_id | users.id |
| nursing_observations | previous_id | nursing_observations.id |
| nursing_observations | recorded_by_user_id | users.id |
| nursing_tasks | admission_id | inpatient_admissions.id |
| nursing_tasks | completed_by_user_id | users.id |
| nursing_tasks | created_by_user_id | users.id |
| nursing_tasks | encounter_id | encounters.id |
| nursing_tasks | patient_id | users.id |
| nursing_tasks | plan_id | nursing_care_plans.id |
| nursing_workflow_events | actor_user_id | users.id |
| nursing_workflow_events | admission_id | inpatient_admissions.id |
| nursing_workflow_events | encounter_id | encounters.id |
| nursing_workflow_events | patient_id | users.id |
| nursing_workflow_events | plan_id | nursing_care_plans.id |
| nursing_workflow_events | task_id | nursing_tasks.id |
| workforce_assignment_events | actor_user_id | users.id |
| workforce_assignment_events | assignment_id | workforce_assignments.id |
| workforce_assignments | assigned_by_user_id | users.id |
| workforce_assignments | department_id | departments.id |
| workforce_assignments | location_id | inventory_locations.id |
| workforce_assignments | user_id | users.id |
| workforce_assignments | ward_id | inpatient_wards.id |
| workforce_attendance | shift_id | workforce_shifts.id |
| workforce_attendance | user_id | users.id |
| workforce_attendance_events | actor_user_id | users.id |
| workforce_attendance_events | attendance_id | workforce_attendance.id |
| workforce_correction_requests | attendance_id | workforce_attendance.id |
| workforce_correction_requests | requested_by_user_id | users.id |
| workforce_correction_requests | reviewed_by_user_id | users.id |
| workforce_shift_events | actor_user_id | users.id |
| workforce_shift_events | shift_id | workforce_shifts.id |
| workforce_shifts | created_by_user_id | users.id |
| workforce_shifts | department_id | departments.id |
| workforce_shifts | user_id | users.id |
| workforce_shifts | ward_id | inpatient_wards.id |
| ai_analyses | report_id | medical_reports.id |
| appointments | department_id | departments.id |
| appointments | doctor_id | doctors.id |
| appointments | patient_id | users.id |
| audit_logs | user_id | users.id |
| cbc_reports | user_id | users.id |
| chat_conversations | user_id | users.id |
| chat_messages | conversation_id | chat_conversations.id |
| clinical_ai_analyses | conversation_id | clinical_conversations.id |
| clinical_ai_analyses | message_id | clinical_messages.id |
| clinical_alerts | acknowledged_by_user_id | users.id |
| clinical_alerts | assigned_doctor_id | doctors.id |
| clinical_alerts | conversation_id | clinical_conversations.id |
| clinical_alerts | department_id | departments.id |
| clinical_assignments | assigned_by_user_id | users.id |
| clinical_assignments | conversation_id | clinical_conversations.id |
| clinical_assignments | department_id | departments.id |
| clinical_assignments | doctor_id | doctors.id |
| clinical_conversations | assigned_doctor_id | doctors.id |
| clinical_conversations | department_id | departments.id |
| clinical_conversations | patient_id | users.id |
| clinical_events | actor_user_id | users.id |
| clinical_events | conversation_id | clinical_conversations.id |
| clinical_messages | conversation_id | clinical_conversations.id |
| clinical_messages | sender_user_id | users.id |
| clinical_order_events | actor_doctor_id | doctors.id |
| clinical_order_events | actor_user_id | users.id |
| clinical_order_events | order_id | clinical_orders.id |
| clinical_orders | destination_department_id | departments.id |
| clinical_orders | encounter_id | encounters.id |
| clinical_orders | patient_id | users.id |
| clinical_orders | requested_by_doctor_id | doctors.id |
| clinical_orders | requested_by_user_id | users.id |
| clinical_routing_rules | department_id | departments.id |
| doctor_department_memberships | department_id | departments.id |
| doctor_department_memberships | doctor_id | doctors.id |
| doctor_reviews | doctor_id | doctors.id |
| doctor_reviews | report_id | medical_reports.id |
| doctors | department_id | departments.id |
| doctors | user_id | users.id |
| emergency_requests | assigned_doctor_id | doctors.id |
| emergency_requests | patient_id | users.id |
| encounter_allergy_reviews | encounter_id | encounters.id |
| encounter_allergy_reviews | reviewed_by_doctor_id | doctors.id |
| encounter_allergy_reviews | reviewed_by_user_id | users.id |
| encounter_diagnoses | encounter_id | encounters.id |
| encounter_diagnoses | previous_id | encounter_diagnoses.id |
| encounter_diagnoses | recorded_by_doctor_id | doctors.id |
| encounter_diagnoses | recorded_by_user_id | users.id |
| encounter_notes | author_doctor_id | doctors.id |
| encounter_notes | author_user_id | users.id |
| encounter_notes | encounter_id | encounters.id |
| encounter_notes | previous_id | encounter_notes.id |
| encounter_vitals | encounter_id | encounters.id |
| encounter_vitals | previous_id | encounter_vitals.id |
| encounter_vitals | recorded_by_doctor_id | doctors.id |
| encounter_vitals | recorded_by_user_id | users.id |
| encounters | appointment_id | appointments.id |
| encounters | created_by_user_id | users.id |
| encounters | department_id | departments.id |
| encounters | doctor_id | doctors.id |
| encounters | patient_id | users.id |
| heart_reports | user_id | users.id |
| hypertension_reports | user_id | users.id |
| imaging_order_details | order_id | clinical_orders.id |
| imaging_studies | acquired_by_user_id | users.id |
| imaging_studies | encounter_id | encounters.id |
| imaging_studies | order_id | clinical_orders.id |
| imaging_studies | patient_id | users.id |
| imaging_studies | workflow_id | radiology_workflows.id |
| laboratory_order_workflows | laboratory_department_id | departments.id |
| laboratory_order_workflows | order_id | clinical_orders.id |
| laboratory_result_events | actor_user_id | users.id |
| laboratory_result_events | result_revision_id | laboratory_result_revisions.id |
| laboratory_result_revisions | entered_by_user_id | users.id |
| laboratory_result_revisions | finalized_by_user_id | users.id |
| laboratory_result_revisions | order_id | clinical_orders.id |
| laboratory_result_revisions | previous_revision_id | laboratory_result_revisions.id |
| laboratory_result_revisions | specimen_id | laboratory_specimens.id |
| laboratory_result_revisions | verified_by_user_id | users.id |
| laboratory_result_revisions | workflow_id | laboratory_order_workflows.id |
| laboratory_specimen_events | actor_user_id | users.id |
| laboratory_specimen_events | specimen_id | laboratory_specimens.id |
| laboratory_specimens | collected_by_user_id | users.id |
| laboratory_specimens | encounter_id | encounters.id |
| laboratory_specimens | order_id | clinical_orders.id |
| laboratory_specimens | patient_id | users.id |
| laboratory_specimens | received_by_user_id | users.id |
| laboratory_specimens | workflow_id | laboratory_order_workflows.id |
| laboratory_staff_assignments | department_id | departments.id |
| laboratory_staff_assignments | user_id | users.id |
| laboratory_workflow_events | actor_assignment_id | laboratory_staff_assignments.id |
| laboratory_workflow_events | actor_user_id | users.id |
| laboratory_workflow_events | workflow_id | laboratory_order_workflows.id |
| medical_records | patient_id | users.id |
| medical_reports | department_id | departments.id |
| medical_reports | doctor_id | doctors.id |
| medical_reports | patient_id | users.id |
| medical_review_revisions | author_doctor_id | doctors.id |
| medical_review_revisions | author_user_id | users.id |
| medical_review_revisions | original_review_id | doctor_reviews.id |
| medical_review_revisions | previous_revision_id | medical_review_revisions.id |
| medical_review_revisions | report_id | medical_reports.id |
| medication_order_details | allergy_review_id | encounter_allergy_reviews.id |
| medication_order_details | order_id | clinical_orders.id |
| notifications | user_id | users.id |
| patient_allergies | patient_id | users.id |
| patient_allergies | previous_id | patient_allergies.id |
| patient_allergies | recorded_by_doctor_id | doctors.id |
| patient_allergies | recorded_by_user_id | users.id |
| patient_allergies | source_encounter_id | encounters.id |
| patient_doctor_messages | appointment_id | appointments.id |
| patient_doctor_messages | doctor_id | doctors.id |
| patient_doctor_messages | patient_id | users.id |
| patient_doctor_messages | sender_id | users.id |
| patient_reports | user_id | users.id |
| pharmacy_dispense_events | actor_assignment_id | pharmacy_staff_assignments.id |
| pharmacy_dispense_events | actor_user_id | users.id |
| pharmacy_dispense_events | workflow_id | pharmacy_dispense_workflows.id |
| pharmacy_dispense_records | dispensed_by_user_id | users.id |
| pharmacy_dispense_records | event_id | pharmacy_dispense_events.id |
| pharmacy_dispense_records | workflow_id | pharmacy_dispense_workflows.id |
| pharmacy_dispense_workflows | order_id | clinical_orders.id |
| pharmacy_dispense_workflows | pharmacy_department_id | departments.id |
| pharmacy_staff_assignments | department_id | departments.id |
| pharmacy_staff_assignments | user_id | users.id |
| radiology_report_events | actor_user_id | users.id |
| radiology_report_events | report_revision_id | radiology_report_revisions.id |
| radiology_report_revisions | authored_by_user_id | users.id |
| radiology_report_revisions | finalized_by_user_id | users.id |
| radiology_report_revisions | order_id | clinical_orders.id |
| radiology_report_revisions | previous_revision_id | radiology_report_revisions.id |
| radiology_report_revisions | study_id | imaging_studies.id |
| radiology_report_revisions | verified_by_user_id | users.id |
| radiology_report_revisions | workflow_id | radiology_workflows.id |
| radiology_staff_assignments | department_id | departments.id |
| radiology_staff_assignments | user_id | users.id |
| radiology_workflow_events | actor_assignment_id | radiology_staff_assignments.id |
| radiology_workflow_events | actor_user_id | users.id |
| radiology_workflow_events | workflow_id | radiology_workflows.id |
| radiology_workflows | department_id | departments.id |
| radiology_workflows | order_id | clinical_orders.id |
| report_extractions | report_id | medical_reports.id |
| report_review_requests | doctor_id | doctors.id |
| report_review_requests | patient_id | users.id |
| report_review_requests | report_id | medical_reports.id |

Inventory: 103 source table declarations and 146 explicit ForeignKey/helper reference edges (including ref helper). Check migrations for triggers, generated IDs, constraints, indexes and privileges that model extraction may omit. No database was contacted.

DB-002B.4 (2026-12-03): The installed application schema is still unverified in this stage. Fresh bootstrap source review found its empty-target guard rejects the approved protected `db002_identity` infrastructure schema/function before model DDL or Alembic stamping. No bootstrap was run. DB-001 historical migration/deployed schema verification remains NOT_VERIFIED.

DB-002B.4 (2026-12-03): The installed application schema is still unverified in this stage. Fresh bootstrap source review found its empty-target guard rejects the approved protected `db002_identity` infrastructure schema/function before model DDL or Alembic stamping. No bootstrap was run. DB-001 historical migration/deployed schema verification remains NOT_VERIFIED.

DB-002B.4 correction (2026-12-03): Bootstrap guard now recognizes only the verified protected identity infrastructure under DB-002 opt-in. Installed application schema remains unverified because the approved cluster was stopped; no bootstrap or Alembic stamp occurred. Historical migration/deployed schema proof remains NOT_VERIFIED.

DB-002B.4 correction (2026-12-03): Bootstrap guard now recognizes only the verified protected identity infrastructure under DB-002 opt-in. Installed application schema remains unverified because the approved cluster was stopped; no bootstrap or Alembic stamp occurred. Historical migration/deployed schema proof remains NOT_VERIFIED.

DB-002B.4 recovery/bootstrap (2026-12-03): Fresh process tree mapped all ten existing postgres.exe processes to Windows service postgresql-x64-18 at C:/Program Files/PostgreSQL/18/data, listening only on 5432; disposable PID 16988 absent and 15432 free. Verified offline backup D:/MediNexus-TestDB/db002/recovery-backups/db002-pre-recovery-20261203-094314 (1,278 files, 27 directories, 67,141,408 bytes; SHA-256, sizes, ACLs and system ID match). First /COPYALL attempt failed for lack of audit privilege; corrected /COPY:DATS copy passed. Standard pg_ctl startup succeeded without PID removal; WAL recovery completed and server ready. Exact live ID/path/role/ACL/empty preflight and owner-bound bootstrap guard passed. One bootstrap created current schema and stamped c0d1e2f3a4b5. Read-only verification: 103/103 model tables, 1,068/1,068 columns, 103 PK tables, 282 FKs, 64 unique and 171 check constraints, 476 indexes, three public functions, four triggers, zero rows across 103 application tables. Appointment slot check and partial unique doctor/start index verified. Test role read-only harness snapshot passed; full DML on 104 public tables and USAGE/SELECT on 104 sequences; no schema CREATE. DB-002 IN_PROGRESS pending separate persisted test authorization; DB-001 historical migration/deployed schema and QA-009 NOT_VERIFIED.

DB-002B.4 recovery/bootstrap (2026-12-03): Fresh process tree mapped all ten existing postgres.exe processes to Windows service postgresql-x64-18 at C:/Program Files/PostgreSQL/18/data, listening only on 5432; disposable PID 16988 absent and 15432 free. Verified offline backup D:/MediNexus-TestDB/db002/recovery-backups/db002-pre-recovery-20261203-094314 (1,278 files, 27 directories, 67,141,408 bytes; SHA-256, sizes, ACLs and system ID match). First /COPYALL attempt failed for lack of audit privilege; corrected /COPY:DATS copy passed. Standard pg_ctl startup succeeded without PID removal; WAL recovery completed and server ready. Exact live ID/path/role/ACL/empty preflight and owner-bound bootstrap guard passed. One bootstrap created current schema and stamped c0d1e2f3a4b5. Read-only verification: 103/103 model tables, 1,068/1,068 columns, 103 PK tables, 282 FKs, 64 unique and 171 check constraints, 476 indexes, three public functions, four triggers, zero rows across 103 application tables. Appointment slot check and partial unique doctor/start index verified. Test role read-only harness snapshot passed; full DML on 104 public tables and USAGE/SELECT on 104 sequences; no schema CREATE. DB-002 IN_PROGRESS pending separate persisted test authorization; DB-001 historical migration/deployed schema and QA-009 NOT_VERIFIED.
