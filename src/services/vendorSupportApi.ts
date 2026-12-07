import { getApiBaseUrl } from "@/config/api";
import {
  parseApiResponse,
  sendMultipartRequest,
  wrapNetworkCall,
  type ProfilePhotoAsset,
} from "@/services/vendorAuthApi";
import { appendProfilePhotoToFormData } from "@/utils/imagePickerHelper";

export interface MobileSupportAttachment {
  id: string;
  originalFilename: string;
  sanitizedFilename: string;
  mimeType: string;
  extension: string;
  fileSizeBytes: number;
}

export interface MobileSupportTicket {
  id: string;
  ticketNumber: string;
  category: string;
  priority: string;
  status: string;
  title: string;
  description: string;
  isFinancialDispute: boolean;
  createdAt: string;
  lastActivityAt: string;
  conversation?: {
    id: string;
    conversationCode: string;
    unreadByUser: number;
  } | null;
  attachments?: MobileSupportAttachment[];
}

export interface MobileFinancialReconciliation {
  id: string;
  entityType: string;
  referenceCode: string;
  financialStatus: string;
  requestedAmount?: number | null;
  executedAmount?: number | null;
  transactionReference?: string | null;
  updatedAt: string;
}

export interface MobileSupportRefs {
  topUps: {
    id: string;
    topUpId: string;
    requestedAmount: number;
    status: string;
  }[];
  withdrawals: {
    id: string;
    withdrawalId: string;
    amount: number;
    status: string;
  }[];
  reconciliations: MobileFinancialReconciliation[];
}

export interface MobileSupportMessage {
  id: string;
  conversationId: string;
  clientMessageId?: string | null;
  senderType: string;
  senderName: string;
  body: string;
  isInternal: boolean;
  deliveryStatus: string;
  createdAt: string;
  attachments?: MobileSupportAttachment[];
}

export const fetchVendorTicketsApi = async (token: string) =>
  wrapNetworkCall(async () => {
    const res = await fetch(`${getApiBaseUrl()}/support/tickets?limit=40`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return parseApiResponse<{ tickets: MobileSupportTicket[] }>(res);
  });

export const fetchVendorFinancialRefsApi = async (token: string) =>
  wrapNetworkCall(async () => {
    const res = await fetch(
      `${getApiBaseUrl()}/support/my-financial-references`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    return parseApiResponse<MobileSupportRefs>(res);
  });

export const createVendorSupportTicketApi = async (
  token: string,
  payload: {
    category: string;
    title: string;
    description: string;
    relatedTopUpId?: string;
    relatedWithdrawalId?: string;
    attachments?: ProfilePhotoAsset[];
  }
) => {
  const formData = new FormData();
  formData.append("category", payload.category);
  formData.append("title", payload.title);
  formData.append("description", payload.description);
  if (payload.relatedTopUpId) {
    formData.append("relatedTopUpId", payload.relatedTopUpId);
  }
  if (payload.relatedWithdrawalId) {
    formData.append("relatedWithdrawalId", payload.relatedWithdrawalId);
  }
  if (payload.attachments && payload.attachments.length > 0) {
    for (const file of payload.attachments) {
      await appendProfilePhotoToFormData(formData, "attachments", file);
    }
  }
  return sendMultipartRequest<{ ticket: MobileSupportTicket }>({
    endpoint: `${getApiBaseUrl()}/support/tickets`,
    method: "POST",
    token,
    formData,
  });
};

export const confirmVendorReceiptSupportApi = async (
  token: string,
  reconciliationId: string,
  confirmed: boolean,
  disputeReason?: string
) =>
  wrapNetworkCall(async () => {
    const res = await fetch(
      `${getApiBaseUrl()}/support/financial/requests/${encodeURIComponent(
        reconciliationId
      )}/confirm-receipt`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ confirmed, disputeReason }),
      }
    );
    return parseApiResponse<unknown>(res);
  });

export const startOrOpenVendorSupportChatApi = async (
  token: string,
  ticketId?: string
) =>
  wrapNetworkCall(async () => {
    const res = await fetch(`${getApiBaseUrl()}/support/conversations/start`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ ticketId }),
    });
    return parseApiResponse<{
      conversation: { id: string; conversationCode: string; status: string };
      messages: MobileSupportMessage[];
    }>(res);
  });

export const sendVendorSupportMessageApi = async (
  token: string,
  conversationId: string,
  payload: {
    body: string;
    clientMessageId: string;
    attachments?: ProfilePhotoAsset[];
  }
) => {
  if (!payload.attachments || payload.attachments.length === 0) {
    return wrapNetworkCall(async () => {
      const res = await fetch(
        `${getApiBaseUrl()}/support/conversations/${encodeURIComponent(
          conversationId
        )}/messages`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            body: payload.body,
            clientMessageId: payload.clientMessageId,
          }),
        }
      );
      return parseApiResponse<{ message: MobileSupportMessage }>(res);
    });
  }

  const formData = new FormData();
  formData.append("body", payload.body);
  formData.append("clientMessageId", payload.clientMessageId);
  for (const file of payload.attachments) {
    await appendProfilePhotoToFormData(formData, "attachments", file);
  }
  return sendMultipartRequest<{ message: MobileSupportMessage }>({
    endpoint: `${getApiBaseUrl()}/support/conversations/${encodeURIComponent(
      conversationId
    )}/messages`,
    method: "POST",
    token,
    formData,
  });
};

export const fetchSupportAttachmentSignedUrlApi = async (
  token: string,
  attachmentId: string
) =>
  wrapNetworkCall(async () => {
    const res = await fetch(
      `${getApiBaseUrl()}/support/attachments/${encodeURIComponent(
        attachmentId
      )}/access?mode=preview`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    return parseApiResponse<{ signedUrl: string; filename: string }>(res);
  });
