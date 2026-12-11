import * as React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/** Native select styled like shadcn/ui (keyboard and screen-reader friendly by default). */
export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(({ className, children, ...p }, ref) => (
  <div className="relative">
    <select ref={ref} className={cn("h-9 w-full appearance-none rounded-lg border bg-card pl-3 pr-8 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50", className)} {...p}>
      {children}
    </select>
    <ChevronDown className="pointer-events-none absolute right-2.5 top-2.5 size-4 text-muted-foreground" />
  </div>
));
Select.displayName = "Select";
