import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-1.5 rounded-[2px] border-2 border-black font-mono text-xs font-bold uppercase tracking-wide shadow-[3px_3px_0px_#000000] sm:shadow-[4px_4px_0px_#000000] transition-all duration-100 hover:-translate-x-[1px] hover:-translate-y-[1px] hover:shadow-[5px_5px_0px_#000000] active:translate-x-[3px] active:translate-y-[3px] active:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2 focus-visible:ring-offset-[#F4F0EA] disabled:pointer-events-none disabled:opacity-50 disabled:shadow-none cursor-pointer",
  {
    variants: {
      variant: {
        default: "bg-[#FFE600] text-black hover:bg-[#FFF04D]",
        secondary: "bg-[#00F0FF] text-black hover:bg-[#5CF5FF]",
        outline: "bg-white text-black hover:bg-[#FFE600]",
        ghost:
          "border-transparent bg-transparent text-black shadow-none hover:border-black hover:bg-[#FFE600] hover:shadow-[2px_2px_0px_#000000]",
        destructive: "bg-[#FF2E93] text-white hover:bg-[#FF52A6]",
        success: "bg-[#A3E635] text-black hover:bg-[#B8F056]",
      },
      size: {
        default: "min-h-[40px] px-3.5 py-2 sm:px-4",
        sm: "min-h-[36px] px-2.5 py-1.5 text-[11px] sm:px-3 sm:text-xs",
        lg: "min-h-[48px] px-5 py-2.5 text-sm sm:px-6",
        icon: "h-9 w-9 shrink-0 p-0",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot : "button";
  return <Comp className={cn(buttonVariants({ variant, size, className }))} {...props} />;
}

export { buttonVariants };
