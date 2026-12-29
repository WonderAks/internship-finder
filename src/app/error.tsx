"use client";

import { Message, primaryButton } from "@/components/message";

export default function ErrorPage({ error, retry, reset }: { error: Error & { digest?: string }; retry?: () => void; reset?: () => void }) {
  return (
    <div className="mx-auto max-w-3xl px-4 pt-12 sm:px-6">
      <Message title="We could not load this page" actions={<button type="button" onClick={() => (retry ?? reset ?? (() => location.reload()))()} className={primaryButton}>Try again</button>}>
        <p>The job database did not answer. Your saved internships are safe. Please try again in a moment.</p>
        {error.digest && <p className="mt-3 text-sm">Error reference: {error.digest}</p>}
      </Message>
    </div>
  );
}
