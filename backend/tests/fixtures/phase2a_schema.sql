-- Frozen Phase 2A model schema. Synthetic isolated test setup only.
CREATE TYPE user_role_enum AS ENUM ('user', 'admin', 'patient', 'doctor', 'department_admin', 'hospital_admin', 'emergency_doctor');

CREATE TYPE doctor_status_enum AS ENUM ('Active', 'OnLeave', 'Inactive');

CREATE TYPE appointment_status_enum AS ENUM ('REQUESTED', 'CONFIRMED', 'REJECTED', 'CANCELLED', 'COMPLETED', 'NO_SHOW');

CREATE TYPE report_source_enum AS ENUM ('hospital', 'existing_upload');

CREATE TYPE medical_report_status_enum AS ENUM ('UPLOADED', 'OCR_EXTRACTED', 'VALIDATED', 'AI_PRE_ANALYZED', 'DOCTOR_REVIEWED', 'FINALIZED');

CREATE TYPE extraction_validation_status_enum AS ENUM ('VALID', 'NEEDS_REVIEW', 'FAILED');

CREATE TYPE ai_risk_level_enum AS ENUM ('LOW', 'MODERATE', 'HIGH', 'CRITICAL');

CREATE TYPE review_status_enum AS ENUM ('APPROVED', 'MODIFIED', 'REJECTED');

CREATE TYPE emergency_severity_enum AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

CREATE TYPE emergency_status_enum AS ENUM ('REQUESTED', 'ACKNOWLEDGED', 'ASSIGNED', 'IN_REVIEW', 'IN_TREATMENT', 'RESOLVED', 'CANCELLED');

CREATE TYPE verification_target_enum AS ENUM ('email', 'mobile');

CREATE TYPE model_status_enum AS ENUM ('Active', 'Training', 'Deprecated', 'Idle');

CREATE TYPE chat_sender_enum AS ENUM ('user', 'assistant');

CREATE TYPE clinical_conversation_status_enum AS ENUM ('OPEN', 'AWAITING_DOCTOR', 'DOCTOR_RESPONDED', 'ESCALATED', 'RESOLVED');

CREATE TYPE clinical_urgency_enum AS ENUM ('NORMAL', 'LOW_PRIORITY', 'MODERATE', 'HIGH_PRIORITY', 'EMERGENCY_REVIEW');

CREATE TYPE escalation_status_enum AS ENUM ('NONE', 'PENDING_ACK', 'ACKNOWLEDGED', 'RESOLVED');

CREATE TYPE clinical_sender_type_enum AS ENUM ('patient', 'doctor', 'assistant', 'system');

CREATE TYPE clinical_alert_status_enum AS ENUM ('TRIGGERED', 'ACKNOWLEDGED', 'RESOLVED', 'DISMISSED');

CREATE TYPE doctor_dept_role_enum AS ENUM ('MEMBER', 'RESPONDER', 'LEAD');

CREATE TYPE report_review_request_status_enum AS ENUM ('PENDING', 'IN_REVIEW', 'COMPLETED', 'CANCELLED');

CREATE TABLE users (
	id SERIAL NOT NULL,
	email VARCHAR(255),
	mobile_no VARCHAR(20),
	blood_group VARCHAR(5),
	password_hash VARCHAR(255),
	full_name VARCHAR(255) NOT NULL,
	mrn VARCHAR(32),
	date_of_birth DATE,
	role user_role_enum,
	email_verified INTEGER,
	mobile_verified INTEGER,
	profile_data JSON DEFAULT '{}'::jsonb,
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
	updated_at TIMESTAMP WITH TIME ZONE,
	PRIMARY KEY (id),
	CONSTRAINT ck_users_credentialed_accounts_have_contacts CHECK (password_hash IS NULL OR (email IS NOT NULL AND mobile_no IS NOT NULL))
);

CREATE UNIQUE INDEX uq_users_credentialed_mobile_normalized ON users (regexp_replace(mobile_no, '[^0-9]', '', 'g')) WHERE password_hash IS NOT NULL AND mobile_no IS NOT NULL;

CREATE UNIQUE INDEX uq_users_mrn ON users (mrn);

CREATE UNIQUE INDEX uq_users_credentialed_email_normalized ON users (lower(btrim(email))) WHERE password_hash IS NOT NULL AND email IS NOT NULL;

CREATE TABLE departments (
	id SERIAL NOT NULL,
	name VARCHAR(100) NOT NULL,
	code VARCHAR(32) NOT NULL,
	description TEXT,
	head_doctor_id INTEGER,
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
	PRIMARY KEY (id),
	UNIQUE (name),
	UNIQUE (code)
);

CREATE TABLE verification_codes (
	id SERIAL NOT NULL,
	target_type verification_target_enum NOT NULL,
	target_value VARCHAR(255) NOT NULL,
	code VARCHAR(6) NOT NULL,
	is_verified INTEGER,
	expires_at TIMESTAMP WITHOUT TIME ZONE NOT NULL,
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
	PRIMARY KEY (id)
);

CREATE TABLE model_registry (
	id SERIAL NOT NULL,
	model_name VARCHAR(64) NOT NULL,
	version VARCHAR(32) NOT NULL,
	algorithm VARCHAR(64) NOT NULL,
	accuracy FLOAT,
	precision FLOAT,
	recall FLOAT,
	f1_score FLOAT,
	auc_roc FLOAT,
	status model_status_enum,
	inference_count INTEGER,
	last_trained TIMESTAMP WITH TIME ZONE DEFAULT now(),
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
	PRIMARY KEY (id),
	UNIQUE (model_name)
);

CREATE TABLE password_reset_otp (
	id SERIAL NOT NULL,
	email VARCHAR(255) NOT NULL,
	otp VARCHAR(255) NOT NULL,
	attempts INTEGER NOT NULL,
	verified BOOLEAN NOT NULL,
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
	expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
	ip_address VARCHAR(45),
	user_agent VARCHAR(255),
	PRIMARY KEY (id)
);

CREATE INDEX ix_password_reset_otp_email ON password_reset_otp (email);

CREATE TABLE doctors (
	id SERIAL NOT NULL,
	user_id INTEGER NOT NULL,
	department_id INTEGER,
	specialization VARCHAR(150) NOT NULL,
	qualification VARCHAR(150) NOT NULL,
	license_number VARCHAR(64),
	experience_years INTEGER,
	availability JSON,
	status doctor_status_enum,
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
	PRIMARY KEY (id),
	UNIQUE (user_id),
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE,
	FOREIGN KEY(department_id) REFERENCES departments (id) ON DELETE SET NULL
);

CREATE TABLE medical_records (
	id SERIAL NOT NULL,
	patient_id INTEGER NOT NULL,
	summary TEXT,
	medical_history_json JSON,
	allergies TEXT,
	current_medications TEXT,
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
	updated_at TIMESTAMP WITH TIME ZONE,
	PRIMARY KEY (id),
	FOREIGN KEY(patient_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE TABLE notifications (
	id SERIAL NOT NULL,
	user_id INTEGER NOT NULL,
	title VARCHAR(255) NOT NULL,
	message TEXT NOT NULL,
	type VARCHAR(64),
	is_read BOOLEAN,
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
	PRIMARY KEY (id),
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE TABLE patient_reports (
	id SERIAL NOT NULL,
	user_id INTEGER,
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
	glucose FLOAT(2),
	blood_pressure FLOAT(2),
	skin_thickness FLOAT(2),
	insulin FLOAT(2),
	bmi FLOAT(2),
	diabetes_pedigree_function FLOAT(4),
	age INTEGER,
	diabetes_prediction VARCHAR(64),
	hypertension_prediction VARCHAR(64),
	heart_disease_prediction VARCHAR(64),
	risk_level VARCHAR(64),
	probability FLOAT,
	abnormal_count INTEGER,
	abnormal_json JSON,
	conditions_json JSON,
	specialists_json JSON,
	source VARCHAR(32),
	PRIMARY KEY (id),
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE SET NULL
);

CREATE TABLE cbc_reports (
	id SERIAL NOT NULL,
	user_id INTEGER,
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
	cbc_json JSON,
	interpretation_json JSON,
	probability FLOAT,
	source VARCHAR(32),
	PRIMARY KEY (id),
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE SET NULL
);

CREATE TABLE heart_reports (
	id SERIAL NOT NULL,
	user_id INTEGER,
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
	age INTEGER,
	sex INTEGER,
	cp INTEGER,
	trestbps INTEGER,
	chol INTEGER,
	fbs INTEGER,
	restecg INTEGER,
	thalach INTEGER,
	exang INTEGER,
	oldpeak FLOAT,
	slope INTEGER,
	ca INTEGER,
	thal INTEGER,
	prediction VARCHAR(64),
	probability FLOAT,
	PRIMARY KEY (id),
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE SET NULL
);

CREATE TABLE hypertension_reports (
	id SERIAL NOT NULL,
	user_id INTEGER,
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
	age INTEGER,
	sex INTEGER,
	bmi FLOAT,
	heart_rate INTEGER,
	activity_level INTEGER,
	smoker INTEGER,
	family_history INTEGER,
	prediction VARCHAR(64),
	probability FLOAT,
	PRIMARY KEY (id),
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE SET NULL
);

CREATE TABLE audit_logs (
	id SERIAL NOT NULL,
	user_id INTEGER,
	action VARCHAR(255) NOT NULL,
	details JSON,
	ip_address VARCHAR(45),
	status VARCHAR(32),
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
	PRIMARY KEY (id),
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE SET NULL
);

CREATE TABLE chat_conversations (
	id SERIAL NOT NULL,
	user_id INTEGER NOT NULL,
	title VARCHAR(255),
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
	PRIMARY KEY (id),
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE TABLE clinical_routing_rules (
	id SERIAL NOT NULL,
	category_or_indicator VARCHAR(100) NOT NULL,
	department_id INTEGER NOT NULL,
	priority clinical_urgency_enum,
	is_enabled BOOLEAN,
	version VARCHAR(32),
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
	PRIMARY KEY (id),
	FOREIGN KEY(department_id) REFERENCES departments (id) ON DELETE CASCADE
);

CREATE INDEX ix_clinical_routing_rules_is_enabled ON clinical_routing_rules (is_enabled);

CREATE INDEX ix_clinical_routing_rules_category_or_indicator ON clinical_routing_rules (category_or_indicator);

CREATE INDEX ix_clinical_routing_rules_department_id ON clinical_routing_rules (department_id);

CREATE TABLE appointments (
	id SERIAL NOT NULL,
	patient_id INTEGER NOT NULL,
	doctor_id INTEGER NOT NULL,
	department_id INTEGER,
	appointment_date TIMESTAMP WITHOUT TIME ZONE NOT NULL,
	time_slot VARCHAR(32),
	status appointment_status_enum,
	reason TEXT,
	notes TEXT,
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
	PRIMARY KEY (id),
	FOREIGN KEY(patient_id) REFERENCES users (id) ON DELETE CASCADE,
	FOREIGN KEY(doctor_id) REFERENCES doctors (id) ON DELETE CASCADE,
	FOREIGN KEY(department_id) REFERENCES departments (id) ON DELETE SET NULL
);

CREATE TABLE medical_reports (
	id SERIAL NOT NULL,
	patient_id INTEGER NOT NULL,
	doctor_id INTEGER,
	department_id INTEGER,
	report_source report_source_enum,
	report_title VARCHAR(255) NOT NULL,
	report_type VARCHAR(100),
	report_date TIMESTAMP WITHOUT TIME ZONE DEFAULT now(),
	status medical_report_status_enum,
	original_filename VARCHAR(255),
	file_path VARCHAR(500),
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
	PRIMARY KEY (id),
	FOREIGN KEY(patient_id) REFERENCES users (id) ON DELETE CASCADE,
	FOREIGN KEY(doctor_id) REFERENCES doctors (id) ON DELETE SET NULL,
	FOREIGN KEY(department_id) REFERENCES departments (id) ON DELETE SET NULL
);

CREATE TABLE emergency_requests (
	id SERIAL NOT NULL,
	patient_id INTEGER NOT NULL,
	severity emergency_severity_enum,
	status emergency_status_enum,
	symptoms TEXT,
	location VARCHAR(255),
	contact_phone VARCHAR(32),
	assigned_doctor_id INTEGER,
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
	resolved_at TIMESTAMP WITHOUT TIME ZONE,
	PRIMARY KEY (id),
	FOREIGN KEY(patient_id) REFERENCES users (id) ON DELETE CASCADE,
	FOREIGN KEY(assigned_doctor_id) REFERENCES doctors (id) ON DELETE SET NULL
);

CREATE TABLE chat_messages (
	id SERIAL NOT NULL,
	conversation_id INTEGER NOT NULL,
	sender chat_sender_enum NOT NULL,
	message TEXT NOT NULL,
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
	PRIMARY KEY (id),
	FOREIGN KEY(conversation_id) REFERENCES chat_conversations (id) ON DELETE CASCADE
);

CREATE TABLE clinical_conversations (
	id SERIAL NOT NULL,
	patient_id INTEGER NOT NULL,
	title VARCHAR(255),
	status clinical_conversation_status_enum,
	urgency clinical_urgency_enum,
	department_id INTEGER,
	assigned_doctor_id INTEGER,
	escalation_status escalation_status_enum,
	source_legacy_id INTEGER,
	workflow_state JSON,
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
	resolved_at TIMESTAMP WITH TIME ZONE,
	PRIMARY KEY (id),
	FOREIGN KEY(patient_id) REFERENCES users (id) ON DELETE CASCADE,
	FOREIGN KEY(department_id) REFERENCES departments (id) ON DELETE SET NULL,
	FOREIGN KEY(assigned_doctor_id) REFERENCES doctors (id) ON DELETE SET NULL
);

CREATE INDEX ix_clinical_conversations_patient_id ON clinical_conversations (patient_id);

CREATE INDEX ix_clinical_conversations_status ON clinical_conversations (status);

CREATE INDEX ix_clinical_conversations_assigned_doctor_id ON clinical_conversations (assigned_doctor_id);

CREATE INDEX ix_clinical_conversations_updated_at ON clinical_conversations (updated_at);

CREATE INDEX ix_clinical_conversations_escalation_status ON clinical_conversations (escalation_status);

CREATE INDEX ix_clinical_conversations_created_at ON clinical_conversations (created_at);

CREATE INDEX ix_clinical_conversations_department_id ON clinical_conversations (department_id);

CREATE INDEX ix_clinical_conversations_urgency ON clinical_conversations (urgency);

CREATE TABLE doctor_department_memberships (
	id SERIAL NOT NULL,
	doctor_id INTEGER NOT NULL,
	department_id INTEGER NOT NULL,
	role doctor_dept_role_enum,
	is_active BOOLEAN,
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
	PRIMARY KEY (id),
	FOREIGN KEY(doctor_id) REFERENCES doctors (id) ON DELETE CASCADE,
	FOREIGN KEY(department_id) REFERENCES departments (id) ON DELETE CASCADE
);

CREATE INDEX ix_doctor_department_memberships_doctor_id ON doctor_department_memberships (doctor_id);

CREATE INDEX ix_doctor_department_memberships_is_active ON doctor_department_memberships (is_active);

CREATE INDEX ix_doctor_department_memberships_department_id ON doctor_department_memberships (department_id);

CREATE TABLE report_extractions (
	id SERIAL NOT NULL,
	report_id INTEGER NOT NULL,
	ocr_raw_text TEXT,
	extracted_json JSON,
	validation_status extraction_validation_status_enum,
	confidence_score FLOAT,
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
	PRIMARY KEY (id),
	UNIQUE (report_id),
	FOREIGN KEY(report_id) REFERENCES medical_reports (id) ON DELETE CASCADE
);

CREATE TABLE ai_analyses (
	id SERIAL NOT NULL,
	report_id INTEGER NOT NULL,
	department_slug VARCHAR(64),
	model_name VARCHAR(100) NOT NULL,
	model_version VARCHAR(32),
	prediction VARCHAR(100) NOT NULL,
	probability FLOAT,
	risk_level ai_risk_level_enum,
	important_factors JSON,
	explanation TEXT,
	requires_doctor_review BOOLEAN,
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
	PRIMARY KEY (id),
	UNIQUE (report_id),
	FOREIGN KEY(report_id) REFERENCES medical_reports (id) ON DELETE CASCADE
);

CREATE TABLE doctor_reviews (
	id SERIAL NOT NULL,
	report_id INTEGER NOT NULL,
	doctor_id INTEGER NOT NULL,
	review_status review_status_enum,
	clinical_notes TEXT,
	final_assessment TEXT,
	reviewed_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
	PRIMARY KEY (id),
	UNIQUE (report_id),
	FOREIGN KEY(report_id) REFERENCES medical_reports (id) ON DELETE CASCADE,
	FOREIGN KEY(doctor_id) REFERENCES doctors (id) ON DELETE CASCADE
);

CREATE TABLE patient_doctor_messages (
	id SERIAL NOT NULL,
	appointment_id INTEGER,
	patient_id INTEGER NOT NULL,
	doctor_id INTEGER NOT NULL,
	sender_id INTEGER NOT NULL,
	message TEXT NOT NULL,
	is_read BOOLEAN,
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
	PRIMARY KEY (id),
	FOREIGN KEY(appointment_id) REFERENCES appointments (id) ON DELETE CASCADE,
	FOREIGN KEY(patient_id) REFERENCES users (id) ON DELETE CASCADE,
	FOREIGN KEY(doctor_id) REFERENCES doctors (id) ON DELETE CASCADE,
	FOREIGN KEY(sender_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE TABLE clinical_messages (
	id SERIAL NOT NULL,
	conversation_id INTEGER NOT NULL,
	sender_type clinical_sender_type_enum NOT NULL,
	sender_user_id INTEGER,
	body TEXT NOT NULL,
	redaction_metadata JSON,
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
	PRIMARY KEY (id),
	FOREIGN KEY(conversation_id) REFERENCES clinical_conversations (id) ON DELETE CASCADE,
	FOREIGN KEY(sender_user_id) REFERENCES users (id) ON DELETE SET NULL
);

CREATE INDEX ix_clinical_messages_conversation_id ON clinical_messages (conversation_id);

CREATE INDEX ix_clinical_messages_created_at ON clinical_messages (created_at);

CREATE TABLE clinical_assignments (
	id SERIAL NOT NULL,
	conversation_id INTEGER NOT NULL,
	department_id INTEGER,
	doctor_id INTEGER,
	assigned_by_user_id INTEGER,
	reason TEXT,
	is_active BOOLEAN,
	assigned_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
	unassigned_at TIMESTAMP WITH TIME ZONE,
	PRIMARY KEY (id),
	FOREIGN KEY(conversation_id) REFERENCES clinical_conversations (id) ON DELETE CASCADE,
	FOREIGN KEY(department_id) REFERENCES departments (id) ON DELETE SET NULL,
	FOREIGN KEY(doctor_id) REFERENCES doctors (id) ON DELETE SET NULL,
	FOREIGN KEY(assigned_by_user_id) REFERENCES users (id) ON DELETE SET NULL
);

CREATE INDEX ix_clinical_assignments_conversation_id ON clinical_assignments (conversation_id);

CREATE INDEX ix_clinical_assignments_department_id ON clinical_assignments (department_id);

CREATE INDEX ix_clinical_assignments_is_active ON clinical_assignments (is_active);

CREATE INDEX ix_clinical_assignments_doctor_id ON clinical_assignments (doctor_id);

CREATE TABLE clinical_alerts (
	id SERIAL NOT NULL,
	conversation_id INTEGER NOT NULL,
	status clinical_alert_status_enum,
	reason TEXT NOT NULL,
	urgency clinical_urgency_enum NOT NULL,
	department_id INTEGER,
	assigned_doctor_id INTEGER,
	dedupe_key VARCHAR(100),
	escalated_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
	acknowledged_at TIMESTAMP WITH TIME ZONE,
	acknowledged_by_user_id INTEGER,
	resolved_at TIMESTAMP WITH TIME ZONE,
	PRIMARY KEY (id),
	FOREIGN KEY(conversation_id) REFERENCES clinical_conversations (id) ON DELETE CASCADE,
	FOREIGN KEY(department_id) REFERENCES departments (id) ON DELETE SET NULL,
	FOREIGN KEY(assigned_doctor_id) REFERENCES doctors (id) ON DELETE SET NULL,
	FOREIGN KEY(acknowledged_by_user_id) REFERENCES users (id) ON DELETE SET NULL
);

CREATE INDEX ix_clinical_alerts_assigned_doctor_id ON clinical_alerts (assigned_doctor_id);

CREATE INDEX ix_clinical_alerts_dedupe_key ON clinical_alerts (dedupe_key);

CREATE INDEX ix_clinical_alerts_conversation_id ON clinical_alerts (conversation_id);

CREATE INDEX ix_clinical_alerts_escalated_at ON clinical_alerts (escalated_at);

CREATE INDEX ix_clinical_alerts_department_id ON clinical_alerts (department_id);

CREATE INDEX ix_clinical_alerts_status ON clinical_alerts (status);

CREATE TABLE clinical_events (
	id SERIAL NOT NULL,
	conversation_id INTEGER NOT NULL,
	actor_user_id INTEGER,
	event_type VARCHAR(64) NOT NULL,
	state_before JSON,
	state_after JSON,
	reason TEXT,
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
	PRIMARY KEY (id),
	FOREIGN KEY(conversation_id) REFERENCES clinical_conversations (id) ON DELETE CASCADE,
	FOREIGN KEY(actor_user_id) REFERENCES users (id) ON DELETE SET NULL
);

CREATE INDEX ix_clinical_events_event_type ON clinical_events (event_type);

CREATE INDEX ix_clinical_events_created_at ON clinical_events (created_at);

CREATE INDEX ix_clinical_events_conversation_id ON clinical_events (conversation_id);

CREATE TABLE report_review_requests (
	id SERIAL NOT NULL,
	report_id INTEGER NOT NULL,
	patient_id INTEGER NOT NULL,
	doctor_id INTEGER NOT NULL,
	status report_review_request_status_enum DEFAULT 'PENDING'::report_review_request_status_enum NOT NULL,
	notes TEXT,
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
	completed_at TIMESTAMP WITH TIME ZONE,
	PRIMARY KEY (id),
	FOREIGN KEY(report_id) REFERENCES medical_reports (id) ON DELETE CASCADE,
	FOREIGN KEY(patient_id) REFERENCES users (id) ON DELETE CASCADE,
	FOREIGN KEY(doctor_id) REFERENCES doctors (id) ON DELETE CASCADE
);

CREATE INDEX ix_report_review_requests_doctor_id ON report_review_requests (doctor_id);

CREATE INDEX ix_report_review_requests_report_id ON report_review_requests (report_id);

CREATE INDEX ix_report_review_requests_status ON report_review_requests (status);

CREATE INDEX ix_report_review_requests_patient_id ON report_review_requests (patient_id);

CREATE INDEX ix_report_review_requests_created_at ON report_review_requests (created_at);

CREATE TABLE clinical_ai_analyses (
	id SERIAL NOT NULL,
	conversation_id INTEGER NOT NULL,
	message_id INTEGER,
	category VARCHAR(100),
	confidence FLOAT,
	evidence_codes JSON,
	model_rule_version VARCHAR(64),
	human_review_required BOOLEAN,
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
	PRIMARY KEY (id),
	FOREIGN KEY(conversation_id) REFERENCES clinical_conversations (id) ON DELETE CASCADE,
	FOREIGN KEY(message_id) REFERENCES clinical_messages (id) ON DELETE SET NULL
);

CREATE INDEX ix_clinical_ai_analyses_conversation_id ON clinical_ai_analyses (conversation_id);

CREATE SEQUENCE patient_mrn_seq START WITH 1 INCREMENT BY 1;

CREATE FUNCTION assign_and_protect_patient_mrn() RETURNS trigger AS $$
BEGIN
    IF TG_OP = 'UPDATE' THEN
        IF OLD.mrn IS NOT NULL AND NEW.mrn IS DISTINCT FROM OLD.mrn THEN
            RAISE EXCEPTION 'patient MRN is immutable';
        END IF;
        IF OLD.mrn IS NULL AND NEW.role::text IN ('user', 'patient') THEN
            NEW.mrn := 'HMS-' || lpad(nextval('patient_mrn_seq')::text, 8, '0');
        ELSIF OLD.mrn IS NULL AND NEW.mrn IS NOT NULL THEN
            RAISE EXCEPTION 'MRN is reserved for patient records';
        END IF;
        RETURN NEW;
    END IF;
    IF NEW.role::text IN ('user', 'patient') THEN
        IF NEW.mrn IS NOT NULL THEN
            RAISE EXCEPTION 'patient MRN is database generated';
        END IF;
        NEW.mrn := 'HMS-' || lpad(nextval('patient_mrn_seq')::text, 8, '0');
    ELSIF NEW.mrn IS NOT NULL THEN
        RAISE EXCEPTION 'MRN is reserved for patient records';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER users_patient_mrn_guard
BEFORE INSERT OR UPDATE OF mrn, role ON users
FOR EACH ROW EXECUTE PROCEDURE assign_and_protect_patient_mrn();

CREATE TABLE alembic_version (version_num varchar(32) NOT NULL PRIMARY KEY);

INSERT INTO alembic_version VALUES ('e4f5a6b7c8d9');
