# System architecture

Purpose: describe source-defined application boundaries and handoffs. Owner: ChatGPT coordinator, with Codex for backend and Antigravity for frontend sections. Updated: 2026-11-28. Source: [API registration](../../backend/src/api.py), [React routes](../../frontend/src/App.jsx), [database dependency](../../backend/src/database.py), [Docker Compose](../../docker-compose.yml), module services below. Related: [contracts](API_CONTRACTS.md), [schema](DATABASE_SCHEMA.md), [decisions](ARCHITECTURE_DECISIONS.md). Verification: diagrams describe source paths; runtime topology, installed schema, transactions, external integrations and E2E behavior are NOT_VERIFIED in DOC-001.

## Current structure

React pages call `frontend/src/services/*` clients. FastAPI routers registered by `backend/src/api.py` validate requests and call domain services. SQLAlchemy models share the backend session dependency. Alembic migrations define intended PostgreSQL schema. Chatbot orchestration and AI/vector code add separate dependencies; availability of their services is NOT_VERIFIED. `docker-compose.yml` defines frontend/backend containers but no PostgreSQL service or durable volume definition for application uploads/vector data.

```mermaid
flowchart LR
 U[Hospital users] --> F[React / Vite frontend]
 F -->|HTTP| A[FastAPI routers]
 A --> S[Domain services]
 S --> O[SQLAlchemy ORM]
 O --> P[(External PostgreSQL)]
 A --> C[Clinical chatbot]
 C --> L[LLM / vector components - availability unverified]
 S --> G[External gateways - some unavailable]
```

## Request, authentication and transaction boundaries

`frontend/src/services/api.js` is the shared HTTP client; route guards in `App.jsx` control navigation, while `backend/src/auth.py` and router dependencies must enforce permissions. `backend/src/database.py` provides a request session. Commit/rollback ownership varies by route and service, so each mutating path needs review; notably chatbot cancellation action has a caller-owned rollback issue ([BE-001](REMAINING_TASKS.md)). Do not infer atomicity across external gateways.

```mermaid
sequenceDiagram
 participant UI as React page
 participant Client as API service
 participant Router as FastAPI router
 participant Service as Domain service
 participant DB as Request session
 UI->>Client: user action
 Client->>Router: authenticated HTTP request
 Router->>Router: validate identity and role
 Router->>Service: validated input + session
 Service->>DB: ORM changes
 Service-->>Router: result or error
 Router->>DB: commit or rollback per route contract
 Router-->>Client: response/error
 Client-->>UI: state update
```

```mermaid
flowchart LR
 Login[Login form] --> Auth[auth.py credentials and token]
 Auth --> Token[Client token]
 Token --> Protected[Protected React route]
 Token --> Dependency[Backend auth dependency]
 Dependency --> Role[Role + resource ownership check]
 Role --> Action[Domain operation]
```

## Clinical workflow relationships

The arrows below indicate source-defined flows, not completed integration proof.

```mermaid
flowchart LR
 Registration[Patient registration] --> Identity[Patient identity / MRN]
 Identity --> Availability[30-minute availability - Asia/Kolkata configuration]
 Availability --> Booking[Shared appointment booking]
 Booking --> Slot[(Appointment slot guard migration source)]
```

```mermaid
flowchart LR
 Appointment[Confirmed appointment] --> Checkin[Check-in]
 Checkin --> Encounter[Encounter]
 Encounter --> Notes[Clinical documentation]
 Encounter --> Orders[Clinical orders]
```

```mermaid
flowchart LR
 Order[Signed clinical order] --> Lab[Laboratory workflow]
 Order --> Rad[Radiology workflow]
 Lab --> LabResult[Result revisions]
 Rad --> RadReport[Report revisions]
 LabResult --> Reader[Authorized clinician reader]
 RadReport --> Reader
 Lab -.-> Ranges[Approved ranges unavailable]
 Rad -.-> PACS[PACS unavailable]
```

```mermaid
flowchart LR
 MedOrder[Medication order] --> Pharmacy[Pharmacy review]
 Pharmacy --> Gateway[Inventory dispensing gateway unavailable]
 Gateway -. disabled .-> Dispense[Dispensing]
```

```mermaid
flowchart LR
 Admit[Admission] --> Bed[Bed assignment]
 Bed --> Transfer[Transfer]
 Bed --> Nursing[Nursing observations]
 Transfer --> Discharge[Discharge]
 Nursing --> Record[Patient record]
```

```mermaid
flowchart LR
 Clinical[Clinical services] --> Charge[Billing charges]
 Charge --> Invoice[Invoice]
 Invoice --> Manual[Manual payment record]
 Invoice --> Insurance[Insurance workflow]
 Manual -.-> Settlement[Gateway settlement unverified]
 Insurance -.-> Eligibility[Live insurer eligibility unavailable]
```

```mermaid
sequenceDiagram
 participant Patient
 participant Router as Chat router
 participant Orch as Orchestration
 participant Action as Appointment action
 participant DB as Shared session
 Patient->>Router: chat message
 Router->>Orch: request + session
 Orch->>DB: flush incoming message
 Orch->>Action: cancellation / booking
 Action->>DB: appointment changes
 Note over Action,DB: cancellation action rollback can affect caller-owned work (BE-001)
 Orch->>DB: audit, response and final commit/rollback
 Orch-->>Router: response
```

## Proposed architecture, subject to decisions

Request-level transaction ownership, one approved appointment contract, explicit notification boundaries, and persistent file/vector storage are targets in [roadmap](DEVELOPMENT_ROADMAP.md). Hospital-specific timezone override is an interface goal; only deployment-level `HMS_HOSPITAL_TIMEZONE` is source-defined today. External PACS, insurer, payment and pharmacy dispensing are not operational claims.
