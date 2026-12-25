"use client"
import React, { useLayoutEffect, useRef } from "react"
import { createInput } from "@gluestack-ui/core/input/creator"
import { Platform, View, Pressable, TextInput } from "react-native"
import { tva, withStyleContext, useStyleContext } from "@gluestack-ui/utils/nativewind-utils"
import type { VariantProps } from "@gluestack-ui/utils/nativewind-utils"
import { UIIcon } from "@gluestack-ui/core/icon/creator"
import { useTheme } from "@/hooks/useTheme"
import { plateShadow } from "@/theme"

const SCOPE = "INPUT"

const UIInput = createInput({
  Root: withStyleContext(View, SCOPE),
  Icon: UIIcon,
  Slot: Pressable,
  Input: TextInput,
})

const inputStyle = tva({
  // No bg-background-50 here: the plated style below paints the theme surface
  // directly. A class-resolved background can go transparent on native,
  // which lets this input's own plate shadow show through the field.
  base: "border-background-300 flex-row overflow-hidden content-center data-[hover=true]:border-outline-400 data-[focus=true]:border-primary-500 data-[focus=true]:hover:border-primary-500 data-[disabled=true]:opacity-50 data-[disabled=true]:hover:border-background-300 items-center rounded-none border",

  variants: {
    size: {
      xl: "h-12 rounded-none",
      lg: "h-11 rounded-none",
      md: "h-10 rounded-none",
      sm: "h-9 rounded-none",
    },

    variant: {
      underlined:
        "rounded-none border-0 border-b border-outline-200 data-[invalid=true]:border-b-2 data-[invalid=true]:border-error-700 data-[invalid=true]:hover:border-error-700 data-[invalid=true]:data-[focus=true]:border-error-700 data-[invalid=true]:data-[focus=true]:hover:border-error-700 data-[invalid=true]:data-[disabled=true]:hover:border-error-700",

      outline:
        "rounded-none border data-[invalid=true]:border-error-700 data-[invalid=true]:hover:border-error-700 data-[invalid=true]:data-[focus=true]:border-error-700 data-[invalid=true]:data-[focus=true]:hover:border-error-700 data-[invalid=true]:data-[disabled=true]:hover:border-error-700 data-[focus=true]:web:ring-0 data-[invalid=true]:web:ring-0",
    },
  },
})

const inputFieldStyle = tva({
  base: "flex-1 text-typography-900 py-0 px-3 placeholder:text-typography-500 h-full ios:leading-[0px] web:cursor-text web:data-[disabled=true]:cursor-not-allowed font-mono",

  parentVariants: {
    variant: {
      underlined: "web:outline-0 web:outline-none px-0",
      outline: "web:outline-0 web:outline-none",
    },

    size: {
      "2xs": "text-2xs",
      xs: "text-xs",
      sm: "text-sm",
      md: "text-base",
      lg: "text-lg",
      xl: "text-xl",
      "2xl": "text-2xl",
    },
  },
})

type IInputProps = React.ComponentProps<typeof UIInput> &
  VariantProps<typeof inputStyle> & { className?: string }
const Input = React.forwardRef<React.ComponentRef<typeof UIInput>, IInputProps>(function Input(
  { className, variant = "outline", size = "md", style, ...props },
  ref,
) {
  const { colors } = useTheme()
  const plated = variant !== "underlined"
  return (
    <UIInput
      ref={ref}
      {...props}
      style={[
        plated ? plateShadow(colors) : null,
        plated ? { backgroundColor: colors.surface } : null,
        style,
      ]}
      className={inputStyle({ variant, size, class: className })}
      context={{ variant, size }}
    />
  )
})

type IInputFieldProps = React.ComponentProps<typeof UIInput.Input> &
  VariantProps<typeof inputFieldStyle> & { className?: string }

const InputField = React.forwardRef<TextInput, IInputFieldProps>(function InputField(
  { className, accessibilityLabel, style, ...props },
  ref,
) {
  const { colors } = useTheme()
  const { variant: parentVariant, size: parentSize } = useStyleContext(SCOPE)
  const hostRef = useRef<TextInput | React.ComponentProps<typeof UIInput.Input> | null>(null)
  const ariaLabel = accessibilityLabel ?? props["aria-label"]

  useLayoutEffect(() => {
    if (Platform.OS !== "web" || props.value == null) return
    const node = hostRef.current as unknown as HTMLInputElement | null
    // react-native-web 0.21 does not repaint a controlled input whose value
    // changes programmatically until it receives focus. Nudge it only when
    // no other element owns focus, so we never steal focus from another field.
    if (
      node &&
      typeof document !== "undefined" &&
      (!document.activeElement || document.activeElement === document.body)
    ) {
      node.focus()
      node.blur()
    }
  }, [props.value])

  return (
    <UIInput.Input
      ref={(node) => {
        const textInput = node as unknown as TextInput | null
        hostRef.current = textInput
        if (typeof ref === "function") ref(textInput)
        else if (ref) ref.current = textInput
      }}
      {...props}
      aria-label={ariaLabel}
      style={[{ color: colors.text }, style]}
      className={inputFieldStyle({
        parentVariants: {
          variant: parentVariant,
          size: parentSize,
        },
        class: className,
      })}
    />
  )
})

Input.displayName = "Input"
InputField.displayName = "InputField"

export { Input, InputField }
