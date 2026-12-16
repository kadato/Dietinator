import type { ComponentProps, ReactNode } from "react"
import { borders } from "@/theme"
import { Feather } from "@expo/vector-icons"
import { useTheme } from "@/hooks/useTheme"
import { useLayout } from "@/hooks/useLayout"
import { Box } from "@ui/box"
import { Text } from "@ui/text"
import { Plate } from "@/components/Plate"
import { IconWell } from "@/components/IconWell"

type IconName = ComponentProps<typeof Feather>["name"]

type Props = {
  icon: IconName
  /** Icon color; defaults to the theme primary. */
  iconColor?: string
  title: string
  message?: string
  /** Extra content below the message, for example a primary action button. */
  action?: ReactNode
  /**
   * Large is default. A 48px square icon well with a bold title, used for
   * whole-list empty states. Compact uses a 44px square icon well with an
   * sm muted line, used inside cards.
   */
  variant?: "large" | "compact"
  /** Extra classes for the wrapper, for example mt-12 or pt-14. */
  className?: string
}

/**
 * The app's single empty-state visual language.
 */
export function EmptyState({
  icon,
  iconColor,
  title,
  message,
  action,
  variant = "large",
  className = "",
}: Props) {
  const { colors } = useTheme()
  const { isWide } = useLayout()
  const tint = iconColor ?? colors.primary

  if (variant === "compact") {
    return (
      <Box className={`items-center px-6 py-8 ${className}`}>
        <IconWell icon={icon} accent={tint} size={44} tone="surface" plated />
        <Text
          size="sm"
          className="mt-3 max-w-[420px] text-center leading-5"
          style={{ color: colors.text, fontWeight: "700" }}
        >
          {title}
        </Text>
        {message && message !== title ? (
          <Text
            size="sm"
            className="mt-1 max-w-[420px] text-center leading-5"
            style={{ color: colors.textMuted }}
          >
            {message}
          </Text>
        ) : null}
        {action ? <Box className="mt-4">{action}</Box> : null}
      </Box>
    )
  }

  const content = (
    <>
      <IconWell icon={icon} accent={tint} size={48} tone="surface" plated />
      <Text
        size="lg"
        className="mt-3 text-center"
        style={{ color: colors.text, fontWeight: "700" }}
      >
        {title}
      </Text>
      {message ? (
        <Text
          size="sm"
          className="mt-1.5 max-w-[420px] text-center leading-5"
          style={{ color: colors.textMuted }}
        >
          {message}
        </Text>
      ) : null}
      {action ? <Box className="mt-3">{action}</Box> : null}
    </>
  )

  if (!isWide) {
    return <Box className={`items-center px-6 pb-6 ${className}`}>{content}</Box>
  }

  return (
    <Plate className={`mx-auto w-full max-w-[720px] ${className}`}>
      <Box
        className="items-center border p-8"
        style={{
          borderWidth: borders.width,
          borderColor: colors.border,
          backgroundColor: colors.surface,
        }}
      >
        {content}
      </Box>
    </Plate>
  )
}
