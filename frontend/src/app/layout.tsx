import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: "WarrenGPT | Enterprise Financial RAG & Agentic AI Platform",
  description: "WarrenGPT — Enterprise AI-powered financial research, hybrid RAG, and multi-agent orchestration for Indian equities.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className={`${inter.className} min-h-screen bg-[#000000] text-[#F1F5F9] antialiased`}>
        {children}
      </body>
    </html>
  );
}
