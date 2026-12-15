"use client";

import { useParams } from "next/navigation";
import { NoGame } from "@/components/player/NoGame";

/** 404 for /play/CODE when no game has that code. Reads the code back from the URL to show it. */
export default function PlayNotFound() {
  const params = useParams<{ code?: string }>();
  let raw = params?.code ?? "";
  try {
    raw = decodeURIComponent(raw);
  } catch {}
  return <NoGame code={raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8)} />;
}
