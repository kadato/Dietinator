"use client"
import React from "react"
import { createButton } from "@gluestack-ui/core/button/creator"
import {
  tva,
  withStyleContext,
  useStyleContext,
  type VariantProps,
} from "@gluestack-ui/utils/nativewind-utils"
import {
  ActivityIndicator,
  Pressable,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native"
import { UIIcon } from "@gluestack-ui/core/icon/creator"
import { useTheme } from "@/hooks/useTheme"
import { plateShadow } from "@/theme"

const SCOPE = "BUTTON"

const Root = withStyleContext(Pressable, SCOPE)

const UIButton = createButton({
  Root: Root,
  Text,
  Group: View,
  Spinner: ActivityIndicator,
  Icon: UIIcon,
})

const buttonStyle = tva({
  base: "group/button rounded-none border bg-primary-500 flex-row items-center justify-center data-[focus-visible=true]:web:outline-none data-[focus-visible=true]:web:ring-2 data-[disabled=true]:opacity-50 gap-2 border-primary-500",
  variants: {
    action: {
      primary:
        "bg-primary-500 border-primary-500 data-[hover=true]:bg-primary-600 data-[hover=true]:border-primary-600 data-[active=true]:bg-primary-700 data-[active=true]:border-primary-700 data-[focus-visible=true]:web:ring-indicator-info rounded-none border",
      secondary:
        "bg-secondary-500 border-outline-200 data-[hover=true]:bg-secondary-600 data-[hover=true]:border-outline-300 data-[active=true]:bg-secondary-700 data-[active=true]:border-outline-300 data-[focus-visible=true]:web:ring-indicator-info rounded-none border",
      positive:
        "bg-success-500 border-success-500 data-[hover=true]:bg-success-600 data-[hover=true]:border-success-600 data-[active=true]:bg-success-700 data-[active=true]:border-success-700 data-[focus-visible=true]:web:ring-indicator-info rounded-none border",
      negative:
        "bg-error-500 border-error-500 data-[hover=true]:bg-error-600 data-[hover=true]:border-error-600 data-[active=true]:bg-error-700 data-[active=true]:border-error-700 data-[focus-visible=true]:web:ring-indicator-info rounded-none border",
      default:
        "bg-transparent border-transparent data-[hover=true]:bg-background-50 data-[active=true]:bg-background-100 rounded-none border",
    },
    variant: {
      link: "px-0 bg-transparent border-0 data-[hover=true]:bg-transparent data-[active=true]:bg-transparent rounded-none",
      outline:
        "bg-transparent border data-[hover=true]:bg-background-50 data-[active=true]:bg-background-100 rounded-none",
      solid: "rounded-none border",
    },

    size: {
      xs: "px-3.5 h-8 rounded-none",
      sm: "px-4 h-9 rounded-none",
      md: "px-5 h-10 rounded-none",
      lg: "px-6 h-11 rounded-none",
      xl: "px-7 h-12 rounded-none",
    },
  },
})

const buttonTextStyle = tva({
  base: "text-typography-0 font-mono font-normal web:select-none uppercase tracking-widest",
  parentVariants: {
    action: {
      primary:
        "text-primary-600 data-[hover=true]:text-primary-600 data-[active=true]:text-primary-700",
      secondary:
        "text-typography-500 data-[hover=true]:text-typography-600 data-[active=true]:text-typography-700",
      positive:
        "text-success-600 data-[hover=true]:text-success-600 data-[active=true]:text-success-700",
      negative: "text-error-600 data-[hover=true]:text-error-600 data-[active=true]:text-error-700",
    },
    variant: {
      link: "data-[hover=true]:underline data-[active=true]:underline",
      outline: "",
      solid:
        "text-typography-0 data-[hover=true]:text-typography-0 data-[active=true]:text-typography-0",
    },
    size: {
      xs: "text-xs",
      sm: "text-sm",
      md: "text-base",
      lg: "text-lg",
      xl: "text-xl",
    },
  },
  parentCompoundVariants: [
    {
      variant: "solid",
      action: "primary",
      class:
        "text-typography-0 data-[hover=true]:text-typography-0 data-[active=true]:text-typography-0",
    },
    {
      variant: "solid",
      action: "secondary",
      class:
        "text-typography-800 data-[hover=true]:text-typography-800 data-[active=true]:text-typography-800",
    },
    {
      variant: "solid",
      action: "positive",
      class:
        "text-typography-0 data-[hover=true]:text-typography-0 data-[active=true]:text-typography-0",
    },
    {
      variant: "solid",
      action: "negative",
      class:
        "text-typography-0 data-[hover=true]:text-typography-0 data-[active=true]:text-typography-0",
    },
    {
      variant: "outline",
      action: "primary",
      class:
        "text-primary-500 data-[hover=true]:text-primary-500 data-[active=true]:text-primary-500",
    },
    {
      variant: "outline",
      action: "secondary",
      class:
        "text-typography-500 data-[hover=true]:text-primary-600 data-[active=true]:text-typography-700",
    },
    {
      variant: "outline",
      action: "positive",
      class:
        "text-success-600 data-[hover=true]:text-success-600 data-[active=true]:text-success-700",
    },
    {
      variant: "outline",
      action: "negative",
      class: "text-error-600 data-[hover=true]:text-error-600 data-[active=true]:text-error-700",
    },
  ],
})

type IButtonProps = Omit<React.ComponentPropsWithoutRef<typeof UIButton>, "context"> &
  VariantProps<typeof buttonStyle> & {
    className?: string
    /** Sit the key on the hard plate (3px offset in the border ink). */
    plated?: boolean
    style?: StyleProp<ViewStyle>
  }

const Button = React.forwardRef<React.ElementRef<typeof UIButton>, IButtonProps>(
  (
    {
      className,
      variant = "solid",
      size = "md",
      action = "primary",
      plated = false,
      style,
      ...props
    },
    ref,
  ) => {
    const { colors } = useTheme()
    return (
      <UIButton
        ref={ref}
        {...props}
        style={[style, plated ? { ...plateShadow(colors), marginRight: 3, marginBottom: 3 } : null]}
        className={buttonStyle({ variant, size, action, class: className })}
        context={{ variant, size, action }}
      />
    )
  },
)

type IButtonTextProps = React.ComponentPropsWithoutRef<typeof UIButton.Text> &
  VariantProps<typeof buttonTextStyle> & { className?: string }

const ButtonText = React.forwardRef<React.ElementRef<typeof UIButton.Text>, IButtonTextProps>(
  ({ className, variant, size, action, ...props }, ref) => {
    const {
      variant: parentVariant,
      size: parentSize,
      action: parentAction,
    } = useStyleContext(SCOPE)

    return (
      <UIButton.Text
        ref={ref}
        {...props}
        className={buttonTextStyle({
          parentVariants: {
            variant: parentVariant,
            size: parentSize,
            action: parentAction,
          },
          variant,
          size,
          action,
          class: className,
        })}
      />
    )
  },
)

const ButtonSpinner = UIButton.Spinner

Button.displayName = "Button"
ButtonText.displayName = "ButtonText"
ButtonSpinner.displayName = "ButtonSpinner"

export { Button, ButtonText, ButtonSpinner }
