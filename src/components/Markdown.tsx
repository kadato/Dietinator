import { useCallback, useMemo } from "react"
import { Linking, ScrollView } from "react-native"
import { useRouter } from "expo-router"
import { useTheme } from "@/hooks/useTheme"
import { fonts, borders } from "@/theme"
import type { ColorPalette } from "@/theme"
import { Box } from "@ui/box"
import { Text } from "@ui/text"

/**
 * Lightweight markdown renderer for controlled content (release changelogs
 * and AI assistant responses). Supports headings, bullet/numbered lists, bold,
 * italic, inline code, fenced code, blockquotes, links, GFM pipe tables and
 * horizontal rules.
 */

type InlineToken =
  | { type: "text"; text: string }
  | { type: "bold"; text: string }
  | { type: "italic"; text: string }
  | { type: "code"; text: string }
  | { type: "link"; text: string; url?: string }

type Block =
  | { type: "heading"; level: number; text: string }
  | { type: "list"; ordered: boolean; items: string[] }
  | { type: "code"; code: string }
  | { type: "quote"; text: string }
  | { type: "hr" }
  | { type: "table"; header: string[]; rows: string[][] }
  | { type: "paragraph"; text: string }

const INLINE_PATTERN =
  /(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`|\[[^\]]+\]\((?:[^()\s]+|\([^()\s]*\))+\))/g
const LINK_PATTERN = /^\[([^\]]+)\]\(((?:[^()\s]+|\([^()\s]*\))+)\)$/

function parseInline(source: string): InlineToken[] {
  const tokens: InlineToken[] = []
  let lastIndex = 0
  for (const match of source.matchAll(INLINE_PATTERN)) {
    const index = match.index
    if (index > lastIndex) {
      tokens.push({ type: "text", text: source.slice(lastIndex, index) })
    }
    const token = match[0]
    if (token.startsWith("**")) {
      tokens.push({ type: "bold", text: token.slice(2, -2) })
    } else if (token.startsWith("`")) {
      tokens.push({ type: "code", text: token.slice(1, -1) })
    } else if (token.startsWith("[")) {
      const link = LINK_PATTERN.exec(token)
      tokens.push({
        type: "link",
        text: link?.[1] ?? token,
        url: link?.[2],
      })
    } else {
      tokens.push({ type: "italic", text: token.slice(1, -1) })
    }
    lastIndex = index + token.length
  }
  if (lastIndex < source.length) {
    tokens.push({ type: "text", text: source.slice(lastIndex) })
  }
  return tokens
}

const BULLET = /^[-*]\s+(.*)$/
const NUMBERED = /^\d+\.\s+(.*)$/
const HEADING = /^(#{1,3})\s+(.*)$/
const HR = /^(-{3,}|\*{3,})$/

/** GFM-style pipe table row splitter (controlled AI content, no escaped pipes). */
function splitRow(line: string): string[] | null {
  const trimmed = line.trim()
  if (!trimmed.startsWith("|") || !trimmed.endsWith("|")) return null
  return trimmed
    .slice(1, -1)
    .split("|")
    .map((cell) => cell.trim())
}

/** Separator row like `|---|---|`: every cell is dashes with optional colons. */
function isSeparatorRow(line: string): boolean {
  const trimmed = line.trim()
  if (!trimmed.startsWith("|") || !trimmed.endsWith("|")) return false
  const cells = trimmed.slice(1, -1).split("|")
  return cells.length > 0 && cells.every((cell) => /^\s*:?-+:?\s*$/.test(cell))
}

/** Parse a GFM table starting at `lines[i]`; returns the block or null. */
function parseTable(lines: string[], i: number): { block: Block; next: number } | null {
  const header = splitRow(lines[i])
  if (!header || !isSeparatorRow(lines[i + 1] ?? "")) return null
  const rows: string[][] = []
  let cursor = i + 2
  while (cursor < lines.length) {
    const row = splitRow(lines[cursor])
    if (!row) break
    rows.push(row)
    cursor += 1
  }
  if (rows.length === 0) return null
  return { block: { type: "table", header, rows }, next: cursor }
}

function parseBlocks(source: string): Block[] {
  const lines = source.replace(/\r\n/g, "\n").split("\n")
  const blocks: Block[] = []
  let i = 0
  while (i < lines.length) {
    const trimmed = lines[i].trim()
    if (!trimmed) {
      i += 1
      continue
    }
    if (trimmed.startsWith("```")) {
      const code: string[] = []
      i += 1
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        code.push(lines[i])
        i += 1
      }
      i += 1
      blocks.push({ type: "code", code: code.join("\n") })
      continue
    }
    const heading = HEADING.exec(trimmed)
    if (heading) {
      blocks.push({
        type: "heading",
        level: heading[1].length,
        text: heading[2],
      })
      i += 1
      continue
    }
    if (HR.test(trimmed)) {
      blocks.push({ type: "hr" })
      i += 1
      continue
    }
    if (trimmed.startsWith(">")) {
      const quote: string[] = []
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quote.push(lines[i].trim().replace(/^>\s?/, ""))
        i += 1
      }
      blocks.push({ type: "quote", text: quote.join(" ") })
      continue
    }
    const bullet = BULLET.exec(trimmed)
    const numbered = NUMBERED.exec(trimmed)
    if (bullet || numbered) {
      const ordered = Boolean(numbered)
      const items: string[] = []
      while (i < lines.length) {
        const line = lines[i].trim()
        const item = ordered ? NUMBERED.exec(line) : BULLET.exec(line)
        if (!item) break
        items.push(item[1])
        i += 1
      }
      blocks.push({ type: "list", ordered, items })
      continue
    }
    if (trimmed.startsWith("|")) {
      const table = parseTable(lines, i)
      if (table) {
        blocks.push(table.block)
        i = table.next
        continue
      }
    }
    const paragraph: string[] = [trimmed]
    i += 1
    while (i < lines.length) {
      const line = lines[i].trim()
      if (
        !line ||
        HEADING.test(line) ||
        BULLET.test(line) ||
        NUMBERED.test(line) ||
        HR.test(line) ||
        line.startsWith(">") ||
        line.startsWith("|") ||
        line.startsWith("```")
      ) {
        break
      }
      paragraph.push(line)
      i += 1
    }
    blocks.push({ type: "paragraph", text: paragraph.join(" ") })
  }
  return blocks
}

function InlineText({
  tokens,
  colors,
  onLinkPress,
}: {
  tokens: InlineToken[]
  colors: ColorPalette
  onLinkPress?: (url: string) => void
}) {
  return (
    <>
      {tokens.map((token, index) => {
        switch (token.type) {
          case "bold":
            return (
              <Text key={index} bold style={{ color: colors.text }}>
                {token.text}
              </Text>
            )
          case "italic":
            return (
              <Text key={index} style={{ fontStyle: "italic", color: colors.text }}>
                {token.text}
              </Text>
            )
          case "code":
            return (
              <Text
                key={index}
                style={{
                  fontFamily: fonts.mono,
                  fontSize: 13,
                  backgroundColor: colors.surfaceAlt,
                  paddingHorizontal: 4,
                  paddingVertical: 1,
                  color: colors.primary,
                }}
              >
                {token.text}
              </Text>
            )
          case "link":
            return (
              <Text
                key={index}
                onPress={() => {
                  if (token.url) onLinkPress?.(token.url)
                }}
                accessibilityRole="link"
                accessibilityLabel={token.text}
                style={{
                  color: colors.primary,
                  textDecorationLine: "underline",
                }}
              >
                {token.text}
              </Text>
            )
          default:
            return token.text
        }
      })}
    </>
  )
}

function BlockContent({
  block,
  colors,
  bodySize,
  onLinkPress,
}: {
  block: Block
  colors: ColorPalette
  bodySize: "sm" | "lg"
  onLinkPress?: (url: string) => void
}) {
  // Chat surfaces pass lg so thin mono strokes read as body copy, not fine print.
  const bodyFontSize = bodySize === "lg" ? 16 : 14
  const bodyLineHeight = bodySize === "lg" ? 24 : 20
  switch (block.type) {
    case "heading": {
      const size = block.level === 1 ? "xl" : block.level === 2 ? "lg" : "md"
      return (
        <Text size={size} bold className="mt-1" style={{ color: colors.text }}>
          <InlineText tokens={parseInline(block.text)} colors={colors} onLinkPress={onLinkPress} />
        </Text>
      )
    }
    case "list": {
      const markerWidth = block.ordered
        ? Math.max(16, Math.ceil(`${block.items.length}.`.length * bodyFontSize * 0.65))
        : 16
      return (
        <Box className="gap-1">
          {block.items.map((item, index) => (
            <Box key={index} className="flex-row items-start gap-2">
              <Text
                numberOfLines={1}
                className="text-right"
                style={{
                  width: markerWidth,
                  color: colors.textMuted,
                  fontFamily: fonts.mono,
                  fontSize: bodyFontSize,
                  lineHeight: bodyLineHeight,
                  flexShrink: 0,
                }}
              >
                {block.ordered ? `${index + 1}.` : "-"}
              </Text>
              <Box className="flex-1">
                <Text
                  className="font-mono"
                  style={{
                    color: colors.text,
                    fontFamily: fonts.mono,
                    fontSize: bodyFontSize,
                    lineHeight: bodyLineHeight,
                  }}
                >
                  <InlineText
                    tokens={parseInline(item)}
                    colors={colors}
                    onLinkPress={onLinkPress}
                  />
                </Text>
              </Box>
            </Box>
          ))}
        </Box>
      )
    }
    case "code":
      return (
        <Box
          className="border px-3 py-2"
          style={{
            flexShrink: 1,
            borderWidth: borders.widthThin,
            borderColor: colors.border,
            backgroundColor: colors.surfaceAlt,
          }}
        >
          <Text
            style={{
              fontFamily: fonts.mono,
              fontSize: 13,
              color: colors.text,
              lineHeight: 19,
              flexShrink: 1,
              // web: break the 64-char sha256 line that has no spaces
              // @ts-ignore wordBreak is web-only but RN ignores unknown styles
              wordBreak: "break-all",
            }}
          >
            {block.code}
          </Text>
        </Box>
      )
    case "quote":
      return (
        <Box className="border-l-2 pl-3" style={{ borderLeftColor: colors.border }}>
          <Text
            className="font-mono"
            style={{
              color: colors.textMuted,
              fontFamily: fonts.mono,
              fontSize: bodyFontSize,
              lineHeight: bodyLineHeight,
            }}
          >
            <InlineText
              tokens={parseInline(block.text)}
              colors={colors}
              onLinkPress={onLinkPress}
            />
          </Text>
        </Box>
      )
    case "hr":
      return <Box className="border-t" style={{ borderTopColor: colors.border }} />
    case "table":
      // Phones are 320-380px wide and the assistant loves macro tables.
      // Squeezing 4-5 columns into the bubble makes them unreadable, so the
      // table scrolls sideways instead. Cells keep a 96px floor and stretch
      // to fill the bubble when the table is narrow.
      return (
        <Box
          className="overflow-hidden border"
          style={{ borderWidth: borders.widthThin, borderColor: colors.border }}
        >
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <Box style={{ minWidth: "100%" }}>
              <Box className="flex-row" style={{ backgroundColor: colors.surfaceAlt }}>
                {block.header.map((cell, index) => (
                  <Text
                    key={index}
                    size="xs"
                    bold
                    className="flex-1 px-2 py-1.5"
                    style={{ color: colors.text, minWidth: 96 }}
                  >
                    {cell}
                  </Text>
                ))}
              </Box>
              {block.rows.map((row, rowIndex) => (
                <Box
                  key={rowIndex}
                  className="flex-row border-t"
                  style={{ borderTopColor: colors.border, borderTopWidth: borders.widthThin }}
                >
                  {row.map((cell, cellIndex) => (
                    <Text
                      key={cellIndex}
                      size="xs"
                      className="flex-1 px-2 py-1.5"
                      style={{ color: colors.text, minWidth: 96 }}
                    >
                      {cell}
                    </Text>
                  ))}
                </Box>
              ))}
            </Box>
          </ScrollView>
        </Box>
      )
    default:
      return (
        <Text
          className="font-mono"
          style={{
            color: colors.text,
            fontFamily: fonts.mono,
            fontSize: bodyFontSize,
            lineHeight: bodyLineHeight,
          }}
        >
          <InlineText tokens={parseInline(block.text)} colors={colors} onLinkPress={onLinkPress} />
        </Text>
      )
  }
}

export function Markdown({
  source,
  bodySize = "sm",
  onLinkPress,
}: {
  source: string
  bodySize?: "sm" | "lg"
  onLinkPress?: (url: string) => boolean | void
}) {
  const { colors } = useTheme()
  const router = useRouter()
  const blocks = useMemo(() => parseBlocks(source), [source])

  const handleLinkPress = useCallback(
    (url: string) => {
      if (onLinkPress && onLinkPress(url)) return
      if (url.startsWith("/")) {
        router.push(url as never)
        return
      }
      Linking.openURL(url).catch(() => undefined)
    },
    [onLinkPress, router],
  )

  return (
    <Box className="w-full min-w-0 gap-2">
      {blocks.map((block, index) => (
        <BlockContent
          key={index}
          block={block}
          colors={colors}
          bodySize={bodySize}
          onLinkPress={handleLinkPress}
        />
      ))}
    </Box>
  )
}
