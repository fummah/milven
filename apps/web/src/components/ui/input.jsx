import * as React from "react"

import { cn } from "@/lib/utils"

const Input = React.forwardRef(({ className, type, ...props }, ref) => {
  return (
    <input
      type={type}
      className={cn(
        "flex h-[38px] w-full rounded-[10px] border border-[#dbe3ee] bg-white px-3 py-1 text-base text-foreground shadow-[0_1px_2px_rgba(16,37,64,0.04)] transition-[border-color,box-shadow,background-color] duration-200 ease-out file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-[#94a3b8] focus-visible:outline-none focus-visible:border-[#102540]/40 focus-visible:ring-[3px] focus-visible:ring-[#102540]/10 disabled:cursor-not-allowed disabled:bg-[#f8fafc] disabled:opacity-60 md:text-sm",
        className
      )}
      ref={ref}
      {...props}
    />
  )
})
Input.displayName = "Input"

export { Input }
