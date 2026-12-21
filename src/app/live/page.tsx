import type { Metadata } from "next";
import { LiveView } from "@/components/LiveView";

const description = "What the garden mic is hearing right now, bird by bird.";

export const metadata: Metadata = {
  title: "Live",
  description,
  alternates: { canonical: "/live" },
  openGraph: { title: "Live · Betts’ Birds", description, url: "/live" },
  twitter: { title: "Live · Betts’ Birds", description },
};

export default function LivePage() {
  return <LiveView />;
}
