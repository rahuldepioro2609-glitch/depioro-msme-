# Onboarding Activation Drip & In-App Growth Loops (P197)

## Activation Drip Cadence

| Step ID | Day | Milestone Gate | Channel | Goal |
| :--- | :---: | :--- | :--- | :--- |
| `day0_profile` | 0 | `profileComplete` | In-App | Add hours, logo, and WhatsApp contact |
| `day1_google` | 1 | `googleConnected` | Email | Connect Google Business Profile & run SEO audit |
| `day3_post` | 3 | `firstPostCreated` | WhatsApp | Generate first AI offer post or poster |
| `day7_review_qr` | 7 | `firstReviewLinkShared` | Email | Share printable review QR counter kit |
| `day14_whatsapp` | 14 | `firstWhatsappSent` | In-App | Send first compliance-guarded WhatsApp follow-up |

## Delivery Guardrails

- **Deduplication**: Each step ID is recorded once in `sentStepIds` and skipped if already completed.
- **Quiet Hours**: External WhatsApp nudges respect the existing `21:00–09:00 IST` quiet-hours policy.
- **Opt-Out Compliance**: Any contact with a `STOP` opt-out is excluded from WhatsApp activation nudges.

## In-App Growth Loops

- **Referral Credit Loop** (`loop_referral_invite`): Triggered after `firstPostCreated`, linking to `/billing` (`+200 AI credits` on qualifying referral).
- **Counter QR Loop** (`loop_qr_standee`): Triggered after `googleConnected` until `firstReviewLinkShared` is achieved.
- **Storefront Bio Loop** (`loop_storefront_share`): Triggered when `profileComplete` and `firstWhatsappSent` are both active.

## Core KPIs

- Day-1 GBP connection rate
- Day-3 first AI content creation rate
- Day-7 activation score (`>= 60%`)
- Referral invite share-to-signup conversion rate
