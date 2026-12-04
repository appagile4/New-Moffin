import { Ionicons } from "@expo/vector-icons";
import React, { useMemo, useState } from "react";
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ALL_COUNTRIES, CountryCodeOption } from "@/constants/countryCodes";

interface CountryCodePickerModalProps {
  visible: boolean;
  selectedIso2: string;
  title?: string;
  onSelect: (country: CountryCodeOption) => void;
  onClose: () => void;
}

/**
 * Searchable modal list allowing selection of any world country dial code.
 */
export const CountryCodePickerModal: React.FC<CountryCodePickerModalProps> = ({
  visible,
  selectedIso2,
  title = "Select Country Code",
  onSelect,
  onClose,
}) => {
  const [query, setQuery] = useState("");

  const filteredCountries = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return ALL_COUNTRIES;
    return ALL_COUNTRIES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.iso2.toLowerCase().includes(q) ||
        c.dialCode.toLowerCase().includes(q)
    );
  }, [query]);

  const handleClose = () => {
    setQuery("");
    onClose();
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={handleClose}
    >
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>{title}</Text>
          <Pressable onPress={handleClose} hitSlop={10} style={styles.closeBtn}>
            <Ionicons name="close" size={24} color="#111827" />
          </Pressable>
        </View>

        <View style={styles.searchWrap}>
          <Ionicons name="search-outline" size={18} color="#6B7280" />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search country name, ISO or +code..."
            placeholderTextColor="#9CA3AF"
            style={styles.searchInput}
            autoCapitalize="none"
            autoCorrect={false}
          />
          {query.length > 0 ? (
            <Pressable onPress={() => setQuery("")} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color="#9CA3AF" />
            </Pressable>
          ) : null}
        </View>

        <FlatList
          data={filteredCountries}
          keyExtractor={(item) => `${item.iso2}-${item.dialCode}`}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => {
            const isSelected = item.iso2 === selectedIso2;
            return (
              <Pressable
                style={[styles.row, isSelected && styles.rowSelected]}
                onPress={() => {
                  setQuery("");
                  onSelect(item);
                }}
              >
                <Text style={styles.flag}>{item.flag}</Text>
                <View style={styles.nameWrap}>
                  <Text style={styles.countryName}>{item.name}</Text>
                  <Text style={styles.isoLabel}>{item.iso2}</Text>
                </View>
                <Text style={styles.dialCode}>{item.dialCode}</Text>
                {isSelected ? (
                  <Ionicons name="checkmark-circle" size={20} color="#2621F3" />
                ) : null}
              </Pressable>
            );
          }}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={styles.emptyText}>No matching country found</Text>
            </View>
          }
        />
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#F3F4F6",
  },
  title: {
    fontSize: 17,
    fontWeight: "700",
    color: "#111827",
  },
  closeBtn: {
    padding: 4,
  },
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F3F4F6",
    marginHorizontal: 20,
    marginVertical: 14,
    paddingHorizontal: 14,
    borderRadius: 10,
    height: 46,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    color: "#111827",
  },
  listContent: {
    paddingHorizontal: 20,
    paddingBottom: 112,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 13,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#F9FAFB",
    gap: 12,
  },
  rowSelected: {
    backgroundColor: "#EEF2FF",
  },
  flag: {
    fontSize: 22,
  },
  nameWrap: {
    flex: 1,
  },
  countryName: {
    fontSize: 15,
    fontWeight: "500",
    color: "#111827",
  },
  isoLabel: {
    fontSize: 12,
    color: "#9CA3AF",
    marginTop: 1,
  },
  dialCode: {
    fontSize: 15,
    fontWeight: "600",
    color: "#374151",
  },
  emptyBox: {
    paddingVertical: 40,
    alignItems: "center",
  },
  emptyText: {
    color: "#9CA3AF",
    fontSize: 14,
  },
});
