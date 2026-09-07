"use client";

import { Check, LoaderCircle, MapPin, X } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { parsePlaces, type LocationValue, type Place } from "../booking";
import styles from "./booking.module.css";

type SearchState = { query: string; status: "loading" | "ready" | "error"; places: Place[] };

export default function LocationField({ label, value, onChange, error }: {
  label: string; value: LocationValue; onChange: (value: LocationValue) => void; error?: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<SearchState>({ query: "", status: "loading", places: [] });
  const query = value.text.trim();
  const showResults = open && !value.position && query.length >= 3;
  const places = state.query === query && state.status === "ready" ? state.places : [];
  const status = state.query === query ? state.status : "loading";

  useEffect(() => {
    if (value.position || query.length < 3) return;
    const controller = new AbortController();
    let alive = true;
    const timeout = setTimeout(() => controller.abort(), 10000);
    const debounce = setTimeout(async () => {
      try {
        const response = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&limit=6&lang=en`, { signal: controller.signal });
        if (!response.ok) throw new Error("Search unavailable");
        const places = parsePlaces(await response.json());
        if (alive) setState({ query, status: "ready", places });
      } catch {
        if (alive) setState({ query, status: "error", places: [] });
      } finally { clearTimeout(timeout); }
    }, 350);
    return () => { alive = false; clearTimeout(debounce); clearTimeout(timeout); controller.abort(); };
  }, [query, value.position, attempt]);

  function select(place: LocationValue) {
    onChange(place); setOpen(false); setActive(-1);
  }

  return <div className={styles.locationField} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }}>
    <label htmlFor={id}>{label}</label>
    <div className={styles.inputWrap} data-invalid={!!error}>
      <MapPin size={17} aria-hidden="true" />
      <input id={id} role="combobox" autoComplete="off" placeholder={`Search ${label.toLowerCase()} address`}
        value={value.text} aria-autocomplete="list" aria-expanded={showResults} aria-controls={`${id}-places`}
        aria-activedescendant={showResults && active >= 0 && places[active] ? `${id}-place-${active}` : undefined}
        aria-invalid={!!error} aria-describedby={error ? `${id}-error` : `${id}-hint`}
        onFocus={() => setOpen(true)}
        onChange={event => { onChange({ text: event.target.value, position: null }); setOpen(true); setActive(-1); }}
        onKeyDown={event => {
          if (event.key === "Escape") { setOpen(false); return; }
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault(); setOpen(true);
            setActive(index => {
              if (!places.length) return -1;
              if (index < 0) return event.key === "ArrowDown" ? 0 : places.length - 1;
              return (index + (event.key === "ArrowDown" ? 1 : -1) + places.length) % places.length;
            });
          }
          if (event.key === "Enter" && showResults) {
            event.preventDefault(); if (places[active]) select(places[active]);
          }
        }} />
      {value.position && <Check size={16} className={styles.locationCheck} aria-label="Location confirmed" />}
      {value.text && <button type="button" aria-label={`Clear ${label.toLowerCase()}`} onClick={() => { onChange({ text: "", position: null }); setActive(-1); document.getElementById(id)?.focus(); }}><X size={15} /></button>}
    </div>
    <span id={`${id}-hint`} className={styles.fieldHint}>{value.position ? "Location confirmed" : "Choose a suggestion to confirm the exact location."}</span>
    {error && <p id={`${id}-error`} className={styles.fieldError}>{error}</p>}
    {showResults && <div className={styles.suggestions}>
      {status === "loading" && <p role="status"><LoaderCircle size={15} className={styles.spinner} /> Searching addresses…</p>}
      {status === "error" && <p role="status">Address search is unavailable. <button type="button" onClick={() => { setState({ query, status: "loading", places: [] }); setAttempt(n => n + 1); }}>Try again</button></p>}
      {status === "ready" && !places.length && <p role="status">No addresses found. Try a street, city, or nearby landmark.</p>}
      <ul id={`${id}-places`} role="listbox" aria-label={`${label} suggestions`}>
        {places.map((place, index) => <li key={place.id} id={`${id}-place-${index}`} role="option" aria-selected={index === active}>
          <button type="button" tabIndex={-1} onMouseDown={event => event.preventDefault()} onClick={() => select(place)}><MapPin size={15} /><span>{place.text}</span></button>
        </li>)}
      </ul>
    </div>}
  </div>;
}
