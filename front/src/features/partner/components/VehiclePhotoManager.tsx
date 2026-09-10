"use client";

import { useState } from "react";
import VehiclePhotoPicker from "./VehiclePhotoPicker";
import { saveVehiclePhoto } from "../vehicle-image";

export default function VehiclePhotoManager({ imageUrl }: { imageUrl?: string }) {
  const [savedUrl, setSavedUrl] = useState(imageUrl);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  async function save() {
    if (!file || busy) return;
    setBusy(true); setError(""); setSuccess(false);
    try { setSavedUrl(await saveVehiclePhoto(file)); setFile(null); setSuccess(true); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to upload photo."); }
    finally { setBusy(false); }
  }
  return <div className="mb-6">
    <VehiclePhotoPicker imageUrl={savedUrl} file={file} onChange={value => { setFile(value); setSuccess(false); setError(""); }} disabled={busy} />
    {file && <button type="button" onClick={() => void save()} disabled={busy} className="mt-3 rounded-xl bg-black px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Uploading…" : "Save photo"}</button>}
    {error && <p role="alert" className="mt-2 text-sm text-red-600">{error}</p>}
    {success && <p role="status" className="mt-2 text-sm text-emerald-700">Vehicle photo saved. Riders will see it on your listing.</p>}
  </div>;
}
