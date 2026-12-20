import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva } from "class-variance-authority";
import { Loader2 } from "lucide-react";

import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[10px] text-sm font-medium leading-none transition-[background-color,border-color,color,box-shadow,transform] duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground shadow-[0_1px_2px_rgba(16,37,64,0.16)] hover:bg-primary/90 active:bg-primary/95",
        destructive:
          "bg-destructive text-destructive-foreground shadow-[0_1px_2px_rgba(220,38,38,0.14)] hover:bg-destructive/90 active:bg-destructive/95",
        outline:
          "border border-[#dbe3ee] bg-white text-foreground shadow-[0_1px_2px_rgba(16,37,64,0.05)] hover:border-[#cbd5e1] hover:bg-[#f8fafc] hover:text-foreground active:bg-[#f1f5f9]",
        secondary:
          "border border-transparent bg-secondary text-secondary-foreground shadow-[0_1px_2px_rgba(16,37,64,0.04)] hover:bg-[#e8eef5] active:bg-[#e2e8f0]",
        ghost:
          "text-[#475569] hover:bg-[#f1f5f9] hover:text-foreground active:bg-[#e2e8f0]",
        link:
          "text-primary underline-offset-4 hover:underline",
        subtle:
          "bg-[#f1f5f9] text-[#334155] hover:bg-[#e8eef5] hover:text-[#0f172a] active:bg-[#e2e8f0]",
      },
      size: {
        default: "h-9 px-4 py-2",
        sm: "h-8 rounded-[9px] px-3 text-xs",
        lg: "h-10 rounded-[10px] px-6",
        icon: "h-9 w-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

const Button = React.forwardRef(({ className, variant, size, asChild = false, loading = false, disabled, children, ...props }, ref) => {
  const Comp = asChild ? Slot : "button"
  return (
    <Comp
      className={cn(buttonVariants({ variant, size, className }))}
      ref={ref}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
      {children}
    </Comp>
  )
})
Button.displayName = "Button"

export { Button, buttonVariants }
