import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Showcase } from "./showcase";

export const metadata: Metadata = { title: "UI kit (dev)" };

/**
 * Dev-only gallery of every component in every tone and state, for checking the design system by
 * eye. 404s in production builds.
 */
export default function DevUiPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <Showcase />;
}
