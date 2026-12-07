import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AuthBrandHeader } from "@/components/auth/AuthBrandHeader";
import { VendorAuthButton } from "@/components/auth/VendorAuthButton";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  clearAuthError,
  type PendingEmailVerification,
  resendLoginOtpThunk,
  resendVendorOtpThunk,
  verifyLoginOtpThunk,
  verifyVendorOtpThunk,
} from "@/store/slices/vendorAuthSlice";

interface EmailOtpVerificationViewProps {
  pending: PendingEmailVerification;
  onVerified: () => void;
  onBack: () => void;
  backLabel?: string;
}

const OTP_LENGTH = 6;
const OTP_SLOTS = [0, 1, 2, 3, 4, 5];

export const EmailOtpVerificationView: React.FC<
  EmailOtpVerificationViewProps
> = ({ pending, onVerified, onBack, backLabel = "Change Email / Back" }) => {
  const dispatch = useAppDispatch();
  const {
    isSubmitting,
    isResendingOtp,
    error: authError,
  } = useAppSelector((state) => state.vendorAuth);

  const [otp, setOtp] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const interval = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const cooldownEndMs =
    pending.requestedAt + pending.resendCooldownSeconds * 1000;
  const secondsLeft = Math.max(0, Math.ceil((cooldownEndMs - nowMs) / 1000));
  const errorMessage = validationError ?? authError;

  const clearFeedback = () => {
    if (validationError) setValidationError(null);
    if (infoMessage) setInfoMessage(null);
    if (authError) dispatch(clearAuthError());
  };

  const handleOtpChange = (text: string) => {
    const digitsOnly = text.replace(/\D/g, "").slice(0, OTP_LENGTH);
    setOtp(digitsOnly);
    clearFeedback();
  };

  const isLoginOtp = pending.purpose === "login";

  const handleVerify = async () => {
    clearFeedback();
    if (otp.length !== OTP_LENGTH) {
      setValidationError("Please enter the full 6-digit verification code.");
      return;
    }

    if (isLoginOtp) {
      const result = await dispatch(
        verifyLoginOtpThunk({
          email: pending.email,
          otp,
        })
      );
      if (verifyLoginOtpThunk.fulfilled.match(result)) {
        onVerified();
      }
      return;
    }

    const result = await dispatch(
      verifyVendorOtpThunk({
        email: pending.email,
        otp,
      })
    );

    if (verifyVendorOtpThunk.fulfilled.match(result)) {
      onVerified();
    }
  };

  const handleResend = async () => {
    if (secondsLeft > 0 || isResendingOtp || isSubmitting) return;
    clearFeedback();

    if (isLoginOtp) {
      const result = await dispatch(
        resendLoginOtpThunk({ email: pending.email })
      );
      if (resendLoginOtpThunk.fulfilled.match(result)) {
        setOtp("");
        setInfoMessage(`A fresh login OTP was sent to ${pending.email}.`);
      }
      return;
    }

    const result = await dispatch(
      resendVendorOtpThunk({ email: pending.email })
    );

    if (resendVendorOtpThunk.fulfilled.match(result)) {
      setOtp("");
      setInfoMessage(`A fresh 6-digit OTP was sent to ${pending.email}.`);
    }
  };

  const busy = isSubmitting || isResendingOtp;

  return (
    <SafeAreaView
      style={styles.safeArea}
      edges={["top", "left", "right", "bottom"]}
    >
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <AuthBrandHeader
            tagline={
              isLoginOtp
                ? "Enter the 6-digit login OTP sent to your email address to sign in."
                : "Check your email inbox for the 6-digit verification code from Mofinn."
            }
          />

          <View style={styles.emailChip}>
            <Ionicons name="mail-outline" size={18} color="#2621F3" />
            <View style={styles.emailMeta}>
              <Text style={styles.emailLabel}>
                {isLoginOtp ? "Login OTP sent to" : "Verification OTP sent to"}
              </Text>
              <Text style={styles.emailValue}>{pending.email}</Text>
            </View>
          </View>

          <Text style={styles.otpPrompt}>Enter 6-Digit OTP</Text>

          <View style={styles.otpContainer}>
            <View style={styles.otpBoxesRow} pointerEvents="none">
              {OTP_SLOTS.map((slotIndex) => {
                const digit = otp[slotIndex] ?? "";
                const isActive =
                  otp.length === slotIndex ||
                  (otp.length === OTP_LENGTH && slotIndex === OTP_LENGTH - 1);

                return (
                  <View
                    key={slotIndex}
                    style={[
                      styles.otpCell,
                      digit ? styles.otpCellFilled : null,
                      isActive ? styles.otpCellActive : null,
                    ]}
                  >
                    <Text style={styles.otpDigit}>{digit}</Text>
                  </View>
                );
              })}
            </View>

            <TextInput
              value={otp}
              onChangeText={handleOtpChange}
              keyboardType="number-pad"
              maxLength={OTP_LENGTH}
              textContentType="oneTimeCode"
              autoComplete="one-time-code"
              autoFocus
              editable={!busy}
              caretHidden
              style={styles.overlayInput}
              accessibilityLabel="Enter 6-digit OTP verification code"
            />
          </View>

          <Text style={styles.expiryHint}>
            OTP expires in {Math.max(1, Math.round(pending.expiresInSeconds / 60))}{" "}
            minutes. Check spam/promotions if not in inbox.
          </Text>

          {infoMessage ? (
            <View style={styles.infoBox}>
              <Text style={styles.infoText}>{infoMessage}</Text>
            </View>
          ) : null}

          {errorMessage ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{errorMessage}</Text>
            </View>
          ) : null}

          <VendorAuthButton
            title={isLoginOtp ? "Verify & Sign In" : "Verify & Continue"}
            onPress={handleVerify}
            loading={isSubmitting}
            disabled={isResendingOtp}
          />

          <View style={styles.actionsFooter}>
            <Pressable
              onPress={handleResend}
              disabled={secondsLeft > 0 || busy}
              hitSlop={8}
            >
              <Text
                style={[
                  styles.resendText,
                  secondsLeft > 0 || busy ? styles.resendDisabled : null,
                ]}
              >
                {isResendingOtp
                  ? "Sending OTP..."
                  : secondsLeft > 0
                    ? `Resend OTP in ${secondsLeft}s`
                    : "Resend OTP"}
              </Text>
            </Pressable>

            <Pressable onPress={onBack} disabled={busy} hitSlop={8}>
              <Text style={styles.backLink}>{backLabel}</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 22,
    paddingTop: 14,
    paddingBottom: 116,
  },
  emailChip: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#EEF2FF",
    borderWidth: 1,
    borderColor: "#C7D2FE",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
    marginBottom: 22,
  },
  emailMeta: {
    flex: 1,
  },
  emailLabel: {
    fontSize: 12,
    color: "#4B5563",
    fontWeight: "500",
  },
  emailValue: {
    fontSize: 14.5,
    color: "#1E1B4B",
    fontWeight: "700",
    marginTop: 2,
  },
  otpPrompt: {
    fontSize: 13.5,
    fontWeight: "600",
    color: "#374151",
    marginBottom: 10,
  },
  otpContainer: {
    position: "relative",
    marginBottom: 12,
  },
  otpBoxesRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
  },
  otpCell: {
    flex: 1,
    height: 54,
    borderRadius: 12,
    backgroundColor: "#F3F4F6",
    borderWidth: 1.5,
    borderColor: "#E5E7EB",
    justifyContent: "center",
    alignItems: "center",
  },
  otpCellFilled: {
    backgroundColor: "#EEF2FF",
    borderColor: "#6366F1",
  },
  otpCellActive: {
    borderColor: "#2621F3",
  },
  otpDigit: {
    fontSize: 22,
    fontWeight: "700",
    color: "#111827",
  },
  overlayInput: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    opacity: 0.02,
    fontSize: 22,
  },
  expiryHint: {
    fontSize: 12.5,
    color: "#6B7280",
    marginBottom: 16,
  },
  infoBox: {
    backgroundColor: "#EEF2FF",
    borderWidth: 1,
    borderColor: "#C7D2FE",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 12,
  },
  infoText: {
    color: "#1E40AF",
    fontSize: 13,
    fontWeight: "500",
  },
  errorBox: {
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FECACA",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 12,
  },
  errorText: {
    color: "#B91C1C",
    fontSize: 13.5,
    fontWeight: "500",
  },
  actionsFooter: {
    marginTop: 22,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  resendText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#2621F3",
  },
  resendDisabled: {
    color: "#9CA3AF",
  },
  backLink: {
    fontSize: 14,
    fontWeight: "600",
    color: "#4B5563",
  },
});
