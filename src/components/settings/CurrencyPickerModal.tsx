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
import {
  ALL_CURRENCIES,
  type CurrencyOption,
} from "@/constants/currencies";

interface CurrencyPickerModalProps {
  visible: boolean;
  selectedCode: string;
  defaultCode?: string;
  title?: string;
  subtitle?: string;
  onSelect: (currency: CurrencyOption) => void;
  onClose: () => void;
}

/**
 * Searchable modal list of world currencies for global or Balance Hero Card selection.
 */
export const CurrencyPickerModal: React.FC<CurrencyPickerModalProps> = ({
  visible,
  selectedCode,
  defaultCode,
  title = "Select Currency",
  subtitle,
  onSelect,
  onClose,
}) => {
  const [query, setQuery] = useState("");

  const filteredCurrencies = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return ALL_CURRENCIES;
    return ALL_CURRENCIES.filter(
      (item) =>
        item.code.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.symbol.toLowerCase().includes(q) ||
        (item.searchTerms ? item.searchTerms.toLowerCase().includes(q) : false)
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
      <SafeAreaView style={styles.container} edges={["top", "left", "right", "bottom"]}>
        <View style={styles.header}>
          <View style={styles.headerTextWrap}>
            <Text style={styles.title}>{title}</Text>
            {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
          </View>
          <Pressable onPress={handleClose} hitSlop={10} style={styles.closeBtn}>
            <Ionicons name="close" size={22} color="#0F172A" />
          </Pressable>
        </View>

        <View style={styles.searchWrap}>
          <Ionicons name="search-outline" size={18} color="#64748B" />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search currency code, name or country..."
            placeholderTextColor="#94A3B8"
            style={styles.searchInput}
            autoCapitalize="none"
            autoCorrect={false}
          />
          {query.length > 0 ? (
            <Pressable onPress={() => setQuery("")} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color="#94A3B8" />
            </Pressable>
          ) : null}
        </View>

        <FlatList
          data={filteredCurrencies}
          keyExtractor={(item) => item.code}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.listContent}
          initialNumToRender={24}
          renderItem={({ item }) => {
            const isSelected = item.code === selectedCode;
            const isCountryDefault = Boolean(
              defaultCode && item.code === defaultCode
            );

            return (
              <Pressable
                style={({ pressed }) => [
                  styles.row,
                  isSelected ? styles.rowSelected : null,
                  pressed ? styles.rowPressed : null,
                ]}
                onPress={() => {
                  setQuery("");
                  onSelect(item);
                }}
              >
                <Text style={styles.flag}>{item.flag}</Text>
                <View style={styles.metaWrap}>
                  <View style={styles.codeRow}>
                    <Text style={styles.currencyCode}>{item.code}</Text>
                    <Text style={styles.currencySymbol}>({item.symbol})</Text>
                    {isCountryDefault ? (
                      <View style={styles.defaultBadge}>
                        <Text style={styles.defaultBadgeText}>Default</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.currencyName} numberOfLines={1}>
                    {item.name}
                  </Text>
                </View>

                {isSelected ? (
                  <Ionicons name="checkmark-circle" size={20} color="#2621F3" />
                ) : null}
              </Pressable>
            );
          }}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={styles.emptyText}>No matching currency found</Text>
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
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#E2E8F0",
  },
  headerTextWrap: {
    flex: 1,
    paddingRight: 10,
  },
  title: {
    fontSize: 17,
    fontWeight: "800",
    color: "#0F172A",
  },
  subtitle: {
    fontSize: 12,
    color: "#64748B",
    marginTop: 2,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
  },
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F1F5F9",
    marginHorizontal: 18,
    marginVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 12,
    height: 44,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: "#0F172A",
  },
  listContent: {
    paddingHorizontal: 18,
    paddingBottom: 32,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E2E8F0",
    gap: 12,
  },
  rowSelected: {
    backgroundColor: "#EEF2FF",
  },
  rowPressed: {
    opacity: 0.75,
  },
  flag: {
    fontSize: 22,
  },
  metaWrap: {
    flex: 1,
    gap: 2,
  },
  codeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  currencyCode: {
    fontSize: 14.5,
    fontWeight: "800",
    color: "#0F172A",
  },
  currencySymbol: {
    fontSize: 12.5,
    fontWeight: "600",
    color: "#475569",
  },
  defaultBadge: {
    backgroundColor: "#ECFDF5",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  defaultBadgeText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#047857",
  },
  currencyName: {
    fontSize: 12.5,
    color: "#64748B",
  },
  emptyBox: {
    paddingVertical: 40,
    alignItems: "center",
  },
  emptyText: {
    fontSize: 14,
    color: "#64748B",
  },
});
