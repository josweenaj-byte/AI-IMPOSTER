"use client";

import { useParams } from "next/navigation";
import { NoGame } from "@/components/stage/no-game";

/** 404 for /screen/CODE when no game has that code (same status as /play/CODE). */
export default function ScreenNotFound() {
  const params = useParams<{ code?: string }>();
  let raw = params?.code ?? "";
  try {
    raw = decodeURIComponent(raw);
  } catch {}
  return <NoGame code={raw} />;
}
