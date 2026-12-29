import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";
import { Slot } from "radix-ui";

const badgeVariants = cva("inline-flex w-fit shrink-0 items-center rounded text-sm", {
  variants: {
    variant: {
      default: "rounded-full bg-primary px-2 text-primary-foreground",
      secondary: "bg-secondary px-2 py-0.5 text-secondary-foreground",
      warning: "bg-warn-soft px-1.5 font-medium text-warn",
      destructive: "bg-secondary px-1.5 font-medium text-destructive",
    },
  },
  defaultVariants: { variant: "default" },
});

function Badge({ className, variant, asChild = false, ...props }: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "span";
  return <Comp data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
