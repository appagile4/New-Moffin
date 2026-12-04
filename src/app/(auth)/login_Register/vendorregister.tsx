import { AuthBrandHeader } from "@/components/auth/AuthBrandHeader";
import { CountryCodePickerModal } from "@/components/auth/CountryCodePickerModal";
import { EmailOtpVerificationView } from "@/components/auth/EmailOtpVerificationView";
import { FormField } from "@/components/auth/FormField";
import { PhoneCountryField } from "@/components/auth/PhoneCountryField";
import { VendorAuthButton } from "@/components/auth/VendorAuthButton";
import {
  CountryCodeOption,
  detectDeviceDefaultCountry,
} from "@/constants/countryCodes";
import { type ProfilePhotoAsset } from "@/services/vendorAuthApi";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  clearAuthError,
  clearPendingVerification,
  registerVendorThunk,
} from "@/store/slices/vendorAuthSlice";
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router } from "expo-router";
import React, { useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { pickProfilePhotoAsset } from "@/utils/imagePickerHelper";
import { getBottomSafePadding } from "@/utils/layout";
import { showPlatformAlert } from "@/utils/platformAlert";

type PickerTarget = "mobile" | "whatsapp" | null;

interface VendorRegisterViewProps {
  onSwitchToLogin?: () => void;
  onRegisterSuccess?: () => void;
}

/**
 * Vendor Registration screen connected to Main Backend PostgreSQL API.
 */
export const VendorRegisterView: React.FC<VendorRegisterViewProps> = ({
  onSwitchToLogin,
  onRegisterSuccess,
}) => {
  const insets = useSafeAreaInsets();
  const dispatch = useAppDispatch();
  const {
    isSubmitting,
    error: authError,
    pendingVerification,
  } = useAppSelector((state) => state.vendorAuth);
  const initialCountry = detectDeviceDefaultCountry();

  const [photoAsset, setPhotoAsset] = useState<ProfilePhotoAsset | null>(null);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mobileCountry, setMobileCountry] =
    useState<CountryCodeOption>(initialCountry);
  const [mobileNumber, setMobileNumber] = useState("");
  const [whatsappCountry, setWhatsappCountry] =
    useState<CountryCodeOption>(initialCountry);
  const [whatsappNumber, setWhatsappNumber] = useState("");
  const [telegramId, setTelegramId] = useState("");
  const [pickerTarget, setPickerTarget] = useState<PickerTarget>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  const errorMessage = validationError ?? authError;

  const clearErrors = () => {
    if (validationError) setValidationError(null);
    if (authError) dispatch(clearAuthError());
  };

  const handlePickPhoto = async () => {
    if (isSubmitting) return;
    const picked = await pickProfilePhotoAsset();
    if (picked) {
      setPhotoAsset(picked);
    }
  };

  const handleAutoDetectCountry = () => {
    const detected = detectDeviceDefaultCountry();
    setMobileCountry(detected);
    setWhatsappCountry(detected);
    showPlatformAlert(
      "Location Detected",
      `Default country code set to ${detected.flag} ${detected.name} (${detected.dialCode}).`
    );
  };

  const handleContinue = async () => {
    clearErrors();

    if (
      !firstName.trim() ||
      !lastName.trim() ||
      !email.trim() ||
      !password ||
      !mobileNumber.trim()
    ) {
      setValidationError(
        "Please fill in First Name, Last Name, Email, Password, and Mobile Number."
      );
      return;
    }

    if (password.length < 6) {
      setValidationError("Password must be at least 6 characters long.");
      return;
    }

    await dispatch(
      registerVendorThunk({
        payload: {
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          email: email.trim().toLowerCase(),
          password,
          countryIso: mobileCountry.iso2,
          countryCode: mobileCountry.dialCode,
          mobileNumber: mobileNumber.trim(),
          whatsappCountryIso: whatsappCountry.iso2,
          whatsappCountryCode: whatsappCountry.dialCode,
          whatsappNumber: whatsappNumber.trim() || undefined,
          telegramId: telegramId.trim() || undefined,
        },
        photo: photoAsset,
      })
    );
  };

  const handleOtpVerified = () => {
    if (onRegisterSuccess) {
      onRegisterSuccess();
    } else {
      router.replace("/(vendor)/dashboard");
    }
  };

  if (pendingVerification) {
    return (
      <EmailOtpVerificationView
        pending={pendingVerification}
        onVerified={handleOtpVerified}
        onBack={() => dispatch(clearPendingVerification())}
        backLabel="Edit Details / Email"
      />
    );
  }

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
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: getBottomSafePadding(insets) },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <AuthBrandHeader tagline="Create your vendor account to manage wallets, top-ups, and global payouts securely." />

          {/* Profile Image Upload Card */}
          <View style={styles.fieldBlock}>
            <Text style={styles.label}>Profile Image (Optional)</Text>
            <Pressable
              style={[
                styles.profileDropzone,
                photoAsset && styles.profileDropzoneSelected,
              ]}
              onPress={handlePickPhoto}
              accessibilityRole="button"
              accessibilityLabel="Tap to select profile image"
            >
              {photoAsset ? (
                <View style={styles.photoSelectedContent}>
                  <Image
                    source={{ uri: photoAsset.uri }}
                    style={styles.avatarPreviewImage}
                    contentFit="cover"
                  />
                  <Text style={styles.photoSelectedTitle} numberOfLines={1}>
                    {photoAsset.fileName || "profile_photo.jpg"}
                  </Text>
                  <Pressable
                    onPress={(e) => {
                      e.stopPropagation();
                      setPhotoAsset(null);
                    }}
                    hitSlop={8}
                  >
                    <Text style={styles.removePhotoText}>Remove photo</Text>
                  </Pressable>
                </View>
              ) : (
                <View style={styles.photoEmptyContent}>
                  <Ionicons
                    name="cloud-upload-outline"
                    size={26}
                    color="#6B7280"
                  />
                  <Text style={styles.photoPlaceholderText}>
                    Tap to upload profile photo (Optional)
                  </Text>
                </View>
              )}
            </Pressable>
          </View>

          {/* First Name | Last Name 2-column row */}
          <View style={styles.row}>
            <FormField
              label="First Name *"
              value={firstName}
              onChangeText={(text) => {
                setFirstName(text);
                clearErrors();
              }}
              placeholder="John"
              autoCapitalize="words"
              containerStyle={styles.halfField}
              editable={!isSubmitting}
            />
            <FormField
              label="Last Name *"
              value={lastName}
              onChangeText={(text) => {
                setLastName(text);
                clearErrors();
              }}
              placeholder="Doe"
              autoCapitalize="words"
              containerStyle={styles.halfField}
              editable={!isSubmitting}
            />
          </View>

          {/* Email */}
          <FormField
            label="Email Address *"
            value={email}
            onChangeText={(text) => {
              setEmail(text);
              clearErrors();
            }}
            placeholder="john.doe@example.com"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            editable={!isSubmitting}
          />

          {/* Password */}
          <FormField
            label="Password *"
            value={password}
            onChangeText={(text) => {
              setPassword(text);
              clearErrors();
            }}
            placeholder="Min 6 characters"
            isPassword
            autoCapitalize="none"
            editable={!isSubmitting}
          />

          {/* Location Auto-Detection Strip */}
          <View style={styles.locationBar}>
            <Text style={styles.locationText}>
              {mobileCountry.flag} Country: {mobileCountry.name} (
              {mobileCountry.dialCode})
            </Text>
            <Pressable
              style={styles.detectChip}
              onPress={handleAutoDetectCountry}
              hitSlop={6}
            >
              <Ionicons name="locate-outline" size={14} color="#2621F3" />
              <Text style={styles.detectChipText}>Auto-Detect</Text>
            </Pressable>
          </View>

          {/* Mobile Number with Country Code Selector */}
          <PhoneCountryField
            label="Mobile Number *"
            country={mobileCountry}
            value={mobileNumber}
            onChangeText={(text) => {
              setMobileNumber(text);
              clearErrors();
            }}
            onPressCountry={() => setPickerTarget("mobile")}
            placeholder="9876543210"
          />

          {/* WhatsApp Number with Country Code Selector */}
          <PhoneCountryField
            label="WhatsApp Number (Optional)"
            country={whatsappCountry}
            value={whatsappNumber}
            onChangeText={setWhatsappNumber}
            onPressCountry={() => setPickerTarget("whatsapp")}
            placeholder="9876543210"
          />

          {/* Telegram ID */}
          <FormField
            label="Telegram ID (Optional)"
            value={telegramId}
            onChangeText={setTelegramId}
            placeholder="@john_vendor"
            autoCapitalize="none"
            autoCorrect={false}
            editable={!isSubmitting}
          />

          {errorMessage ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{errorMessage}</Text>
            </View>
          ) : null}

          <VendorAuthButton
            title="Continue"
            onPress={handleContinue}
            loading={isSubmitting}
          />

          <View style={styles.footerRow}>
            <Text style={styles.footerPrompt}>Already have an account?</Text>
            <Pressable
              onPress={() => {
                clearErrors();
                if (onSwitchToLogin) {
                  onSwitchToLogin();
                } else {
                  router.replace("/(auth)/login_Register/vendorlogin");
                }
              }}
              disabled={isSubmitting}
              hitSlop={8}
            >
              <Text style={styles.footerAction}>Sign In</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <CountryCodePickerModal
        visible={pickerTarget !== null}
        selectedIso2={
          pickerTarget === "whatsapp"
            ? whatsappCountry.iso2
            : mobileCountry.iso2
        }
        title={
          pickerTarget === "whatsapp"
            ? "WhatsApp Country Code"
            : "Mobile Country Code"
        }
        onSelect={(country) => {
          if (pickerTarget === "whatsapp") {
            setWhatsappCountry(country);
          } else if (pickerTarget === "mobile") {
            setMobileCountry(country);
          }
          setPickerTarget(null);
        }}
        onClose={() => setPickerTarget(null)}
      />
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
    paddingHorizontal: 22,
    paddingTop: 10,
    paddingBottom: 116,
  },
  fieldBlock: {
    marginBottom: 16,
  },
  label: {
    fontSize: 13,
    fontWeight: "500",
    color: "#9CA3AF",
    marginBottom: 7,
  },
  profileDropzone: {
    backgroundColor: "#F3F4F6",
    borderRadius: 12,
    height: 122,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: "transparent",
  },
  profileDropzoneSelected: {
    backgroundColor: "#EEF2FF",
    borderColor: "#C7D2FE",
  },
  photoEmptyContent: {
    alignItems: "center",
    gap: 8,
  },
  photoPlaceholderText: {
    fontSize: 14,
    color: "#6B7280",
    fontWeight: "400",
  },
  photoSelectedContent: {
    alignItems: "center",
    gap: 4,
  },
  avatarPreviewImage: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "#FFFFFF",
    marginBottom: 2,
  },
  photoSelectedTitle: {
    fontSize: 13,
    fontWeight: "600",
    color: "#1E1B4B",
    maxWidth: 220,
  },
  removePhotoText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#DC2626",
  },
  row: {
    flexDirection: "row",
    gap: 12,
  },
  halfField: {
    flex: 1,
  },
  locationBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#F3F4F6",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 16,
    gap: 8,
  },
  locationText: {
    flex: 1,
    fontSize: 13,
    color: "#374151",
    fontWeight: "500",
  },
  detectChip: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    gap: 4,
  },
  detectChipText: {
    fontSize: 12,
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
  footerRow: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    marginTop: 20,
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

export default function VendorRegisterScreen() {
  return <VendorRegisterView />;
}
