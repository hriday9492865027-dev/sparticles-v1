import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "SParticle — Image to Particle Experience",
  description: "Transform your photographs into living particle portraits. Interactive image-to-particle art, directly in your browser.",
  themeColor: "#080a0d",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
