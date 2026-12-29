import { cn } from "cn";
import { ChevronDownIcon } from "lucide-react";

/** The browser's own select, so phones show their usual picker and it works from the keyboard everywhere. */
function NativeSelect({ className, ...props }: React.ComponentProps<"select">) {
  return (
    <div data-slot="native-select-wrapper" className={cn("relative w-fit", className)}>
      <select data-slot="native-select" className="min-h-11 w-full appearance-none rounded-md border border-input bg-card pr-9 pl-3 transition-colors hover:bg-accent disabled:opacity-50" {...props} />
      <ChevronDownIcon aria-hidden className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground" />
    </div>
  );
}

function NativeSelectOption({ className, ...props }: React.ComponentProps<"option">) {
  return <option data-slot="native-select-option" className={cn("bg-[Canvas] text-[CanvasText]", className)} {...props} />;
}

export { NativeSelect, NativeSelectOption };
