"use client"
import React, { useLayoutEffect, useRef } from "react"
import { createInput } from "@gluestack-ui/core/input/creator"
import { Platform, View, Pressable, TextInput } from "react-native"
import { tva, withStyleContext, useStyleContext } from "@gluestack-ui/utils/nativewind-utils"
import { cssInterop } from "nativewind"
import type { VariantProps } from "@gluestack-ui/utils/nativewind-utils"
import { PrimitiveIcon, UIIcon } from "@gluestack-ui/core/icon/creator"
import { useTheme } from "@/hooks/useTheme"
import { plateShadow } from "@/theme"

const SCOPE = "INPUT"

const UIInput = createInput({
  Root: withStyleContext(View, SCOPE),
  Icon: UIIcon,
  Slot: Pressable,
  Input: TextInput,
})

cssInterop(PrimitiveIcon, {
  className: {
    target: "style",
    nativeStyleToProp: {
      height: true,
      width: true,
      fill: true,
      color: "classNameColor",
      stroke: true,
    },
  },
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

      rounded:
        "rounded-none border data-[invalid=true]:border-error-700 data-[invalid=true]:hover:border-error-700 data-[invalid=true]:data-[focus=true]:border-error-700 data-[invalid=true]:data-[focus=true]:hover:border-error-700 data-[invalid=true]:data-[disabled=true]:hover:border-error-700 data-[focus=true]:web:ring-0 data-[invalid=true]:web:ring-0",
    },
  },
})

const inputIconStyle = tva({
  base: "justify-center items-center text-typography-400 fill-none",
  parentVariants: {
    size: {
      "2xs": "h-3 w-3",
      xs: "h-3.5 w-3.5",
      sm: "h-4 w-4",
      md: "h-[18px] w-[18px]",
      lg: "h-5 w-5",
      xl: "h-6 w-6",
    },
  },
})

const inputSlotStyle = tva({
  base: "justify-center items-center web:disabled:cursor-not-allowed",
})

const inputFieldStyle = tva({
  base: "flex-1 text-typography-900 py-0 px-3 placeholder:text-typography-500 h-full ios:leading-[0px] web:cursor-text web:data-[disabled=true]:cursor-not-allowed font-mono",

  parentVariants: {
    variant: {
      underlined: "web:outline-0 web:outline-none px-0",
      outline: "web:outline-0 web:outline-none",
      rounded: "web:outline-0 web:outline-none px-4",
    },

    size: {
      "2xs": "text-2xs",
      xs: "text-xs",
      sm: "text-sm",
      md: "text-base",
      lg: "text-lg",
      xl: "text-xl",
      "2xl": "text-2xl",
      "3xl": "text-3xl",
      "4xl": "text-4xl",
      "5xl": "text-5xl",
      "6xl": "text-6xl",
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

type IInputIconProps = React.ComponentProps<typeof UIInput.Icon> &
  VariantProps<typeof inputIconStyle> & {
    className?: string
    height?: number
    width?: number
  }

const InputIcon = React.forwardRef<React.ComponentRef<typeof UIInput.Icon>, IInputIconProps>(
  function InputIcon({ className, size, ...props }, ref) {
    const { size: parentSize } = useStyleContext(SCOPE)

    if (typeof size === "number") {
      return (
        <UIInput.Icon
          ref={ref}
          {...props}
          className={inputIconStyle({ class: className })}
          size={size}
        />
      )
    } else if ((props.height !== undefined || props.width !== undefined) && size === undefined) {
      return <UIInput.Icon ref={ref} {...props} className={inputIconStyle({ class: className })} />
    }
    return (
      <UIInput.Icon
        ref={ref}
        {...props}
        className={inputIconStyle({
          parentVariants: {
            size: parentSize,
          },
          class: className,
        })}
      />
    )
  },
)

type IInputSlotProps = React.ComponentProps<typeof UIInput.Slot> &
  VariantProps<typeof inputSlotStyle> & { className?: string }

const InputSlot = React.forwardRef<React.ComponentRef<typeof UIInput.Slot>, IInputSlotProps>(
  function InputSlot({ className, ...props }, ref) {
    return (
      <UIInput.Slot
        ref={ref}
        {...props}
        className={inputSlotStyle({
          class: className,
        })}
      />
    )
  },
)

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
    if (node && typeof document !== "undefined" && document.activeElement !== node) {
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
InputIcon.displayName = "InputIcon"
InputSlot.displayName = "InputSlot"
InputField.displayName = "InputField"

export { Input, InputField, InputIcon, InputSlot }
