import Link from "next/link";
import { Message } from "@/components/message";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <div className="mx-auto max-w-3xl px-4 pt-12 sm:px-6">
      <Message title="This page does not exist" actions={<Button asChild><Link href="/">Search internships</Link></Button>}>
        <p>The link may be old, or the internship may have been removed.</p>
      </Message>
    </div>
  );
}
