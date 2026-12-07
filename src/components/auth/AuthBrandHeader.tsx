import { Image } from "expo-image";
import React from "react";
import { StyleSheet, Text, View } from "react-native";

const LOGO_SOURCE = require("../../../assets/images/moffinlogo.png");

interface AuthBrandHeaderProps {
  tagline: string;
  topRight?: React.ReactNode;
}

/**
 * Shared top-left Moffin brand logo and tagline header for vendor auth screens.
 */
export const AuthBrandHeader: React.FC<AuthBrandHeaderProps> = ({
  tagline,
  topRight,
}) => {
  return (
    <View style={styles.container}>
      <View style={styles.logoRow}>
        <View style={styles.logoClip}>
          <Image
            source={LOGO_SOURCE}
            style={styles.logo}
            contentFit="contain"
            accessibilityLabel="Mofinn logo"
          />
        </View>
        {topRight ? <View style={styles.topRight}>{topRight}</View> : null}
      </View>
      <Text style={styles.tagline}>{tagline}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: "100%",
    marginBottom: 22,
  },
  logoRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  logoClip: {
    width: 112,
    height: 82,
    justifyContent: "center",
    alignItems: "flex-start",
    overflow: "hidden",
  },
  logo: {
    width: 120,
    height: 120,
    marginLeft: -16,
  },
  topRight: {
    marginLeft: 12,
  },
  tagline: {
    fontSize: 15,
    lineHeight: 22,
    color: "#1F2937",
    fontWeight: "400",
  },
});
