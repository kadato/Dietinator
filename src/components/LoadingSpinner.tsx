import { useEffect, useMemo } from "react"
import { radii } from "@/theme"
import { Animated, Easing, Platform, StyleSheet, View } from "react-native"
import { useReduceMotion } from "@/hooks/useReduceMotion"
import { useTheme } from "@/hooks/useTheme"

/**
 * Single thick progress arc that sweeps the square perimeter. The previous
 * two-line well (track + stepping edge) read as two separate strokes; now
 * one 270° arc (`borderTopColor transparent`) rotates continuously, leaving
 * a clear gap for progress.
 */
export function LoadingSpinner({ size = 32 }: { size?: number }) {
  const { colors } = useTheme()
  const reduceMotion = useReduceMotion()
  const spin = useMemo(() => new Animated.Value(0), [])

  useEffect(() => {
    if (reduceMotion) return
    const loop = Animated.loop(
      Animated.timing(spin, {
        toValue: 1,
        duration: 900,
        easing: Easing.linear,
        useNativeDriver: Platform.OS !== "web",
      }),
    )
    loop.start()
    return () => loop.stop()
  }, [reduceMotion, spin])

  const rotate = spin.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "360deg"],
  })

  const thickness = Math.max(Math.round(size * 0.12), 4)

  if (reduceMotion) {
    return (
      <View
        style={[
          styles.track,
          {
            width: size,
            height: size,
            borderWidth: thickness,
            borderColor: colors.primary,
          },
        ]}
        accessibilityRole="progressbar"
        accessibilityLabel="Loading"
      />
    )
  }

  return (
    <View
      style={[styles.container, { width: size, height: size }]}
      accessibilityRole="progressbar"
      accessibilityLabel="Loading"
    >
      <Animated.View
        style={[
          styles.track,
          {
            width: size,
            height: size,
            borderWidth: thickness,
            borderColor: colors.primary,
            borderTopColor: "transparent",
            transform: [{ rotate }],
          },
        ]}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    justifyContent: "center",
  },
  track: {
    borderRadius: radii.none,
    backgroundColor: "transparent",
  },
})
