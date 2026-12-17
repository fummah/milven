import * as React from "react"
import { cva } from "class-variance-authority";

import { cn } from "@/lib/utils"

const badgeVariants = cva(
  "inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full border-0 px-2.5 py-0 text-xs font-medium leading-none transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-offset-2",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground shadow-[0_1px_2px_rgba(16,37,64,0.14)] hover:bg-primary/90",
        secondary:
          "bg-[#f1f5f9] text-[#475569] hover:bg-[#e8eef5]",
        destructive:
          "bg-[#fef2f2] text-[#b91c1c] hover:bg-[#fee2e2]",
        outline: "bg-[#f8fafc] text-[#475569] hover:bg-[#f1f5f9]",
        success: "bg-[#ecfdf3] text-[#166534]",
        warning: "bg-[#fff7e6] text-[#92400e]",
        info: "bg-[#eff6ff] text-[#1d4ed8]",
        purple: "bg-[#f5f3ff] text-[#6d28d9]",
        cyan: "bg-[#ecfeff] text-[#0e7490]",
        slate: "bg-[#f1f5f9] text-[#475569]",
        muted: "bg-[#f1f5f9] text-[#64748b]",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Badge({
  className,
  variant,
  dot = false,
  children,
  ...props
}) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props}>
      {dot ? <span className="milven-status-dot" aria-hidden="true" /> : null}
      {children}
    </div>
  )
}

export { Badge, badgeVariants }
