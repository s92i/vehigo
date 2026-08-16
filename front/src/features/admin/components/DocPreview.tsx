"use client";

import type { ReviewDocument } from "@/features/admin/partner-review/types";
import { ExternalLink, FileText, X } from "lucide-react";
import { useEffect, useState } from "react";

type DocPreviewProps = {
  document?: ReviewDocument | null;
  label: string;
};

function DocumentContent({
  document,
  label,
}: {
  document: ReviewDocument;
  label: string;
}) {
  if (document.kind === "pdf") {
    return (
      <object
        aria-label={`${label} PDF preview`}
        className="h-full w-full"
        data={document.url}
        type="application/pdf"
      >
        <div className="flex h-full flex-col items-center justify-center gap-2 px-4 text-center text-gray-500">
          <FileText size={28} />
          <span className="text-xs">PDF preview unavailable</span>
        </div>
      </object>
    );
  }

  return (
    // The source is an authenticated, no-store stream, so a direct image is
    // required instead of Next's unauthenticated optimization endpoint.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      alt={`${label} document`}
      className="h-full w-full object-contain"
      loading="lazy"
      src={document.url}
    />
  );
}

function DocPreview({ document, label }: DocPreviewProps) {
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    const previousOverflow = window.document.body.style.overflow;
    window.document.body.style.overflow = "hidden";

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.document.body.style.overflow = previousOverflow;
    };
  }, [isOpen]);

  return (
    <>
      <article className="flex flex-col overflow-hidden rounded-2xl border bg-gray-50 shadow-sm">
        <div className="px-4 py-2 border-b text-sm font-semibold">{label}</div>
        <div className="flex h-64 items-center justify-center bg-white">
          {!document ? (
            <span className="text-xs text-gray-400">Document not uploaded</span>
          ) : (
            <DocumentContent document={document} label={label} />
          )}
        </div>
        {document && (
          <button
            className="flex items-center justify-center gap-1.5 border-t px-3 py-2 text-center text-xs font-medium hover:bg-gray-100"
            onClick={() => setIsOpen(true)}
            type="button"
          >
            Open full document
            <ExternalLink size={12} />
          </button>
        )}
      </article>

      {isOpen && document && (
        <div
          aria-label={`${label} full document`}
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm sm:p-8"
          onClick={() => setIsOpen(false)}
          role="dialog"
        >
          <div
            className="flex h-full w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b px-4 py-3">
              <h2 className="font-semibold">{label}</h2>
              <button
                aria-label={`Close ${label}`}
                className="grid h-9 w-9 place-items-center rounded-full border hover:bg-gray-100"
                onClick={() => setIsOpen(false)}
                type="button"
              >
                <X size={18} />
              </button>
            </div>
            <div className="min-h-0 flex-1 bg-gray-100">
              <DocumentContent document={document} label={label} />
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default DocPreview;
