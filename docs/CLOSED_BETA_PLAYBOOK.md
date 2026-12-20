# Closed Beta Launch Playbook (P198)

## Cohort Scope

- **Target Size**: 10–25 local businesses (mix of retail, clinics, salons, cafes, and 2–3 local agencies).
- **Duration**: 14 days minimum before public General Availability (GA) sign-off.
- **Telemetry Source**: `/api/ready`, `/api/metrics`, Sentry error tracking, and in-app support tickets.

## Go / No-Go Exit Criteria

| Gate | Target | Evaluator Key |
| :--- | :--- | :--- |
| Cohort size | 10–25 enrolled businesses | `cohort_size` |
| Avg activation | `>= 60%` | `activation_pct` |
| Week-2 retention | `>= 55%` | `week2_retention_pct` |
| API 5xx error rate | `<= 1.0%` | `api_error_rate_pct` |
| Average CSAT | `>= 4.2 / 5` | `csat_score` |
| Open critical bugs | `0` | `open_critical_bugs` |

## Feedback Triage SLA

- **SEV1 / Blocker**: Acknowledge within 15 minutes; patch or rollback immediately.
- **SEV2 / Workflow Friction**: Triage within 4 hours; schedule fix in P199 stabilization pass.
- **Feature Requests**: Log under support `FEATURE` category for post-launch v2 prioritization.

## Deferred Live Execution

Actual customer recruitment, live telemetry ingestion, and beta CSAT surveys are deferred until staging/production cloud deployment and external provider certifications (P191–P194) are completed.
