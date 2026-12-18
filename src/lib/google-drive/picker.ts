"use client";

const GOOGLE_API_SCRIPT_URL = "https://apis.google.com/js/api.js";

interface GooglePickerDocument {
  id: string;
  name: string;
  url?: string;
  mimeType?: string;
}

interface GooglePickerResponse {
  action: string;
  docs?: GooglePickerDocument[];
}

interface GoogleDocsView {
  setSelectFolderEnabled(enabled: boolean): GoogleDocsView;
  setIncludeFolders(enabled: boolean): GoogleDocsView;
  setEnableDrives(enabled: boolean): GoogleDocsView;
  setMimeTypes(mimeTypes: string): GoogleDocsView;
  setParent?(parentId: string): GoogleDocsView;
}

interface GooglePickerInstance {
  setVisible(visible: boolean): void;
  dispose?: () => void;
}

interface GooglePickerBuilder {
  setOAuthToken(token: string): GooglePickerBuilder;
  setDeveloperKey(key: string): GooglePickerBuilder;
  setAppId(appId: string): GooglePickerBuilder;
  setOrigin(origin: string): GooglePickerBuilder;
  setTitle(title: string): GooglePickerBuilder;
  addView(view: GoogleDocsView): GooglePickerBuilder;
  enableFeature(feature: string): GooglePickerBuilder;
  setCallback(callback: (data: GooglePickerResponse) => void): GooglePickerBuilder;
  build(): GooglePickerInstance;
}

interface GooglePickerNamespace {
  Action: {
    PICKED: string;
    CANCEL: string;
    LOADED?: string;
    ERROR?: string;
  };
  Feature: {
    SUPPORT_DRIVES: string;
    MULTISELECT_ENABLED: string;
  };
  ViewId: {
    FOLDERS: string;
    SPREADSHEETS: string;
    DOCS: string;
  };
  DocsView: new (viewId?: string) => GoogleDocsView;
  PickerBuilder: new () => GooglePickerBuilder;
}

interface GoogleWindow {
  gapi?: {
    load(
      libraries: string,
      options: {
        callback: () => void;
        onerror?: () => void;
      },
    ): void;
  };
  google?: {
    picker?: GooglePickerNamespace;
  };
}

export interface PickDriveOptions {
  accessToken: string;
  title?: string;
}

export interface PickedDriveItem {
  id: string;
  name: string;
  url: string;
}

export interface PickedDrivePdfFile {
  id: string;
  name: string;
  webViewLink: string;
}

export interface PickedDriveImageFile {
  id: string;
  name: string;
  mimeType: string;
  webViewLink: string;
}

let pickerLoadPromise: Promise<GooglePickerNamespace> | null = null;

function getPickerApiKey(): string {
  const apiKey = (
    process.env.NEXT_PUBLIC_GOOGLE_WORKSPACE_API_KEY ||
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY ||
    ""
  ).trim();
  if (!apiKey) {
    throw new Error(
      "Missing Google Workspace API key (NEXT_PUBLIC_GOOGLE_WORKSPACE_API_KEY or NEXT_PUBLIC_FIREBASE_API_KEY).",
    );
  }
  return apiKey;
}

function loadGoogleApiScript(): Promise<void> {
  const win = window as unknown as GoogleWindow;
  if (win.gapi) {
    return Promise.resolve();
  }

  return new Promise<void>((resolve, reject) => {
    const existingScript = document.querySelector<HTMLScriptElement>(`script[src="${GOOGLE_API_SCRIPT_URL}"]`);
    if (existingScript) {
      if (win.gapi) {
        resolve();
        return;
      }
      existingScript.addEventListener("load", () => resolve(), { once: true });
      existingScript.addEventListener("error", () => reject(new Error("Failed to load Google API script.")), {
        once: true,
      });
      return;
    }

    const script = document.createElement("script");
    script.src = GOOGLE_API_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Failed to load Google API script."));
    document.head.appendChild(script);
  });
}

async function loadGooglePicker(): Promise<GooglePickerNamespace> {
  if (typeof window === "undefined") {
    throw new Error("Google Picker can only be used in the browser.");
  }

  const win = window as unknown as GoogleWindow;
  if (win.google?.picker) {
    return win.google.picker;
  }

  if (!pickerLoadPromise) {
    pickerLoadPromise = (async () => {
      await loadGoogleApiScript();
      if (!win.gapi) {
        throw new Error("Google API client (gapi) did not initialize.");
      }

      await new Promise<void>((resolve, reject) => {
        win.gapi?.load("picker", {
          callback: () => resolve(),
          onerror: () => reject(new Error("Failed to load Google Picker library.")),
        });
      });

      if (!win.google?.picker) {
        throw new Error("Google Picker namespace did not initialize.");
      }
      return win.google.picker;
    })().catch((err) => {
      pickerLoadPromise = null;
      throw err;
    });
  }

  return pickerLoadPromise;
}

function cleanupPickerDom() {
  if (typeof document === "undefined") return;
  for (const el of document.querySelectorAll(".picker-dialog, .picker-dialog-bg")) {
    el.remove();
  }
}

async function openGooglePicker(options: {
  accessToken: string;
  title?: string;
  multiselect?: boolean;
  buildView: (picker: GooglePickerNamespace) => GoogleDocsView;
}): Promise<GooglePickerDocument[] | null> {
  const apiKey = getPickerApiKey();
  const appId = (process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "").trim();
  const picker = await loadGooglePicker();

  // Clear any stale overlay left behind by an interrupted picker session
  cleanupPickerDom();

  return new Promise<GooglePickerDocument[] | null>((resolve, reject) => {
    let settled = false;
    let loaded = false;
    let instance: GooglePickerInstance | null = null;

    const finish = (outcome: { ok: true; docs: GooglePickerDocument[] | null } | { ok: false; error: Error }) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(loadTimer);
      window.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("click", onBackdropClick, true);
      try {
        instance?.setVisible(false);
        instance?.dispose?.();
      } catch {
        // ignore dispose errors
      }
      cleanupPickerDom();
      if (outcome.ok) {
        resolve(outcome.docs);
      } else {
        reject(outcome.error);
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        finish({ ok: true, docs: null });
      }
    };

    const onBackdropClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.classList?.contains("picker-dialog-bg")) {
        finish({ ok: true, docs: null });
      }
    };

    const loadTimer = window.setTimeout(() => {
      if (!loaded) {
        finish({
          ok: false,
          error: new Error(
            "Google Picker failed to load. Check that Google Picker API is enabled and allowed for this API key and domain.",
          ),
        });
      }
    }, 15_000);

    window.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("click", onBackdropClick, true);

    const builder = new picker.PickerBuilder()
      .setOAuthToken(options.accessToken)
      .setDeveloperKey(apiKey)
      .enableFeature(picker.Feature.SUPPORT_DRIVES)
      .addView(options.buildView(picker))
      .setCallback((data) => {
        if (data.action === (picker.Action.LOADED ?? "loaded")) {
          loaded = true;
          window.clearTimeout(loadTimer);
          return;
        }
        if (data.action === picker.Action.PICKED) {
          finish({ ok: true, docs: data.docs ?? [] });
        } else if (data.action === picker.Action.CANCEL) {
          finish({ ok: true, docs: null });
        } else if (data.action === (picker.Action.ERROR ?? "error")) {
          finish({
            ok: false,
            error: new Error("Google Picker encountered an error. Please try again."),
          });
        }
      });

    if (appId) {
      builder.setAppId(appId);
    }
    if (window.location?.origin) {
      builder.setOrigin(window.location.origin);
    }
    if (options.title) {
      builder.setTitle(options.title);
    }
    if (options.multiselect) {
      builder.enableFeature(picker.Feature.MULTISELECT_ENABLED);
    }

    instance = builder.build();
    instance.setVisible(true);
  });
}

export async function pickDriveFolder({ accessToken, title }: PickDriveOptions): Promise<PickedDriveItem | null> {
  const docs = await openGooglePicker({
    accessToken,
    title: title ?? "Select Google Drive Folder",
    buildView: (picker) =>
      new picker.DocsView(picker.ViewId.FOLDERS)
        .setSelectFolderEnabled(true)
        .setIncludeFolders(true)
        .setEnableDrives(true),
  });

  const folder = docs?.[0];
  if (!folder) return null;

  return {
    id: folder.id,
    name: folder.name,
    url: folder.url || `https://drive.google.com/drive/folders/${folder.id}`,
  };
}

export async function pickDriveSpreadsheet({ accessToken, title }: PickDriveOptions): Promise<PickedDriveItem | null> {
  const docs = await openGooglePicker({
    accessToken,
    title: title ?? "Select Google Spreadsheet",
    buildView: (picker) =>
      new picker.DocsView(picker.ViewId.SPREADSHEETS).setIncludeFolders(true).setEnableDrives(true),
  });

  const sheet = docs?.[0];
  if (!sheet) return null;

  return {
    id: sheet.id,
    name: sheet.name,
    url: sheet.url || `https://docs.google.com/spreadsheets/d/${sheet.id}/edit`,
  };
}

export async function pickDrivePdfFiles({
  accessToken,
  title,
}: PickDriveOptions): Promise<PickedDrivePdfFile[] | null> {
  const docs = await openGooglePicker({
    accessToken,
    title: title ?? "Select PDF Files from Google Drive",
    multiselect: true,
    buildView: (picker) =>
      new picker.DocsView(picker.ViewId.DOCS)
        .setMimeTypes("application/pdf")
        .setIncludeFolders(true)
        .setEnableDrives(true),
  });

  if (!docs || docs.length === 0) return null;

  return docs.map((doc) => ({
    id: doc.id,
    name: doc.name,
    webViewLink: doc.url || `https://drive.google.com/file/d/${doc.id}/view`,
  }));
}

export async function pickDriveImageFiles({
  accessToken,
  title,
  parentFolderId,
}: PickDriveOptions & { parentFolderId?: string }): Promise<PickedDriveImageFile[] | null> {
  const docs = await openGooglePicker({
    accessToken,
    title: title ?? "Select Activity Photos from Google Drive",
    multiselect: true,
    buildView: (picker) => {
      const view = new picker.DocsView(picker.ViewId.DOCS)
        .setMimeTypes("image/jpeg,image/png,image/webp")
        .setIncludeFolders(true)
        .setEnableDrives(true);
      if (parentFolderId && typeof view.setParent === "function") {
        view.setParent(parentFolderId);
      }
      return view;
    },
  });

  if (!docs || docs.length === 0) return null;

  return docs
    .filter((doc) => !doc.mimeType || doc.mimeType.startsWith("image/"))
    .map((doc) => ({
      id: doc.id,
      name: doc.name,
      mimeType: doc.mimeType || "image/jpeg",
      webViewLink: doc.url || `https://drive.google.com/file/d/${doc.id}/view`,
    }));
}
