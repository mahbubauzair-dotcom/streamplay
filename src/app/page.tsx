import type { Metadata } from "next";
import HomeShell from "./home-shell";
import { buildRegistry } from "@/lib/seo/registry";
import { publicPageMetadata } from "@/lib/seo/effective-metadata";

/**
 * Homepage "/" — server component so its metadata participates in the
 * same effective-metadata pipeline (manual overrides included) as every
 * other public page. The interactive app renders through ./home-shell.
 */
export async function generateMetadata(): Promise<Metadata> {
  return publicPageMetadata(buildRegistry().landings[0]);
}

export default function Home() {
  return <HomeShell />;
}
