import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { CountryCodeOption } from "@/constants/countryCodes";

interface PhoneCountryFieldProps {
  label: string;
  country: CountryCodeOption;
  value: string;
  onChangeText: (text: string) => void;
  onPressCountry: () => void;
  placeholder?: string;
}

/**
 * Shared phone number input with interactive country dial code picker trigger.
 */
export const PhoneCountryField: React.FC<PhoneCountryFieldProps> = ({
  label,
  country,
  value,
  onChangeText,
  onPressCountry,
  placeholder = "9876543210",
}) => {
  const [focused, setFocused] = useState(false);

  return (
    <View style={styles.wrapper}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.container, focused && styles.containerFocused]}>
        <Pressable
          style={styles.countryTrigger}
          onPress={onPressCountry}
          accessibilityRole="button"
          accessibilityLabel={`Select country code, current ${country.name} ${country.dialCode}`}
        >
          <Text style={styles.flag}>{country.flag}</Text>
          <Text style={styles.dialCode}>{country.dialCode}</Text>
          <Ionicons name="chevron-down" size={14} color="#6B7280" />
        </Pressable>

        <View style={styles.divider} />

        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor="#6B7280"
          keyboardType="phone-pad"
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={styles.input}
        />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    marginBottom: 16,
  },
  label: {
    fontSize: 13,
    fontWeight: "500",
    color: "#9CA3AF",
    marginBottom: 7,
  },
  container: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F3F4F6",
    borderRadius: 10,
    minHeight: 50,
    borderWidth: 1,
    borderColor: "transparent",
    overflow: "hidden",
  },
  containerFocused: {
    borderColor: "#2621F3",
    backgroundColor: "#F8FAFC",
  },
  countryTrigger: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    height: 50,
    gap: 5,
  },
  flag: {
    fontSize: 18,
  },
  dialCode: {
    fontSize: 14,
    fontWeight: "600",
    color: "#111827",
  },
  divider: {
    width: 1,
    height: 24,
    backgroundColor: "#E5E7EB",
  },
  input: {
    flex: 1,
    fontSize: 15,
    color: "#111827",
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
});
