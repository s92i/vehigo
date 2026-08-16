"use client";

import axios from "axios";
import { ArrowLeft, CircleDashed, FileCheck, UploadCloud } from "lucide-react";
import { motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useState } from "react";

type DocsType = "govId" | "license" | "registrationCert";
const ACCEPTED_DOCUMENT_TYPES =
  "application/pdf,image/jpeg,image/png,image/webp,image/heic,image/heif";
const MAX_DOCUMENT_SIZE_BYTES = 10 * 1024 * 1024;

function Page() {
  const router = useRouter();

  const [docs, setDocs] = useState<Record<DocsType, File | null>>({
    govId: null,
    license: null,
    registrationCert: null,
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleDocs = async () => {
    setLoading(true);
    setError("");

    try {
      if (!docs.govId || !docs.license || !docs.registrationCert) {
        setError("All documents are required");
        return;
      }

      const formdata = new FormData();

      formdata.append("govId", docs.govId);
      formdata.append("license", docs.license);
      formdata.append("registrationCert", docs.registrationCert);

      await axios.post("/api/partner/onboarding/documents", formdata);

      router.push("/partner/onboarding/bank");
    } catch (error: unknown) {
      const message = axios.isAxiosError<{ message?: string }>(error)
        ? error.response?.data?.message
        : undefined;

      setError(message ?? "Something went wrong");
    } finally {
      setLoading(false);
    }
  };

  const handleImage = (doc: DocsType, file: File | null) => {
    if (!file) return;

    if (file.size > MAX_DOCUMENT_SIZE_BYTES) {
      setError("Each document must be 10 MB or smaller");
      return;
    }

    setDocs((prev) => ({
      ...prev,
      [doc]: file,
    }));

    setError("");
  };

  const isCompleted = !!docs.govId && !!docs.license && !!docs.registrationCert;

  return (
    <div className="min-h-screen bg-white flex items-center justify-center px-4">
      <motion.div
        initial={{ opacity: 0, y: 28 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="relative w-full max-w-xl bg-white rounded-3xl border border-gray-200 shadow-[0_25px_70px_rgba(0,0,0,0.15)] p-6 sm:p-8"
      >
      <button
        type="button"
        className="absolute left-8 top-8 w-9 h-9 rounded-full border border-gray-300 flex items-center justify-center hover:bg-gray-100 transition cursor-pointer"
        onClick={() => router.back()}
      >
        <ArrowLeft size={18} />
      </button>

      <div className="text-center mb-8">
        <p className="text-xs text-gray-500 font-medium">step 2 of 3</p>

        <h1 className="text-2xl font-bold text-black mt-2">
          Vehicle Documents
        </h1>

        <p className="text-gray-500 mt-2">Upload your documents</p>
      </div>

      <div className="space-y-5">
        <motion.label
          whileHover={{ scale: 1.02 }}
          className="flex items-center justify-between p-4 rounded-2xl border border-gray-200 cursor-pointer hover:border-black transition"
        >
          <div>
            <p className="font-semibold text-black">ID Proof</p>
            <p className="text-sm text-gray-500 mt-1">Government issued ID</p>
          </div>

          {docs.govId ? (
            <span className="text-sm font-semibold text-green-600">
              Uploaded
            </span>
          ) : (
            <div className="flex items-center gap-3">
              <span className="text-sm font-semibold">Upload</span>

              <div className="w-10 h-10 rounded-full bg-black text-white flex items-center justify-center">
                <UploadCloud size={18} />
              </div>
            </div>
          )}

          <input
            type="file"
            hidden
            accept={ACCEPTED_DOCUMENT_TYPES}
            onChange={(e) => handleImage("govId", e.target.files?.[0] || null)}
          />
        </motion.label>

        <motion.label
          whileHover={{ scale: 1.02 }}
          className="flex items-center justify-between p-4 rounded-2xl border border-gray-200 cursor-pointer hover:border-black transition"
        >
          <div>
            <p className="font-semibold text-black">Driving License</p>
            <p className="text-sm text-gray-500 mt-1">
              Vehicle driving license
            </p>
          </div>

          {docs.license ? (
            <span className="text-sm font-semibold text-green-600">
              Uploaded
            </span>
          ) : (
            <div className="flex items-center gap-3">
              <span className="text-sm font-semibold">Upload</span>

              <div className="w-10 h-10 rounded-full bg-black text-white flex items-center justify-center">
                <UploadCloud size={18} />
              </div>
            </div>
          )}

          <input
            type="file"
            hidden
            accept={ACCEPTED_DOCUMENT_TYPES}
            onChange={(e) =>
              handleImage("license", e.target.files?.[0] || null)
            }
          />
        </motion.label>

        <motion.label
          whileHover={{ scale: 1.02 }}
          className="flex items-center justify-between p-4 rounded-2xl border border-gray-200 cursor-pointer hover:border-black transition"
        >
          <div>
            <p className="font-semibold text-black">Vehicle RC</p>
            <p className="text-sm text-gray-500 mt-1">
              Registration Certificate
            </p>
          </div>

          {docs.registrationCert ? (
            <span className="text-sm font-semibold text-green-600">
              Uploaded
            </span>
          ) : (
            <div className="flex items-center gap-3">
              <span className="text-sm font-semibold">Upload</span>

              <div className="w-10 h-10 rounded-full bg-black text-white flex items-center justify-center">
                <UploadCloud size={18} />
              </div>
            </div>
          )}

          <input
            type="file"
            hidden
            accept={ACCEPTED_DOCUMENT_TYPES}
            onChange={(e) =>
              handleImage("registrationCert", e.target.files?.[0] || null)
            }
          />
        </motion.label>
      </div>

      <div className="flex items-center gap-3 mt-7 text-gray-500">
        <FileCheck size={18} />

        <p className="text-sm">
          Documents are securely stored and manually verified by our team
        </p>
      </div>

      {error && (
        <p className="mt-4 text-sm text-red-500 text-center">{error}</p>
      )}

      <motion.button
        type="button"
        whileHover={isCompleted && !loading ? { scale: 1.02 } : {}}
        whileTap={isCompleted && !loading ? { scale: 0.97 } : {}}
        className="mt-8 w-full h-14 rounded-2xl bg-black text-white font-semibold flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
        onClick={handleDocs}
        disabled={!isCompleted || loading}
      >
        {loading ? (
          <>
            <CircleDashed size={20} className="animate-spin" />
            Uploading...
          </>
        ) : (
          "Continue"
        )}
      </motion.button>
      </motion.div>
    </div>
  );
}

export default Page;
