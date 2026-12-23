import type { Metadata } from "next";
import { SettingsView } from "@/components/SettingsView";

const description = "Every match the garden mic made, how sure it was, and how sure it must be to appear here.";

export const metadata: Metadata = {
  title: "Settings",
  description,
  alternates: { canonical: "/settings" },
  openGraph: { title: "Settings · Betts’ Birds", description, url: "/settings" },
  twitter: { title: "Settings · Betts’ Birds", description },
};

export default function SettingsPage() {
  return <SettingsView />;
}
