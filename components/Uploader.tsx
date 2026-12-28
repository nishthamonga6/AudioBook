"use client";
import { useRouter } from "next/navigation";
import { useRef, useState, type DragEvent, type FormEvent } from "react";
import { FileUp, X } from "lucide-react";
import { MAX_UPLOAD_MB as maxMb, PIECE_BYTES } from "@/lib/upload-limit";
import { Cover } from "./Cover";

const TYPES = ["pdf", "docx", "csv", "xlsx"];
const HINTS = [
  ["PDF", "Chapters are found by their headings. Scanned pages have no text to read."],
  ["DOCX", "Word heading styles become chapters."],
  ["CSV, XLSX", "A text column with a chapter column reads like a book. Other tables are read row by row."],
];

class UploadError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
  /** No answer, or a hiccup on the server: worth another try. */
  get retry() {
    return this.status === 0 || this.status >= 500;
  }
}

/** XMLHttpRequest because fetch cannot report upload progress. */
function send(url: string, body: FormData | Blob, onProgress?: (part: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.upload.onprogress = (ev) => ev.lengthComputable && onProgress?.(ev.loaded / ev.total);
    xhr.onerror = () => reject(new UploadError("The upload was cut off. Check your internet and try again.", 0));
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve();
      let message = "The upload did not work. Try again in a moment.";
      try {
        message = JSON.parse(xhr.responseText).error ?? message;
      } catch {}
      reject(new UploadError(message, xhr.status));
    };
    xhr.open("POST", url);
    xhr.send(body);
  });
}

export function Uploader() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const depth = useRef(0);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [over, setOver] = useState(false);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const busy = progress !== null;

  function choose(f: File | undefined) {
    if (!f || busy) return;
    const ext = f.name.toLowerCase().split(".").pop() ?? "";
    if (!TYPES.includes(ext)) return setError("Only .pdf, .docx, .csv and .xlsx files work here.");
    if (f.size > maxMb * 1024 * 1024) return setError(`That file is ${(f.size / 1048576).toFixed(1)} MB. The limit is ${maxMb} MB.`);
    setError("");
    setFile(f);
    setTitle(f.name.replace(/\.\w+$/, "").replace(/[_-]+/g, " ").trim().slice(0, 140));
  }
  function drop(e: DragEvent) {
    e.preventDefault();
    depth.current = 0;
    setOver(false);
    choose(e.dataTransfer.files[0]);
  }
  function clear() {
    setFile(null);
    setError("");
    if (input.current) input.current.value = "";
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!file || busy) return;
    setError("");
    setProgress(0);
    try {
      const form = new FormData();
      form.set("title", title);
      if (file.size <= PIECE_BYTES) {
        form.set("file", file);
        await send("/api/upload", form, setProgress);
      } else {
        // Big files go in pieces. A piece that gets cut off is sent again, not the whole file.
        const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, "0")).join("");
        for (let at = 0, index = 0; at < file.size; at += PIECE_BYTES, index++) {
          const piece = file.slice(at, at + PIECE_BYTES);
          const report = (part: number) => setProgress(Math.min(0.99, (at + part * piece.size) / file.size));
          for (let tries = 1; ; tries++) {
            try {
              await send(`/api/upload/piece?id=${id}&index=${index}`, piece, report);
              break;
            } catch (err) {
              if (!(err instanceof UploadError) || !err.retry || tries === 4) throw err;
              await new Promise((r) => setTimeout(r, tries * 1500));
            }
          }
        }
        setProgress(1);
        form.set("uploadId", id);
        form.set("name", file.name);
        form.set("size", String(file.size));
        await send("/api/upload", form);
      }
      router.push("/library");
    } catch (err) {
      if (err instanceof UploadError && err.status === 401) return location.assign("/auth");
      setProgress(null);
      setError(err instanceof UploadError ? err.message : "The upload did not work. Try again in a moment.");
    }
  }

  return (
    <main
      className="mx-auto max-w-4xl px-5 pb-16 pt-6 sm:px-8 sm:pt-10"
      onDragEnter={(e) => { e.preventDefault(); depth.current++; setOver(true); }}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={() => { if (--depth.current <= 0) setOver(false); }}
      onDrop={drop}
    >
      <h1 className="font-display text-3xl font-semibold tracking-tight">Add a book</h1>
      <input ref={input} id="file" type="file" accept=".pdf,.docx,.csv,.xlsx" className="sr-only" tabIndex={-1} aria-label="Book file" onChange={(e) => choose(e.target.files?.[0])} />

      {!file ? (
        <button
          type="button"
          onClick={() => input.current?.click()}
          className={`group mt-7 grid w-full animate-rise place-items-center gap-3 rounded-2xl border-2 border-dashed px-6 py-16 text-center transition-colors sm:py-20 ${over ? "border-butter bg-panel" : "border-line hover:border-soft"}`}
        >
          <FileUp size={30} strokeWidth={1.5} className={`transition-transform duration-300 ${over ? "-translate-y-2 text-butter" : "group-hover:-translate-y-1"}`} />
          <span className="font-display text-xl font-medium">{over ? "Let go to add it" : "Drop a file here"}</span>
          <span className="text-sm text-soft">or <span className="ul text-paper">choose one from your device</span>, up to {maxMb} MB</span>
        </button>
      ) : (
        <form onSubmit={submit} className="mt-7 grid animate-rise gap-8 rounded-2xl bg-panel p-6 sm:grid-cols-[11rem_1fr] sm:p-8">
          <Cover title={title} className="w-36 shadow-xl shadow-black/40 sm:w-44" />
          <div className="flex min-w-0 flex-col">
            <label className="text-sm text-soft">
              Title (the cover follows it)
              <input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={140} disabled={busy} className="field font-display text-xl text-paper" />
            </label>
            <p className="mt-4 flex items-center gap-3 text-sm text-soft">
              <span className="truncate">{file.name}</span>
              <span className="shrink-0">{file.size < 104858 ? `${Math.ceil(file.size / 1024)} KB` : `${(file.size / 1048576).toFixed(1)} MB`}</span>
              {!busy && <button type="button" onClick={clear} aria-label="Remove this file" className="-m-3 grid size-11 shrink-0 place-items-center hover:text-paper"><X size={15} /></button>}
            </p>
            <div className="mt-auto pt-8">
              {busy ? (
                <div role="status">
                  <div className="h-1 overflow-hidden rounded-full bg-line">
                    <div className={`h-full origin-left rounded-full bg-butter transition-transform ${progress === 1 ? "animate-pulse" : ""}`} style={{ transform: `scaleX(${progress})` }} />
                  </div>
                  <p className="mt-3 text-sm text-soft">{progress === 1 ? "Finding the chapters…" : "Uploading…"}</p>
                </div>
              ) : (
                <button className="cta">Add to library</button>
              )}
            </div>
          </div>
        </form>
      )}
      <p role="alert" className="mt-4 min-h-5 text-sm text-romantic">{error}</p>

      <dl className="mt-6 grid gap-6 text-sm sm:grid-cols-3">
        {HINTS.map(([k, v]) => (
          <div key={k} className="border-t border-line pt-3">
            <dt className="font-medium">{k}</dt>
            <dd className="mt-1 leading-relaxed text-soft">{v}</dd>
          </div>
        ))}
      </dl>
    </main>
  );
}
