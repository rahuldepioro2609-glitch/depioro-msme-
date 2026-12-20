-- DEPIORO AI — Phase 171 EXPLAIN (ANALYZE, BUFFERS) Hot-Path Audit Script
-- Run against a staging or production read-replica PostgreSQL database:
--   psql "$DATABASE_URL" -v biz_id="'<BUSINESS_ID>'" -f server/prisma/sql/p171_explain_audit.sql

\echo '=== 1. Khata due list (Customer_businessId_balance_idx) ==='
EXPLAIN (ANALYZE, BUFFERS)
SELECT "id", "name", "phone", "balance"
FROM "Customer"
WHERE "businessId" = :biz_id AND "balance" > 0
ORDER BY "balance" DESC
LIMIT 50;

\echo '=== 2. Unpaid/Partial Invoices (Invoice_businessId_status_date_idx) ==='
EXPLAIN (ANALYZE, BUFFERS)
SELECT "id", "number", "customerName", "total", "paidAmount", "date"
FROM "Invoice"
WHERE "businessId" = :biz_id AND "status" IN ('UNPAID', 'PARTIAL')
ORDER BY "date" DESC
LIMIT 50;

\echo '=== 3. Active Storefront Orders Queue (Order_businessId_status_createdAt_idx) ==='
EXPLAIN (ANALYZE, BUFFERS)
SELECT "id", "number", "customerName", "total", "status", "createdAt"
FROM "Order"
WHERE "businessId" = :biz_id AND "status" = 'NEW'
ORDER BY "createdAt" DESC
LIMIT 50;

\echo '=== 4. Public Storefront Active Products (Product_businessId_active_showInStore_idx) ==='
EXPLAIN (ANALYZE, BUFFERS)
SELECT "id", "name", "price", "mrp", "category"
FROM "Product"
WHERE "businessId" = :biz_id AND "active" = true AND "showInStore" = true
ORDER BY "name" ASC
LIMIT 100;

\echo '=== 5. Scheduled Campaigns Dispatcher (Campaign_businessId_status_scheduledAt_idx) ==='
EXPLAIN (ANALYZE, BUFFERS)
SELECT "id", "name", "channel", "scheduledAt"
FROM "Campaign"
WHERE "businessId" = :biz_id AND "status" = 'SCHEDULED' AND "scheduledAt" <= NOW()
ORDER BY "scheduledAt" ASC
LIMIT 25;

\echo '=== 6. Unreplied Google Reviews (GoogleReview_businessId_replyStatus_idx) ==='
EXPLAIN (ANALYZE, BUFFERS)
SELECT "id", "author", "rating", "text", "reviewedAt"
FROM "GoogleReview"
WHERE "businessId" = :biz_id AND "replyStatus" = 'PENDING'
ORDER BY "createdAt" DESC
LIMIT 50;

\echo '=== 7. Unread Notifications Badge (Notification_businessId_readAt_createdAt_idx) ==='
EXPLAIN (ANALYZE, BUFFERS)
SELECT COUNT(*)
FROM "Notification"
WHERE "businessId" = :biz_id AND "readAt" IS NULL;

\echo '=== 8. AI Credit Burn Forecast by Reason (AiCreditLedger_businessId_reason_createdAt_idx) ==='
EXPLAIN (ANALYZE, BUFFERS)
SELECT "reason", SUM("delta") AS total_delta
FROM "AiCreditLedger"
WHERE "businessId" = :biz_id AND "createdAt" >= NOW() - INTERVAL '30 days'
GROUP BY "reason";

\echo '=== 9. Due Social Posts Publisher (SocialPost_businessId_status_scheduledAt_idx) ==='
EXPLAIN (ANALYZE, BUFFERS)
SELECT "id", "headline", "channels", "scheduledAt"
FROM "SocialPost"
WHERE "businessId" = :biz_id AND "status" = 'SCHEDULED' AND "scheduledAt" <= NOW()
ORDER BY "scheduledAt" ASC
LIMIT 25;

\echo '=== 10. Workspace Audit Trail Filtered by Action (AuditLog_businessId_action_createdAt_idx) ==='
EXPLAIN (ANALYZE, BUFFERS)
SELECT "id", "action", "actorId", "createdAt"
FROM "AuditLog"
WHERE "businessId" = :biz_id AND "action" = 'BILLING_PAYMENT_VERIFIED'
ORDER BY "createdAt" DESC
LIMIT 50;

\echo '=== 11. Workspace Support Ticket Triage (SupportTicket_businessId_status_createdAt_idx) ==='
EXPLAIN (ANALYZE, BUFFERS)
SELECT "id", "ticketNumber", "subject", "priority", "createdAt"
FROM "SupportTicket"
WHERE "businessId" = :biz_id AND "status" IN ('OPEN', 'IN_PROGRESS')
ORDER BY "createdAt" DESC
LIMIT 50;

\echo '=== 12. Ledger Cashflow by Type (LedgerEntry_businessId_type_date_idx) ==='
EXPLAIN (ANALYZE, BUFFERS)
SELECT "type", SUM("amount") AS total_amount
FROM "LedgerEntry"
WHERE "businessId" = :biz_id AND "date" >= NOW() - INTERVAL '30 days'
GROUP BY "type";
