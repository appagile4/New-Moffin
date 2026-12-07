import { Ionicons } from "@expo/vector-icons";
import * as WebBrowser from "expo-web-browser";
import { useLocalSearchParams } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { VendorSubScreenHeader } from "@/components/vendor/VendorSubScreenHeader";
import {
  emitSupportReadSocket,
  emitSupportTypingSocket,
  joinSupportConversationSocket,
  leaveSupportConversationSocket,
  sendSupportMessageSocket,
  subscribeVendorRealtime,
} from "@/services/socketClient";
import type { ProfilePhotoAsset } from "@/services/vendorAuthApi";
import {
  fetchSupportAttachmentSignedUrlApi,
  sendVendorSupportMessageApi,
  startOrOpenVendorSupportChatApi,
  type MobileSupportMessage,
} from "@/services/vendorSupportApi";
import { useAppSelector } from "@/store/hooks";
import { pickProfilePhotoAsset } from "@/utils/imagePickerHelper";
import { getBottomSafePadding } from "@/utils/layout";
import { showPlatformAlert } from "@/utils/platformAlert";

export default function VendorSupportChatScreen() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{
    conversationId?: string;
    ticketId?: string;
  }>();
  const { token } = useAppSelector((state) => state.vendorAuth);

  const [conversationId, setConversationId] = useState(
    params.conversationId || ""
  );
  const [convCode, setConvCode] = useState("");
  const [messages, setMessages] = useState<MobileSupportMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [text, setText] = useState("");
  const [pickedFile, setPickedFile] = useState<ProfilePhotoAsset | null>(null);
  const [typingAgent, setTypingAgent] = useState<string | null>(null);

  const listRef = useRef<FlatList<MobileSupportMessage> | null>(null);

  useEffect(() => {
    if (!token) return;
    let active = true;
    let convId = "";
    startOrOpenVendorSupportChatApi(token, params.ticketId)
      .then((res) => {
        if (!active) return;
        convId = res.conversation.id;
        setConversationId(res.conversation.id);
        setConvCode(res.conversation.conversationCode);
        setMessages(res.messages.filter((m) => !m.isInternal));
        joinSupportConversationSocket(res.conversation.id);
        emitSupportReadSocket(res.conversation.id);
      })
      .catch((err) => {
        if (!active) return;
        showPlatformAlert(
          "Support Chat",
          err instanceof Error ? err.message : "Could not connect to live chat."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      if (convId) leaveSupportConversationSocket(convId);
    };
  }, [params.ticketId, token]);

  useEffect(() => {
    if (!conversationId) return;
    return subscribeVendorRealtime(
      ["new_message", "typing_indicator", "message_read"],
      (event, raw) => {
        const p = (raw ?? {}) as Record<string, unknown>;
        if (String(p.conversationId ?? "") !== conversationId) return;

        if (event === "new_message" && p.message) {
          const msg = p.message as MobileSupportMessage;
          if (msg.isInternal) return;
          setMessages((prev) =>
            prev.some(
              (m) =>
                m.id === msg.id ||
                (msg.clientMessageId && m.clientMessageId === msg.clientMessageId)
            )
              ? prev
              : [...prev, msg]
          );
          setTypingAgent(null);
          emitSupportReadSocket(conversationId);
        } else if (event === "typing_indicator") {
          setTypingAgent(
            p.isTyping ? String(p.senderName || "Support Specialist") : null
          );
        }
      }
    );
  }, [conversationId]);

  const handlePickFile = async () => {
    const picked = await pickProfilePhotoAsset();
    if (picked) setPickedFile(picked);
  };

  const handleSend = async () => {
    if (!token || !conversationId) return;
    const body = text.trim();
    if (!body && !pickedFile) return;

    setSending(true);
    const clientMessageId = `mob-${Date.now()}-${Math.random()
      .toString(16)
      .slice(2, 8)}`;

    try {
      if (!pickedFile) {
        const ack = await sendSupportMessageSocket({
          conversationId,
          body,
          clientMessageId,
        });
        if (!ack.ok) {
          const res = await sendVendorSupportMessageApi(token, conversationId, {
            body,
            clientMessageId,
          });
          setMessages((prev) =>
            prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
          );
        }
      } else {
        const res = await sendVendorSupportMessageApi(token, conversationId, {
          body,
          clientMessageId,
          attachments: [pickedFile],
        });
        setMessages((prev) =>
          prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
        );
      }

      setText("");
      setPickedFile(null);
      emitSupportTypingSocket(conversationId, false);
    } catch (err) {
      showPlatformAlert(
        "Send Failed",
        err instanceof Error ? err.message : "Failed to send message."
      );
    } finally {
      setSending(false);
    }
  };

  const openAttachment = async (attachmentId: string) => {
    if (!token) return;
    try {
      const res = await fetchSupportAttachmentSignedUrlApi(token, attachmentId);
      await WebBrowser.openBrowserAsync(res.signedUrl);
    } catch (err) {
      showPlatformAlert(
        "Attachment",
        err instanceof Error ? err.message : "Could not open attachment."
      );
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <View style={styles.headerWrap}>
        <VendorSubScreenHeader
          title="Live Support Chat"
          subtitle={convCode || "Real-Time Support Specialist Desk"}
        />
      </View>

      <KeyboardAvoidingView
        style={styles.flexOne}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color="#2621F3" />
            <Text style={styles.mutedText}>Connecting live support room...</Text>
          </View>
        ) : (
          <FlatList
            ref={listRef}
            data={messages}
            keyExtractor={(item) => item.id}
            onContentSizeChange={() =>
              listRef.current?.scrollToEnd({ animated: true })
            }
            contentContainerStyle={styles.chatList}
            ListEmptyComponent={
              <Text style={styles.emptyChat}>
                Send a message below to connect immediately with our support team.
              </Text>
            }
            renderItem={({ item }) => {
              const isMine = item.senderType === "VENDOR";
              return (
                <View
                  style={[
                    styles.bubble,
                    isMine ? styles.bubbleMine : styles.bubbleOther,
                  ]}
                >
                  <Text
                    style={[
                      styles.senderLabel,
                      isMine ? styles.textLightMuted : styles.textDarkMuted,
                    ]}
                  >
                    {item.senderName}
                  </Text>
                  {item.body ? (
                    <Text
                      style={[
                        styles.bodyText,
                        isMine ? styles.textWhite : styles.textDark,
                      ]}
                    >
                      {item.body}
                    </Text>
                  ) : null}

                  {(item.attachments || []).map((att) => (
                    <Pressable
                      key={att.id}
                      onPress={() => void openAttachment(att.id)}
                      style={styles.attChip}
                    >
                      <Ionicons
                        name="document-attach-outline"
                        size={14}
                        color="#2621F3"
                      />
                      <Text style={styles.attName} numberOfLines={1}>
                        {att.sanitizedFilename}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              );
            }}
            ListFooterComponent={
              typingAgent ? (
                <Text style={styles.typingNote}>{typingAgent} is typing...</Text>
              ) : undefined
            }
          />
        )}

        <View
          style={[
            styles.composerWrap,
            { paddingBottom: Math.max(12, getBottomSafePadding(insets, 12)) },
          ]}
        >
          {pickedFile && (
            <View style={styles.pickedBanner}>
              <Text style={styles.pickedText} numberOfLines={1}>
                Attached: {pickedFile.fileName || "image"}
              </Text>
              <Pressable onPress={() => setPickedFile(null)}>
                <Ionicons name="close-circle" size={18} color="#64748B" />
              </Pressable>
            </View>
          )}
          <View style={styles.inputRow}>
            <Pressable
              style={styles.iconBtn}
              onPress={() => void handlePickFile()}
            >
              <Ionicons name="attach-outline" size={20} color="#334155" />
            </Pressable>
            <TextInput
              value={text}
              onChangeText={(val) => {
                setText(val);
                if (conversationId) emitSupportTypingSocket(conversationId, true);
              }}
              placeholder="Write a message..."
              style={styles.textInput}
            />
            <Pressable
              disabled={sending || (!text.trim() && !pickedFile)}
              onPress={() => void handleSend()}
              style={[
                styles.sendBtn,
                sending || (!text.trim() && !pickedFile)
                  ? styles.sendDisabled
                  : null,
              ]}
            >
              <Ionicons name="send" size={16} color="#FFFFFF" />
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#F8FAFC" },
  flexOne: { flex: 1 },
  headerWrap: { paddingHorizontal: 16, paddingTop: 6 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 8 },
  mutedText: { fontSize: 12, color: "#64748B" },
  chatList: { padding: 16, gap: 10 },
  emptyChat: { textAlign: "center", color: "#64748B", fontSize: 12.5, marginTop: 40 },
  bubble: { maxWidth: "82%", borderRadius: 16, paddingHorizontal: 13, paddingVertical: 10, gap: 3 },
  bubbleMine: { alignSelf: "flex-end", backgroundColor: "#0F172A" },
  bubbleOther: {
    alignSelf: "flex-start",
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  senderLabel: { fontSize: 10.5, fontWeight: "700" },
  bodyText: { fontSize: 13.5, lineHeight: 19 },
  textWhite: { color: "#FFFFFF" },
  textDark: { color: "#0F172A" },
  textLightMuted: { color: "#CBD5E1" },
  textDarkMuted: { color: "#64748B" },
  attChip: {
    marginTop: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#EEF2FF",
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  attName: { fontSize: 11.5, fontWeight: "600", color: "#2621F3", maxWidth: 170 },
  typingNote: { fontSize: 11.5, fontStyle: "italic", color: "#64748B", marginTop: 4 },
  composerWrap: {
    backgroundColor: "#FFFFFF",
    borderTopWidth: 1,
    borderTopColor: "#E2E8F0",
    paddingHorizontal: 12,
    paddingTop: 10,
    gap: 8,
  },
  pickedBanner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#EEF2FF",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  pickedText: { fontSize: 12, fontWeight: "600", color: "#1E293B", flex: 1 },
  inputRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    alignItems: "center",
    justifyContent: "center",
  },
  textInput: {
    flex: 1,
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13.5,
    color: "#0F172A",
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: "#2621F3",
    alignItems: "center",
    justifyContent: "center",
  },
  sendDisabled: { opacity: 0.45 },
});
