import { cn } from "cn";

function Input({ className, ...props }: React.ComponentProps<"input">) {
  return <input data-slot="input" className={cn("min-h-11 w-full min-w-0 rounded-md border border-input bg-card px-3 text-base placeholder:text-muted-foreground disabled:opacity-50", className)} {...props} />;
}

export { Input };
