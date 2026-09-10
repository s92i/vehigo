"use client";

import { Camera, Upload } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { vehicleImageError } from "../vehicle-image";

export default function VehiclePhotoPicker({ imageUrl, file, onChange, disabled = false }: {
  imageUrl?: string; file: File | null; onChange: (file: File | null) => void; disabled?: boolean;
}) {
  const id = useId();
  const preview = useRef<HTMLImageElement>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    if (preview.current) preview.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const hasPhoto = Boolean(file || imageUrl);
  return <div className="mt-5">
    <label htmlFor={id} className="block text-sm font-semibold">Vehicle photo</label>
    <p id={`${id}-help`} className="mt-1 text-xs leading-5 text-slate-500">Show riders your vehicle. JPEG, PNG, or WebP, up to 5 MB.</p>
    <div className="mt-3 overflow-hidden rounded-2xl border border-slate-200 bg-slate-50">
      <div className="flex h-48 items-center justify-center">
        {hasPhoto ? /* eslint-disable-next-line @next/next/no-img-element -- local upload previews and authenticated image endpoint */
          <img ref={preview} src={file ? undefined : imageUrl} alt="Your vehicle photo" className="h-full w-full object-contain" />
          : <div className="flex flex-col items-center gap-2 text-slate-400"><Camera size={38} strokeWidth={1.3} /><span className="text-xs">Add a clear photo of your vehicle</span></div>}
      </div>
      <div className="border-t border-slate-200 bg-white p-3">
        <label className={`inline-flex items-center gap-2 rounded-xl bg-black px-4 py-2.5 text-xs font-semibold text-white focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-black ${disabled ? "opacity-40" : "cursor-pointer"}`}>
          <Upload size={14} />{hasPhoto ? "Change photo" : "Upload photo"}
          <input id={id} type="file" accept="image/jpeg,image/png,image/webp" disabled={disabled} className="sr-only" aria-describedby={`${id}-help`} onChange={event => {
            const selected = event.target.files?.[0];
            event.target.value = "";
            if (!selected) return;
            const message = vehicleImageError(selected);
            setError(message || "");
            if (!message) onChange(selected);
          }} />
        </label>
        {file && <button type="button" disabled={disabled} onClick={() => { onChange(null); setError(""); }} className="ml-3 text-xs text-slate-600 underline">Discard selection</button>}
        {file && <p className="mt-2 truncate text-xs text-slate-500">{file.name}</p>}
      </div>
    </div>
    {error && <p role="alert" className="mt-2 text-xs text-red-600">{error}</p>}
  </div>;
}
