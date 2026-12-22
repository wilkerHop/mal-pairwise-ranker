import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[2px] border-2 border-black font-mono text-xs font-bold uppercase tracking-wide shadow-[4px_4px_0px_#000000] transition-all duration-100 hover:-translate-x-[2px] hover:-translate-y-[2px] hover:shadow-[6px_6px_0px_#000000] active:translate-x-[3px] active:translate-y-[3px] active:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2 focus-visible:ring-offset-[#F4F0EA] disabled:pointer-events-none disabled:opacity-50 disabled:shadow-none cursor-pointer",
  {
    variants: {
      variant: {
        default: "bg-[#FFE600] text-black hover:bg-[#FFF04D]",
        secondary: "bg-[#00F0FF] text-black hover:bg-[#5CF5FF]",
        outline: "bg-white text-black hover:bg-[#FFE600]",
        ghost:
          "border-transparent bg-transparent text-black shadow-none hover:border-black hover:bg-[#FFE600] hover:shadow-[3px_3px_0px_#000000]",
        destructive: "bg-[#FF2E93] text-white hover:bg-[#FF52A6]",
        success: "bg-[#A3E635] text-black hover:bg-[#B8F056]",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-9 px-3 text-xs",
        lg: "h-12 px-6 text-sm",
        icon: "h-9 w-9 p-0",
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
