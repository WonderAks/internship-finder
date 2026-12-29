"use client";

import { cn } from "cn";
import { XIcon } from "lucide-react";
import { Dialog as SheetPrimitive } from "radix-ui";
import { Button } from "@/components/ui/button";

const Sheet = SheetPrimitive.Root;
const SheetTrigger = SheetPrimitive.Trigger;
const SheetClose = SheetPrimitive.Close;

/** A panel from the bottom edge. Radix keeps the focus inside, closes on Escape and stops the page behind from scrolling. */
function SheetContent({ className, children, ...props }: React.ComponentProps<typeof SheetPrimitive.Content>) {
  return (
    <SheetPrimitive.Portal>
      <SheetPrimitive.Overlay data-slot="sheet-overlay" className="fixed inset-0 z-50 bg-black/60 duration-300 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0" />
      <SheetPrimitive.Content
        data-slot="sheet-content"
        className={cn("fixed inset-x-0 bottom-0 z-50 flex max-h-[88dvh] flex-col rounded-t-2xl bg-popover text-popover-foreground shadow-lg duration-300 ease-out outline-none data-open:animate-in data-open:slide-in-from-bottom data-closed:animate-out data-closed:duration-200 data-closed:slide-out-to-bottom", className)}
        {...props}
      >
        {children}
      </SheetPrimitive.Content>
    </SheetPrimitive.Portal>
  );
}

function SheetHeader({ title, closeLabel }: { title: string; closeLabel: string }) {
  return (
    <div data-slot="sheet-header" className="flex items-center justify-between border-b border-border px-5 py-2">
      <SheetPrimitive.Title className="font-display text-lg font-semibold">{title}</SheetPrimitive.Title>
      <SheetClose asChild><Button variant="ghost" size="icon" aria-label={closeLabel} className="-mr-2"><XIcon aria-hidden className="size-5" /></Button></SheetClose>
    </div>
  );
}

function SheetFooter({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="sheet-footer" className={cn("flex gap-3 border-t border-border px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]", className)} {...props} />;
}

export { Sheet, SheetTrigger, SheetClose, SheetContent, SheetHeader, SheetFooter };
