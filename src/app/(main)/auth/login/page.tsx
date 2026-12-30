import { Suspense } from "react";

import { Globe } from "lucide-react";

import { APP_CONFIG } from "@/config/app-config";

import { GoogleButton } from "../_components/social-auth/google-button";

export default function LoginPage() {
  return (
    <>
      <div className="mx-auto flex w-full flex-1 flex-col justify-center space-y-8 px-4 py-12 sm:w-87.5 sm:px-0">
        <div className="space-y-2 text-center">
          <h1 className="font-medium text-3xl">Sign in to GDG Jakarta</h1>
          <p className="text-muted-foreground text-sm">
            Sign in with your Google account to access your member dashboard, events, or organizer tools.
          </p>
        </div>
        <div className="space-y-4">
          <Suspense>
            <GoogleButton className="w-full" />
          </Suspense>
        </div>
      </div>

      <div className="flex w-full flex-wrap items-center justify-between gap-2 px-4 pb-5 sm:px-10">
        <div className="text-sm">{APP_CONFIG.copyright}</div>
        <div className="flex items-center gap-1 text-sm">
          <Globe className="size-4 text-muted-foreground" />
          ENG
        </div>
      </div>
    </>
  );
}
