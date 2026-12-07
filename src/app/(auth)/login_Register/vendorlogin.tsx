import { AuthBrandHeader } from "@/components/auth/AuthBrandHeader";
import { EmailOtpVerificationView } from "@/components/auth/EmailOtpVerificationView";
import { FormField } from "@/components/auth/FormField";
import { VendorAuthButton } from "@/components/auth/VendorAuthButton";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  clearAuthError,
  clearPendingVerification,
  loginVendorThunk,
  requestLoginOtpThunk,
  resendVendorOtpThunk,
} from "@/store/slices/vendorAuthSlice";
import { router } from "expo-router";
import { useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  SafeAreaProvider,
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { getBottomSafePadding } from "@/utils/layout";
import { showPlatformAlert } from "@/utils/platformAlert";
import { VendorRegisterView } from "./vendorregister";

export default function VendorLoginScreen() {
  const insets = useSafeAreaInsets();
  const dispatch = useAppDispatch();
  const {
    isSubmitting,
    isResendingOtp,
    error: authError,
    pendingVerification,
  } = useAppSelector((state) => state.vendorAuth);
  const [loginMode, setLoginMode] = useState<"password" | "otp">("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showRegister, setShowRegister] = useState(false);
  const [showOtpModal, setShowOtpModal] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const errorMessage = validationError ?? authError;

  const clearErrors = () => {
    if (validationError) setValidationError(null);
    if (authError) dispatch(clearAuthError());
  };

  const handleSelectLoginMode = (nextMode: "password" | "otp") => {
    if (loginMode === nextMode || isSubmitting) return;
    setLoginMode(nextMode);
    clearErrors();
    dispatch(clearPendingVerification());
  };

  const handleSignIn = async () => {
    clearErrors();
    const cleanEmail = email.trim().toLowerCase();

    if (loginMode === "otp") {
      if (!cleanEmail) {
        setValidationError("Please enter your Email Address to receive a login OTP.");
        return;
      }

      const result = await dispatch(requestLoginOtpThunk({ email: cleanEmail }));
      if (requestLoginOtpThunk.fulfilled.match(result)) {
        setShowOtpModal(true);
      }
      return;
    }

    if (!cleanEmail || !password) {
      setValidationError("Please enter both Email Address and Password.");
      return;
    }

    const result = await dispatch(
      loginVendorThunk({
        email: cleanEmail,
        password,
      })
    );

    if (loginVendorThunk.fulfilled.match(result)) {
      router.replace("/(vendor)/dashboard");
    }
  };

  const handleForgotPassword = () => {
    showPlatformAlert(
      "Password Recovery",
      "Password reset support is handled through Mofinn administrator verification."
    );
  };

  const handleCloseRegister = () => {
    clearErrors();
    dispatch(clearPendingVerification());
    setShowRegister(false);
  };

  const handleRegisterSuccess = () => {
    setShowRegister(false);
    setTimeout(() => {
      router.replace("/(vendor)/dashboard");
    }, 50);
  };

  const handleOpenPendingVerification = () => {
    if (!pendingVerification) return;
    setShowOtpModal(true);
    void dispatch(resendVendorOtpThunk({ email: pendingVerification.email }));
  };

  const handleCloseOtpModal = () => {
    setShowOtpModal(false);
    dispatch(clearPendingVerification());
  };

  const handleOtpVerified = () => {
    setShowOtpModal(false);
    setTimeout(() => {
      router.replace("/(vendor)/dashboard");
    }, 50);
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: getBottomSafePadding(insets) },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.formSection}>
            <AuthBrandHeader tagline="Sign in to access your vendor dashboard, wallet ledger, and instant settlements." />

            <View style={styles.modeSwitch}>
              <Pressable
                style={[
                  styles.modeTab,
                  loginMode === "password" ? styles.modeTabActive : null,
                ]}
                onPress={() => handleSelectLoginMode("password")}
                disabled={isSubmitting}
              >
                <Text
                  style={[
                    styles.modeTabText,
                    loginMode === "password" ? styles.modeTabTextActive : null,
                  ]}
                >
                  Password
                </Text>
              </Pressable>

              <Pressable
                style={[
                  styles.modeTab,
                  loginMode === "otp" ? styles.modeTabActive : null,
                ]}
                onPress={() => handleSelectLoginMode("otp")}
                disabled={isSubmitting}
              >
                <Text
                  style={[
                    styles.modeTabText,
                    loginMode === "otp" ? styles.modeTabTextActive : null,
                  ]}
                >
                  Login with OTP
                </Text>
              </Pressable>
            </View>

            <FormField
              label="Email Address *"
              value={email}
              onChangeText={(text) => {
                setEmail(text);
                clearErrors();
                if (pendingVerification) dispatch(clearPendingVerification());
              }}
              placeholder="vendor@example.com"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              editable={!isSubmitting}
            />

            {loginMode === "password" ? (
              <>
                <FormField
                  label="Password *"
                  value={password}
                  onChangeText={(text) => {
                    setPassword(text);
                    clearErrors();
                  }}
                  placeholder="••••••••"
                  isPassword
                  autoCapitalize="none"
                  editable={!isSubmitting}
                />

                <View style={styles.forgotRow}>
                  <Pressable onPress={handleForgotPassword} hitSlop={8}>
                    <Text style={styles.forgotText}>Forgot password?</Text>
                  </Pressable>
                </View>
              </>
            ) : (
              <View style={styles.otpHintBox}>
                <Text style={styles.otpHintText}>
                  We will send a 6-digit login OTP to your verified Mofinn email address.
                </Text>
              </View>
            )}

            {errorMessage && !showOtpModal ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{errorMessage}</Text>
                {pendingVerification?.purpose === "verification" && !showRegister ? (
                  <Pressable
                    style={styles.verifyNowBtn}
                    onPress={handleOpenPendingVerification}
                    disabled={isResendingOtp}
                  >
                    <Text style={styles.verifyNowText}>
                      {isResendingOtp
                        ? "Sending OTP..."
                        : "Send OTP & Verify Email"}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}

            <VendorAuthButton
              title={loginMode === "otp" ? "Send Login OTP" : "Sign In"}
              onPress={handleSignIn}
              loading={isSubmitting}
            />

            <View style={styles.registerFooter}>
              <Text style={styles.footerPrompt}>New vendor on Mofinn?</Text>
              <Pressable
                onPress={() => {
                  clearErrors();
                  dispatch(clearPendingVerification());
                  setShowRegister(true);
                }}
                disabled={isSubmitting}
                hitSlop={8}
              >
                <Text style={styles.footerAction}>Register</Text>
              </Pressable>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <Modal
        visible={showRegister}
        animationType="slide"
        onRequestClose={handleCloseRegister}
      >
        <SafeAreaProvider>
          <VendorRegisterView
            onSwitchToLogin={handleCloseRegister}
            onRegisterSuccess={handleRegisterSuccess}
          />
        </SafeAreaProvider>
      </Modal>

      <Modal
        visible={showOtpModal && pendingVerification !== null}
        animationType="slide"
        onRequestClose={handleCloseOtpModal}
      >
        <SafeAreaProvider>
          {pendingVerification ? (
            <EmailOtpVerificationView
              pending={pendingVerification}
              onVerified={handleOtpVerified}
              onBack={handleCloseOtpModal}
              backLabel="Back to Sign In"
            />
          ) : null}
        </SafeAreaProvider>
      </Modal>
    </SafeAreaView>
  );
}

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
    paddingBottom: 96,
  },
  formSection: {
    width: "100%",
  },
  modeSwitch: {
    flexDirection: "row",
    backgroundColor: "#F3F4F6",
    borderRadius: 12,
    padding: 4,
    marginBottom: 18,
    gap: 4,
  },
  modeTab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  modeTabActive: {
    backgroundColor: "#FFFFFF",
    shadowColor: "#111827",
    shadowOpacity: 0.06,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  modeTabText: {
    fontSize: 13.5,
    fontWeight: "600",
    color: "#6B7280",
  },
  modeTabTextActive: {
    color: "#2621F3",
    fontWeight: "700",
  },
  otpHintBox: {
    backgroundColor: "#EEF2FF",
    borderWidth: 1,
    borderColor: "#C7D2FE",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 16,
  },
  otpHintText: {
    color: "#1E1B4B",
    fontSize: 13,
    fontWeight: "500",
  },
  forgotRow: {
    alignItems: "flex-end",
    marginTop: -6,
    marginBottom: 14,
  },
  forgotText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#2621F3",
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
  verifyNowBtn: {
    marginTop: 8,
    alignSelf: "flex-start",
    backgroundColor: "#2621F3",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  verifyNowText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "600",
  },
  registerFooter: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    marginTop: 22,
    gap: 6,
  },
  footerPrompt: {
    fontSize: 14,
    color: "#6B7280",
  },
  footerAction: {
    fontSize: 14,
    fontWeight: "700",
    color: "#2621F3",
  },
});
