import type { ReactNode } from "react";

import Link from "next/link";

import type { Metadata } from "next";

import { GdgLogo } from "@/components/gdg-logo";
import { Separator } from "@/components/ui/separator";
import { APP_CONFIG } from "@/config/app-config";

export const metadata: Metadata = {
  title: "Authentication",
  description: "Sign in to GDG Jakarta community dashboard.",
  openGraph: {
    title: "Authentication | GDG Jakarta",
    description: "Sign in to GDG Jakarta community dashboard.",
  },
  twitter: {
    card: "summary_large_image",
    title: "Authentication | GDG Jakarta",
    description: "Sign in to GDG Jakarta community dashboard.",
  },
};

export default function AuthLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <main>
      <div className="grid min-h-dvh grid-cols-1 p-2 lg:h-dvh lg:grid-cols-2">
        <div className="relative order-2 hidden h-full rounded-3xl bg-primary lg:flex">
          <div className="absolute top-10 space-y-2 px-10 text-primary-foreground">
            <Link href="/" className="group block space-y-2 transition-opacity hover:opacity-90">
              <GdgLogo size={48} className="h-auto w-12" />
              <h1 className="font-medium text-2xl">{APP_CONFIG.name}</h1>
            </Link>
            <p className="text-sm">Connect. Learn. Grow together.</p>
          </div>

          <div className="absolute bottom-10 flex w-full justify-between px-10">
            <div className="flex-1 space-y-1 text-primary-foreground">
              <h2 className="font-medium">Welcome to GDG Jakarta</h2>
              <p className="text-sm">Access the community hub for events, workshops, tickets, and organizer tools.</p>
            </div>
            <Separator orientation="vertical" className="mx-3 h-auto!" />
            <div className="flex-1 space-y-1 text-primary-foreground">
              <h2 className="font-medium">Need help?</h2>
              <p className="text-sm">
                Connect with our team or community organizers if you need assistance logging in.
              </p>
            </div>
          </div>
        </div>
        <div className="relative order-1 flex min-h-0 w-full min-w-0 flex-col lg:h-full">{children}</div>
      </div>
    </main>
  );
}
