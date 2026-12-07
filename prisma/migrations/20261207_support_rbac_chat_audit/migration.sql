-- CreateEnum
CREATE TYPE "SupportPermissionCategory" AS ENUM ('CUSTOMER_SUPPORT', 'VENDOR_SUPPORT', 'FINANCIAL_OPERATIONS', 'COMPLAINT_MANAGEMENT', 'ADMINISTRATIVE');

-- CreateEnum
CREATE TYPE "SupportStaffStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "SupportPresenceStatus" AS ENUM ('ONLINE', 'BUSY', 'AWAY', 'OFFLINE');

-- CreateEnum
CREATE TYPE "SupportRequesterRole" AS ENUM ('CUSTOMER', 'VENDOR');

-- CreateEnum
CREATE TYPE "SupportTicketCategory" AS ENUM ('ORDER_ISSUE', 'PAYMENT_ISSUE', 'REFUND_REQUEST', 'VENDOR_COMMUNICATION', 'PRODUCT_SERVICE_ISSUE', 'ACCOUNT_ISSUE', 'TECHNICAL_ISSUE', 'PAYMENT_NOT_RECEIVED', 'PAYMENT_PROOF_ISSUE', 'ACCOUNT_VERIFICATION', 'ORDER_DISPUTE', 'CUSTOMER_COMPLAINT', 'TRANSACTION_DISPUTE', 'PLATFORM_TECHNICAL_ISSUE', 'OTHER');

-- CreateEnum
CREATE TYPE "SupportTicketStatus" AS ENUM ('NEW', 'OPEN', 'ASSIGNED', 'IN_PROGRESS', 'WAITING_FOR_CUSTOMER', 'WAITING_FOR_VENDOR', 'WAITING_FOR_FINANCE', 'ESCALATED', 'RESOLVED', 'CLOSED', 'REOPENED');

-- CreateEnum
CREATE TYPE "SupportTicketPriority" AS ENUM ('LOW', 'NORMAL', 'HIGH', 'URGENT', 'CRITICAL');

-- CreateEnum
CREATE TYPE "SupportConversationStatus" AS ENUM ('OPEN', 'ASSIGNED', 'CLOSED');

-- CreateEnum
CREATE TYPE "SupportMessageSenderType" AS ENUM ('CUSTOMER', 'VENDOR', 'SUPPORT_STAFF', 'SUPER_ADMIN', 'SYSTEM');

-- CreateEnum
CREATE TYPE "SupportMessageType" AS ENUM ('TEXT', 'ATTACHMENT', 'SYSTEM', 'REPLY');

-- CreateEnum
CREATE TYPE "SupportMessageDeliveryStatus" AS ENUM ('SENT', 'DELIVERED', 'READ');

-- CreateEnum
CREATE TYPE "SupportEscalationStatus" AS ENUM ('OPEN', 'ACKNOWLEDGED', 'RESOLVED');

-- CreateEnum
CREATE TYPE "FinancialEntityType" AS ENUM ('TOP_UP', 'PAYMENT_CONFIRMATION', 'VENDOR_WITHDRAWAL', 'CLIENT_WITHDRAWAL', 'CLIENT_TRANSACTION');

-- CreateEnum
CREATE TYPE "FinancialTimelineStatus" AS ENUM ('REQUESTED', 'PROOF_SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'PAYMENT_PROCESSING', 'PAYMENT_SENT', 'AWAITING_VENDOR_CONFIRMATION', 'VENDOR_CONFIRMED', 'CONFIRMATION_DISPUTED', 'RECONCILIATION_COMPLETE');

-- CreateTable
CREATE TABLE "support_departments" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "support_departments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support_roles" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "department_id" UUID,
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "support_roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support_permissions" (
    "id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "category" "SupportPermissionCategory" NOT NULL,
    "label" TEXT NOT NULL,
    "description" TEXT,
    "is_sensitive" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "support_permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support_role_permissions" (
    "id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "permission_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "support_role_permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support_staff" (
    "id" UUID NOT NULL,
    "staff_code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "department_id" UUID,
    "role_id" UUID,
    "assigned_categories" JSONB NOT NULL DEFAULT '[]',
    "status" "SupportStaffStatus" NOT NULL DEFAULT 'ACTIVE',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "mfa_enabled" BOOLEAN NOT NULL DEFAULT false,
    "otp_code_hash" TEXT,
    "otp_expires_at" TIMESTAMP(3),
    "otp_attempts" INTEGER NOT NULL DEFAULT 0,
    "otp_last_sent_at" TIMESTAMP(3),
    "max_concurrent_tickets" INTEGER NOT NULL DEFAULT 25,
    "availability_status" "SupportPresenceStatus" NOT NULL DEFAULT 'OFFLINE',
    "last_active_at" TIMESTAMP(3),
    "last_login_at" TIMESTAMP(3),
    "created_by_admin_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "support_staff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support_staff_permissions" (
    "id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "permission_id" UUID NOT NULL,
    "granted" BOOLEAN NOT NULL DEFAULT true,
    "granted_by_admin_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "support_staff_permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support_slas" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "priority" "SupportTicketPriority" NOT NULL,
    "first_response_minutes" INTEGER NOT NULL,
    "resolution_minutes" INTEGER NOT NULL,
    "escalation_after_minutes" INTEGER NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "support_slas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support_tickets" (
    "id" UUID NOT NULL,
    "ticket_number" TEXT NOT NULL,
    "requester_role" "SupportRequesterRole" NOT NULL,
    "client_id" UUID,
    "vendor_id" UUID,
    "department_id" UUID,
    "assigned_staff_id" UUID,
    "title" TEXT NOT NULL,
    "category" "SupportTicketCategory" NOT NULL,
    "description" TEXT NOT NULL,
    "priority" "SupportTicketPriority" NOT NULL DEFAULT 'NORMAL',
    "status" "SupportTicketStatus" NOT NULL DEFAULT 'NEW',
    "preferred_contact_method" TEXT,
    "related_order_id" UUID,
    "related_vendor_id" UUID,
    "related_top_up_id" UUID,
    "related_withdrawal_id" UUID,
    "related_client_withdrawal_id" UUID,
    "related_payment_confirmation_id" UUID,
    "related_transaction_ref" TEXT,
    "is_financial_dispute" BOOLEAN NOT NULL DEFAULT false,
    "sla_id" UUID,
    "first_response_due_at" TIMESTAMP(3),
    "resolution_due_at" TIMESTAMP(3),
    "first_responded_at" TIMESTAMP(3),
    "resolved_at" TIMESTAMP(3),
    "closed_at" TIMESTAMP(3),
    "reopened_count" INTEGER NOT NULL DEFAULT 0,
    "escalation_level" INTEGER NOT NULL DEFAULT 0,
    "is_overdue" BOOLEAN NOT NULL DEFAULT false,
    "resolution_notes" TEXT,
    "last_activity_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "is_deleted" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "support_tickets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support_ticket_assignments" (
    "id" UUID NOT NULL,
    "ticket_id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "assigned_by_actor_id" TEXT NOT NULL,
    "assigned_by_role" TEXT NOT NULL,
    "reason" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "assigned_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "unassigned_at" TIMESTAMP(3),

    CONSTRAINT "support_ticket_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support_conversations" (
    "id" UUID NOT NULL,
    "conversation_code" TEXT NOT NULL,
    "ticket_id" UUID,
    "participant_role" "SupportRequesterRole" NOT NULL,
    "client_id" UUID,
    "vendor_id" UUID,
    "assigned_staff_id" UUID,
    "status" "SupportConversationStatus" NOT NULL DEFAULT 'OPEN',
    "priority" "SupportTicketPriority" NOT NULL DEFAULT 'NORMAL',
    "unread_by_support" INTEGER NOT NULL DEFAULT 0,
    "unread_by_user" INTEGER NOT NULL DEFAULT 0,
    "last_message_preview" TEXT,
    "last_message_at" TIMESTAMP(3),
    "closed_at" TIMESTAMP(3),
    "reopened_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "support_conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support_messages" (
    "id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "ticket_id" UUID,
    "client_message_id" TEXT,
    "sender_type" "SupportMessageSenderType" NOT NULL,
    "sender_id" TEXT NOT NULL,
    "sender_name" TEXT NOT NULL,
    "staff_id" UUID,
    "admin_id" UUID,
    "message_type" "SupportMessageType" NOT NULL DEFAULT 'TEXT',
    "body" TEXT NOT NULL,
    "reply_to_message_id" UUID,
    "delivery_status" "SupportMessageDeliveryStatus" NOT NULL DEFAULT 'SENT',
    "delivered_at" TIMESTAMP(3),
    "read_at" TIMESTAMP(3),
    "is_internal" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "support_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support_attachments" (
    "id" UUID NOT NULL,
    "ticket_id" UUID,
    "message_id" UUID,
    "conversation_id" UUID,
    "uploaded_by_role" TEXT NOT NULL,
    "uploaded_by_id" TEXT NOT NULL,
    "original_filename" TEXT NOT NULL,
    "sanitized_filename" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "extension" TEXT NOT NULL,
    "file_size_bytes" INTEGER NOT NULL,
    "storage_provider" TEXT NOT NULL DEFAULT 'cloudinary',
    "cloudinary_public_id" TEXT NOT NULL,
    "cloudinary_resource_type" TEXT NOT NULL DEFAULT 'image',
    "cloudinary_delivery_type" TEXT NOT NULL DEFAULT 'authenticated',
    "secure_url" TEXT NOT NULL,
    "is_private_financial_evidence" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "support_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support_attachment_access_logs" (
    "id" UUID NOT NULL,
    "attachment_id" UUID NOT NULL,
    "accessed_by_role" TEXT NOT NULL,
    "accessed_by_id" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "ip_address" TEXT,
    "user_agent" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "support_attachment_access_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support_internal_notes" (
    "id" UUID NOT NULL,
    "ticket_id" UUID,
    "conversation_id" UUID,
    "author_actor_id" TEXT NOT NULL,
    "author_role" TEXT NOT NULL,
    "author_name" TEXT NOT NULL,
    "staff_id" UUID,
    "admin_id" UUID,
    "content" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "support_internal_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support_ticket_history" (
    "id" UUID NOT NULL,
    "ticket_id" UUID NOT NULL,
    "actor_id" TEXT NOT NULL,
    "actor_role" TEXT NOT NULL,
    "actor_name" TEXT,
    "action" TEXT NOT NULL,
    "previous_value" JSONB,
    "new_value" JSONB,
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "support_ticket_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support_escalations" (
    "id" UUID NOT NULL,
    "ticket_id" UUID NOT NULL,
    "from_staff_id" UUID,
    "to_staff_id" UUID,
    "escalated_by_actor_id" TEXT NOT NULL,
    "escalated_by_role" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "previous_priority" "SupportTicketPriority" NOT NULL,
    "new_priority" "SupportTicketPriority" NOT NULL,
    "escalation_level" INTEGER NOT NULL,
    "status" "SupportEscalationStatus" NOT NULL DEFAULT 'OPEN',
    "resolved_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "support_escalations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support_notifications" (
    "id" UUID NOT NULL,
    "recipient_role" TEXT NOT NULL,
    "staff_id" UUID,
    "admin_id" UUID,
    "vendor_id" UUID,
    "client_id" UUID,
    "category" TEXT NOT NULL,
    "event_type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "ticket_id" UUID,
    "conversation_id" UUID,
    "financial_entity_type" TEXT,
    "financial_entity_id" TEXT,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "is_read" BOOLEAN NOT NULL DEFAULT false,
    "read_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "support_notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support_settings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "auto_assign_enabled" BOOLEAN NOT NULL DEFAULT true,
    "auto_assign_strategy" TEXT NOT NULL DEFAULT 'LEAST_LOADED',
    "require_mfa_for_staff" BOOLEAN NOT NULL DEFAULT false,
    "max_attachment_bytes" INTEGER NOT NULL DEFAULT 15728640,
    "allowed_mime_types" JSONB NOT NULL DEFAULT '["image/jpeg","image/png","image/webp","application/pdf","video/mp4"]',
    "allow_staff_reopen_tickets" BOOLEAN NOT NULL DEFAULT true,
    "escalation_notify_super_admin" BOOLEAN NOT NULL DEFAULT true,
    "updated_by_admin_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "support_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support_ratings" (
    "id" UUID NOT NULL,
    "ticket_id" UUID NOT NULL,
    "rater_role" "SupportRequesterRole" NOT NULL,
    "client_id" UUID,
    "vendor_id" UUID,
    "staff_id" UUID,
    "rating" INTEGER NOT NULL,
    "feedback" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "support_ratings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vendor_activity_logs" (
    "id" UUID NOT NULL,
    "vendor_id" UUID NOT NULL,
    "actor_id" TEXT NOT NULL,
    "actor_role" TEXT NOT NULL,
    "actor_name" TEXT,
    "event_type" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" TEXT NOT NULL,
    "previous_value" JSONB,
    "new_value" JSONB,
    "attachment_url" TEXT,
    "ip_address" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vendor_activity_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "financial_audit_logs" (
    "id" UUID NOT NULL,
    "entity_type" "FinancialEntityType" NOT NULL,
    "entity_id" TEXT NOT NULL,
    "reference_code" TEXT NOT NULL,
    "vendor_id" UUID,
    "client_id" UUID,
    "order_id" TEXT,
    "event_type" TEXT NOT NULL,
    "financial_status" "FinancialTimelineStatus" NOT NULL,
    "requested_amount" DOUBLE PRECISION,
    "approved_amount" DOUBLE PRECISION,
    "executed_amount" DOUBLE PRECISION,
    "payment_method" TEXT,
    "transaction_reference" TEXT,
    "proof_url" TEXT,
    "reason" TEXT,
    "actor_id" TEXT NOT NULL,
    "actor_role" TEXT NOT NULL,
    "actor_name" TEXT,
    "previous_state" JSONB,
    "new_state" JSONB,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "ip_address" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "financial_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_reconciliations" (
    "id" UUID NOT NULL,
    "entity_type" "FinancialEntityType" NOT NULL,
    "entity_id" TEXT NOT NULL,
    "reference_code" TEXT NOT NULL,
    "vendor_id" UUID,
    "client_id" UUID,
    "requested_amount" DOUBLE PRECISION NOT NULL,
    "approved_amount" DOUBLE PRECISION,
    "executed_amount" DOUBLE PRECISION,
    "payment_method" TEXT,
    "transaction_reference" TEXT,
    "execution_proof_url" TEXT,
    "financial_status" "FinancialTimelineStatus" NOT NULL DEFAULT 'REQUESTED',
    "reviewed_by_actor_id" TEXT,
    "reviewed_by_role" TEXT,
    "reviewed_at" TIMESTAMP(3),
    "review_notes" TEXT,
    "rejection_reason" TEXT,
    "executed_by_actor_id" TEXT,
    "executed_by_role" TEXT,
    "executed_at" TIMESTAMP(3),
    "vendor_confirmed_by_id" TEXT,
    "vendor_confirmed_at" TIMESTAMP(3),
    "vendor_dispute_reason" TEXT,
    "reconciled_by_admin_id" TEXT,
    "reconciled_at" TIMESTAMP(3),
    "reconciliation_notes" TEXT,
    "ticket_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payment_reconciliations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "support_departments_code_key" ON "support_departments"("code");

-- CreateIndex
CREATE INDEX "support_departments_is_active_idx" ON "support_departments"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "support_roles_code_key" ON "support_roles"("code");

-- CreateIndex
CREATE INDEX "support_roles_department_id_is_active_idx" ON "support_roles"("department_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "support_permissions_key_key" ON "support_permissions"("key");

-- CreateIndex
CREATE INDEX "support_permissions_category_idx" ON "support_permissions"("category");

-- CreateIndex
CREATE UNIQUE INDEX "support_role_permissions_role_id_permission_id_key" ON "support_role_permissions"("role_id", "permission_id");

-- CreateIndex
CREATE UNIQUE INDEX "support_staff_staff_code_key" ON "support_staff"("staff_code");

-- CreateIndex
CREATE UNIQUE INDEX "support_staff_email_key" ON "support_staff"("email");

-- CreateIndex
CREATE INDEX "support_staff_status_is_active_idx" ON "support_staff"("status", "is_active");

-- CreateIndex
CREATE INDEX "support_staff_department_id_idx" ON "support_staff"("department_id");

-- CreateIndex
CREATE INDEX "support_staff_role_id_idx" ON "support_staff"("role_id");

-- CreateIndex
CREATE UNIQUE INDEX "support_staff_permissions_staff_id_permission_id_key" ON "support_staff_permissions"("staff_id", "permission_id");

-- CreateIndex
CREATE UNIQUE INDEX "support_slas_priority_key" ON "support_slas"("priority");

-- CreateIndex
CREATE UNIQUE INDEX "support_tickets_ticket_number_key" ON "support_tickets"("ticket_number");

-- CreateIndex
CREATE INDEX "support_tickets_status_priority_last_activity_at_idx" ON "support_tickets"("status", "priority", "last_activity_at");

-- CreateIndex
CREATE INDEX "support_tickets_assigned_staff_id_status_idx" ON "support_tickets"("assigned_staff_id", "status");

-- CreateIndex
CREATE INDEX "support_tickets_requester_role_client_id_created_at_idx" ON "support_tickets"("requester_role", "client_id", "created_at");

-- CreateIndex
CREATE INDEX "support_tickets_requester_role_vendor_id_created_at_idx" ON "support_tickets"("requester_role", "vendor_id", "created_at");

-- CreateIndex
CREATE INDEX "support_tickets_is_financial_dispute_status_idx" ON "support_tickets"("is_financial_dispute", "status");

-- CreateIndex
CREATE INDEX "support_tickets_resolution_due_at_status_idx" ON "support_tickets"("resolution_due_at", "status");

-- CreateIndex
CREATE INDEX "support_ticket_assignments_ticket_id_is_active_idx" ON "support_ticket_assignments"("ticket_id", "is_active");

-- CreateIndex
CREATE INDEX "support_ticket_assignments_staff_id_assigned_at_idx" ON "support_ticket_assignments"("staff_id", "assigned_at");

-- CreateIndex
CREATE UNIQUE INDEX "support_conversations_conversation_code_key" ON "support_conversations"("conversation_code");

-- CreateIndex
CREATE UNIQUE INDEX "support_conversations_ticket_id_key" ON "support_conversations"("ticket_id");

-- CreateIndex
CREATE INDEX "support_conversations_status_last_message_at_idx" ON "support_conversations"("status", "last_message_at");

-- CreateIndex
CREATE INDEX "support_conversations_assigned_staff_id_status_idx" ON "support_conversations"("assigned_staff_id", "status");

-- CreateIndex
CREATE INDEX "support_conversations_client_id_idx" ON "support_conversations"("client_id");

-- CreateIndex
CREATE INDEX "support_conversations_vendor_id_idx" ON "support_conversations"("vendor_id");

-- CreateIndex
CREATE INDEX "support_messages_conversation_id_created_at_idx" ON "support_messages"("conversation_id", "created_at");

-- CreateIndex
CREATE INDEX "support_messages_ticket_id_created_at_idx" ON "support_messages"("ticket_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "support_messages_conversation_id_client_message_id_key" ON "support_messages"("conversation_id", "client_message_id");

-- CreateIndex
CREATE INDEX "support_attachments_ticket_id_created_at_idx" ON "support_attachments"("ticket_id", "created_at");

-- CreateIndex
CREATE INDEX "support_attachments_conversation_id_created_at_idx" ON "support_attachments"("conversation_id", "created_at");

-- CreateIndex
CREATE INDEX "support_attachments_message_id_idx" ON "support_attachments"("message_id");

-- CreateIndex
CREATE INDEX "support_attachment_access_logs_attachment_id_created_at_idx" ON "support_attachment_access_logs"("attachment_id", "created_at");

-- CreateIndex
CREATE INDEX "support_attachment_access_logs_accessed_by_id_created_at_idx" ON "support_attachment_access_logs"("accessed_by_id", "created_at");

-- CreateIndex
CREATE INDEX "support_internal_notes_ticket_id_created_at_idx" ON "support_internal_notes"("ticket_id", "created_at");

-- CreateIndex
CREATE INDEX "support_internal_notes_conversation_id_created_at_idx" ON "support_internal_notes"("conversation_id", "created_at");

-- CreateIndex
CREATE INDEX "support_ticket_history_ticket_id_created_at_idx" ON "support_ticket_history"("ticket_id", "created_at");

-- CreateIndex
CREATE INDEX "support_escalations_ticket_id_created_at_idx" ON "support_escalations"("ticket_id", "created_at");

-- CreateIndex
CREATE INDEX "support_escalations_status_created_at_idx" ON "support_escalations"("status", "created_at");

-- CreateIndex
CREATE INDEX "support_notifications_staff_id_is_read_created_at_idx" ON "support_notifications"("staff_id", "is_read", "created_at");

-- CreateIndex
CREATE INDEX "support_notifications_admin_id_is_read_created_at_idx" ON "support_notifications"("admin_id", "is_read", "created_at");

-- CreateIndex
CREATE INDEX "support_notifications_vendor_id_is_read_created_at_idx" ON "support_notifications"("vendor_id", "is_read", "created_at");

-- CreateIndex
CREATE INDEX "support_notifications_client_id_is_read_created_at_idx" ON "support_notifications"("client_id", "is_read", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "support_ratings_ticket_id_key" ON "support_ratings"("ticket_id");

-- CreateIndex
CREATE INDEX "support_ratings_staff_id_created_at_idx" ON "support_ratings"("staff_id", "created_at");

-- CreateIndex
CREATE INDEX "support_ratings_rater_role_created_at_idx" ON "support_ratings"("rater_role", "created_at");

-- CreateIndex
CREATE INDEX "vendor_activity_logs_vendor_id_created_at_idx" ON "vendor_activity_logs"("vendor_id", "created_at");

-- CreateIndex
CREATE INDEX "vendor_activity_logs_entity_type_entity_id_idx" ON "vendor_activity_logs"("entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "vendor_activity_logs_event_type_idx" ON "vendor_activity_logs"("event_type");

-- CreateIndex
CREATE INDEX "financial_audit_logs_entity_type_entity_id_created_at_idx" ON "financial_audit_logs"("entity_type", "entity_id", "created_at");

-- CreateIndex
CREATE INDEX "financial_audit_logs_vendor_id_created_at_idx" ON "financial_audit_logs"("vendor_id", "created_at");

-- CreateIndex
CREATE INDEX "financial_audit_logs_client_id_created_at_idx" ON "financial_audit_logs"("client_id", "created_at");

-- CreateIndex
CREATE INDEX "financial_audit_logs_financial_status_created_at_idx" ON "financial_audit_logs"("financial_status", "created_at");

-- CreateIndex
CREATE INDEX "financial_audit_logs_reference_code_idx" ON "financial_audit_logs"("reference_code");

-- CreateIndex
CREATE INDEX "payment_reconciliations_financial_status_updated_at_idx" ON "payment_reconciliations"("financial_status", "updated_at");

-- CreateIndex
CREATE INDEX "payment_reconciliations_vendor_id_updated_at_idx" ON "payment_reconciliations"("vendor_id", "updated_at");

-- CreateIndex
CREATE INDEX "payment_reconciliations_client_id_updated_at_idx" ON "payment_reconciliations"("client_id", "updated_at");

-- CreateIndex
CREATE INDEX "payment_reconciliations_reference_code_idx" ON "payment_reconciliations"("reference_code");

-- CreateIndex
CREATE UNIQUE INDEX "payment_reconciliations_entity_type_entity_id_key" ON "payment_reconciliations"("entity_type", "entity_id");

-- AddForeignKey
ALTER TABLE "support_roles" ADD CONSTRAINT "support_roles_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "support_departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_role_permissions" ADD CONSTRAINT "support_role_permissions_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "support_roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_role_permissions" ADD CONSTRAINT "support_role_permissions_permission_id_fkey" FOREIGN KEY ("permission_id") REFERENCES "support_permissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_staff" ADD CONSTRAINT "support_staff_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "support_departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_staff" ADD CONSTRAINT "support_staff_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "support_roles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_staff_permissions" ADD CONSTRAINT "support_staff_permissions_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "support_staff"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_staff_permissions" ADD CONSTRAINT "support_staff_permissions_permission_id_fkey" FOREIGN KEY ("permission_id") REFERENCES "support_permissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_related_vendor_id_fkey" FOREIGN KEY ("related_vendor_id") REFERENCES "vendors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "support_departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_assigned_staff_id_fkey" FOREIGN KEY ("assigned_staff_id") REFERENCES "support_staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_related_order_id_fkey" FOREIGN KEY ("related_order_id") REFERENCES "client_transactions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_related_top_up_id_fkey" FOREIGN KEY ("related_top_up_id") REFERENCES "top_up_requests"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_related_withdrawal_id_fkey" FOREIGN KEY ("related_withdrawal_id") REFERENCES "vendor_withdrawals"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_related_client_withdrawal_id_fkey" FOREIGN KEY ("related_client_withdrawal_id") REFERENCES "client_withdrawals"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_related_payment_confirmation_id_fkey" FOREIGN KEY ("related_payment_confirmation_id") REFERENCES "payment_confirmations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_sla_id_fkey" FOREIGN KEY ("sla_id") REFERENCES "support_slas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_ticket_assignments" ADD CONSTRAINT "support_ticket_assignments_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "support_tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_ticket_assignments" ADD CONSTRAINT "support_ticket_assignments_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "support_staff"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_conversations" ADD CONSTRAINT "support_conversations_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "support_tickets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_conversations" ADD CONSTRAINT "support_conversations_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_conversations" ADD CONSTRAINT "support_conversations_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_conversations" ADD CONSTRAINT "support_conversations_assigned_staff_id_fkey" FOREIGN KEY ("assigned_staff_id") REFERENCES "support_staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_messages" ADD CONSTRAINT "support_messages_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "support_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_messages" ADD CONSTRAINT "support_messages_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "support_tickets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_messages" ADD CONSTRAINT "support_messages_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "support_staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_messages" ADD CONSTRAINT "support_messages_admin_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_messages" ADD CONSTRAINT "support_messages_reply_to_message_id_fkey" FOREIGN KEY ("reply_to_message_id") REFERENCES "support_messages"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_attachments" ADD CONSTRAINT "support_attachments_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "support_tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_attachments" ADD CONSTRAINT "support_attachments_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "support_messages"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_attachments" ADD CONSTRAINT "support_attachments_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "support_conversations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_attachment_access_logs" ADD CONSTRAINT "support_attachment_access_logs_attachment_id_fkey" FOREIGN KEY ("attachment_id") REFERENCES "support_attachments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_internal_notes" ADD CONSTRAINT "support_internal_notes_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "support_tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_internal_notes" ADD CONSTRAINT "support_internal_notes_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "support_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_internal_notes" ADD CONSTRAINT "support_internal_notes_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "support_staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_internal_notes" ADD CONSTRAINT "support_internal_notes_admin_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_ticket_history" ADD CONSTRAINT "support_ticket_history_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "support_tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_escalations" ADD CONSTRAINT "support_escalations_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "support_tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_escalations" ADD CONSTRAINT "support_escalations_from_staff_id_fkey" FOREIGN KEY ("from_staff_id") REFERENCES "support_staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_escalations" ADD CONSTRAINT "support_escalations_to_staff_id_fkey" FOREIGN KEY ("to_staff_id") REFERENCES "support_staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_notifications" ADD CONSTRAINT "support_notifications_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "support_staff"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_notifications" ADD CONSTRAINT "support_notifications_admin_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_notifications" ADD CONSTRAINT "support_notifications_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_notifications" ADD CONSTRAINT "support_notifications_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_notifications" ADD CONSTRAINT "support_notifications_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "support_tickets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_notifications" ADD CONSTRAINT "support_notifications_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "support_conversations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_ratings" ADD CONSTRAINT "support_ratings_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "support_tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_ratings" ADD CONSTRAINT "support_ratings_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_ratings" ADD CONSTRAINT "support_ratings_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_ratings" ADD CONSTRAINT "support_ratings_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "support_staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_activity_logs" ADD CONSTRAINT "vendor_activity_logs_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financial_audit_logs" ADD CONSTRAINT "financial_audit_logs_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financial_audit_logs" ADD CONSTRAINT "financial_audit_logs_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_reconciliations" ADD CONSTRAINT "payment_reconciliations_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_reconciliations" ADD CONSTRAINT "payment_reconciliations_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_reconciliations" ADD CONSTRAINT "payment_reconciliations_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "support_tickets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

