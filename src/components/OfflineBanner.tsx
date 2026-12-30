import { useNetwork } from "@/context/NetworkContext"
import { useTheme } from "@/hooks/useTheme"
import { BannerShell, BannerText } from "@/components/BannerShell"
import { IconWell } from "@/components/IconWell"

type Props = {
  visible: boolean
  message?: string
}

export function OfflineBanner({
  visible,
  message = "YAZIO unreachable — local diary active",
}: Props) {
  const { isOnline } = useNetwork()
  const { colors } = useTheme()

  if (!visible) return null

  const text = isOnline ? message : "Device offline — logging locally, sync later"

  return (
    <BannerShell className="flex-row items-start justify-center bg-background-warning">
      <IconWell icon="wifi-off" accent={colors.warning} size={28} tone="tint" />
      <BannerText className="flex-shrink">{text}</BannerText>
    </BannerShell>
  )
}
