"use client";

import { useAppDispatch } from "@/redux/store";
import { setPartnerOnboardingStep } from "@/redux/userSlice";
import axios from "axios";
import {
  CircleDashed,
  FileCheck2,
  FileUp,
  ShieldCheck,
  TriangleAlert,
} from "lucide-react";
import { motion } from "motion/react";
import { useRouter } from "next/navigation";
import { type ChangeEvent, type FormEvent, useEffect, useState } from "react";
import { getApiErrorMessage } from "../api-error";
import type {
  DocumentSubmissionResponse,
  PartnerDocumentField,
} from "../types";
import {
  ACCEPTED_DOCUMENT_INPUT,
  ACCEPTED_DOCUMENT_TYPES,
  MAX_DOCUMENT_SIZE_BYTES,
} from "../validation";

const DOCUMENTS: Array<{
  description: string;
  key: PartnerDocumentField;
  label: string;
}> = [
  { key: "govId", label: "ID proof", description: "Government-issued ID" },
  {
    key: "license",
    label: "Driving licence",
    description: "Valid driving licence",
  },
  {
    key: "registrationCert",
    label: "Registration certificate",
    description: "Vehicle registration document",
  },
];

type FileState = Record<PartnerDocumentField, File | null>;

const EMPTY_FILES: FileState = {
  govId: null,
  license: null,
  registrationCert: null,
};

export default function DocumentsForm({
  initialDocuments,
  rejectionReason,
}: {
  initialDocuments: Record<PartnerDocumentField, boolean>;
  rejectionReason: string | null;
}) {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const [files, setFiles] = useState<FileState>(EMPTY_FILES);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const isComplete = DOCUMENTS.every(
    ({ key }) => initialDocuments[key] || Boolean(files[key]),
  );
  const hasNewFiles = DOCUMENTS.some(({ key }) => Boolean(files[key]));

  useEffect(() => {
    router.prefetch("/partner/onboarding/bank");
  }, [router]);

  const handleFile = (
    documentType: PartnerDocumentField,
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];

    if (!file) {
      return;
    }

    const heifWithoutMime =
      !file.type && /\.(?:heic|heif)$/i.test(file.name);
    const supported =
      ACCEPTED_DOCUMENT_TYPES.includes(
        file.type as (typeof ACCEPTED_DOCUMENT_TYPES)[number],
      ) || heifWithoutMime;

    if (!supported) {
      setError("Use a PDF, JPEG, PNG, WebP, HEIC, or HEIF file.");
      event.target.value = "";
      return;
    }

    if (file.size > MAX_DOCUMENT_SIZE_BYTES) {
      setError("Each document must be 10 MB or smaller.");
      event.target.value = "";
      return;
    }

    setFiles((current) => ({ ...current, [documentType]: file }));
    setError("");
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!isComplete) {
      setError("Add all three required documents before continuing.");
      return;
    }

    setError("");

    setLoading(true);

    try {
      const formData = new FormData();
      DOCUMENTS.forEach(({ key }) => {
        const file = files[key];
        if (file) {
          formData.append(key, file);
        }
      });

      const { data } = await axios.post<DocumentSubmissionResponse>(
        "/api/partner/onboarding/documents",
        formData,
      );

      dispatch(setPartnerOnboardingStep(data.partnerOnboardingSteps));
      router.push("/partner/onboarding/bank");
    } catch (requestError: unknown) {
      setError(getApiErrorMessage(requestError, "Unable to upload documents."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      {rejectionReason && (
        <div className="mb-5 flex gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-950">
          <TriangleAlert className="mt-0.5 shrink-0" size={19} />
          <div>
            <p className="text-sm font-semibold">Review requested changes</p>
            <p className="mt-1 text-sm opacity-80">{rejectionReason}</p>
          </div>
        </div>
      )}

      <div className="space-y-3">
        {DOCUMENTS.map((document) => {
          const file = files[document.key];
          const alreadyProvided = initialDocuments[document.key] && !file;

          return (
            <label
              key={document.key}
              className="flex cursor-pointer items-center gap-4 rounded-2xl border border-slate-200 p-4 transition hover:border-slate-500 focus-within:ring-2 focus-within:ring-black/10"
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100">
                {file || alreadyProvided ? (
                  <FileCheck2 size={20} className="text-emerald-600" />
                ) : (
                  <FileUp size={20} />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">
                  {document.label}
                </span>
                <span className="mt-0.5 block truncate text-xs text-slate-500">
                  {file?.name ??
                    (alreadyProvided ? "Already provided — choose to replace" : document.description)}
                </span>
              </span>
              <span className="shrink-0 text-xs font-semibold text-slate-600">
                {file ? "Replace" : alreadyProvided ? "Change" : "Choose"}
              </span>
              <input
                type="file"
                className="sr-only"
                accept={ACCEPTED_DOCUMENT_INPUT}
                disabled={loading}
                onChange={(event) => handleFile(document.key, event)}
              />
            </label>
          );
        })}
      </div>

      <div className="mt-5 flex items-start gap-3 rounded-2xl bg-slate-50 p-4 text-sm text-slate-600">
        <ShieldCheck size={18} className="mt-0.5 shrink-0" />
        <p>Files are private, limited to 10 MB each, and visible only to reviewers.</p>
      </div>

      {error && (
        <p className="mt-5 text-sm text-red-600" role="alert">
          {error}
        </p>
      )}

      <motion.button
        type="submit"
        whileHover={isComplete && !loading ? { scale: 1.01 } : undefined}
        whileTap={isComplete && !loading ? { scale: 0.99 } : undefined}
        disabled={!isComplete || loading}
        className="mt-7 flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-black font-semibold text-white transition disabled:cursor-not-allowed disabled:opacity-40"
      >
        {loading ? (
          <>
            <CircleDashed size={20} className="animate-spin" />
            Uploading…
          </>
        ) : hasNewFiles ? (
          "Upload and continue"
        ) : (
          "Continue with saved documents"
        )}
      </motion.button>
    </form>
  );
}
