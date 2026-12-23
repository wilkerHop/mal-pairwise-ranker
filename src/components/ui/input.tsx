import * as React from "react";
import { cn } from "@/lib/utils";

export function Input({
  className,
  type = "text",
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      type={type}
      className={cn(
        "flex h-10 w-full rounded-[2px] border-2 border-black bg-white px-3 py-2 font-mono text-sm text-black placeholder:text-[#71717A] shadow-[3px_3px_0px_#000000] focus-visible:outline-none focus-visible:bg-[#FFFDF0] focus-visible:shadow-[4px_4px_0px_#000000] disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    />
  );
}
