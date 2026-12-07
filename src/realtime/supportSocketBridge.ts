import { ALL_SUPPORT_PERMISSION_KEYS } from "../constants/supportRbac.js";
import { AppError } from "../middleware/errorHandler.js";
import {
  resolveStaffEffectivePermissions,
  type SupportPrincipalContext,
} from "../middleware/supportAuthMiddleware.js";
import {
  registerSupportSocketHandlers,
  type SocketPrincipal,
} from "./socketServer.js";
import { updateSupportPresence } from "../services/supportAuth.service.js";
import {
  canActorAccessConversation,
  markConversationMessagesDelivered,
  markConversationRead,
  sendMessageToConversation,
} from "../services/supportConversation.service.js";

const toSupportActor = async (
  principal: SocketPrincipal
): Promise<SupportPrincipalContext> => {
  if (principal.kind === "support_staff") {
    const { staff } = await resolveStaffEffectivePermissions(principal.id);
    return staff;
  }
  if (principal.kind === "admin") {
    return {
      kind: principal.role === "super_admin" ? "super_admin" : "admin",
      id: principal.id,
      name: principal.role === "super_admin" ? "Super Admin" : "Admin",
      email: principal.email ?? "",
      permissions: new Set(ALL_SUPPORT_PERMISSION_KEYS),
    };
  }
  if (principal.kind === "vendor") {
    return {
      kind: "vendor",
      id: principal.id,
      name: principal.name || "Vendor",
      email: principal.email,
    };
  }
  if (principal.kind === "client") {
    return {
      kind: "client",
      id: principal.id,
      name: principal.name || "Customer",
      email: principal.email,
    };
  }
  throw new AppError("Unsupported socket principal for support actions.", 403);
};

let initialized = false;

export const initSupportSocketBridge = (): void => {
  if (initialized) return;
  initialized = true;

  registerSupportSocketHandlers({
    verifyConversationAccess: async (principal, conversationId) => {
      const actor = await toSupportActor(principal);
      return canActorAccessConversation(actor, conversationId);
    },
    persistAndBroadcastMessage: async (principal, payload) => {
      const actor = await toSupportActor(principal);
      return sendMessageToConversation(actor, payload.conversationId, {
        body: payload.body,
        clientMessageId: payload.clientMessageId,
        replyToMessageId: payload.replyToMessageId,
        isInternal: payload.isInternal,
      });
    },
    markMessagesDelivered: async (principal, payload) => {
      const actor = await toSupportActor(principal);
      return markConversationMessagesDelivered(
        actor,
        payload.conversationId,
        payload.messageIds
      );
    },
    markConversationRead: async (principal, payload) => {
      const actor = await toSupportActor(principal);
      return markConversationRead(actor, payload.conversationId);
    },
    onSupportStaffPresenceChange: async (staffId, status) => {
      await updateSupportPresence(staffId, status);
    },
  });
};
