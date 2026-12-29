import Link from "next/link";
import { Message, primaryButton } from "@/components/message";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <div className="mx-auto max-w-3xl px-4 pt-12 sm:px-6">
      <Message title="This page does not exist" actions={<Link href="/" className={primaryButton}>Search internships</Link>}>
        <p>The link may be old, or the internship may have been removed.</p>
      </Message>
    </div>
  );
}
