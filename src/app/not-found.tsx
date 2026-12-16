import type { Metadata } from "next";
import { LostScreen } from "@/components/ui/lost-screen";

export const metadata: Metadata = {
  title: "Page not found",
};

/** The branded 404 for unknown URLs and notFound() calls. */
export default function NotFound() {
  return (
    <LostScreen
      title="This page is missing."
      script="missing."
      body="Nothing real lives at this address. Check the game code, or head back and join from the start."
    />
  );
}
