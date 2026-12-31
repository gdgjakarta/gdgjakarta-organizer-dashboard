import { escapeHtml } from "./name-fit";
import { ensureFullLabelHtml } from "./templates";
import type {
  InventoryDescriptionAlign,
  InventoryLabelConfig,
  InventoryLogoLayout,
  InventoryLogoPreset,
  InventoryLogoSurface,
} from "./types";

export type { InventoryLogoPreset };

export const DEFAULT_INVENTORY_HORIZONTAL_LOGO_URL = "/brand-guidelines/primary-logo-dark.svg";
export const DEFAULT_INVENTORY_VERTICAL_LOGO_URL = "/brand-guidelines/tertiary-logo-light.svg";

export const INVENTORY_TAG_PRESETS = [
  "X-Banner",
  "Roll-Up Banner",
  "Backdrop",
  "Equipment",
  "Merch Box",
  "e-Money",
  "Stickers",
  "Enamel Pin",
  "Pin",
] as const;

export const MAX_CUSTOM_INVENTORY_TAG_PRESETS = 30;
export const MAX_CUSTOM_INVENTORY_LOGO_PRESETS = 30;

export const INVENTORY_LOGO_PRESETS: InventoryLogoPreset[] = [
  {
    id: "brand-primary-light",
    label: "GDG Jakarta - Primary Light",
    url: "/brand-guidelines/primary-logo-light.svg",
    layout: "horizontal",
    surface: "light",
  },
  {
    id: "brand-primary-dark",
    label: "GDG Jakarta - Primary Dark",
    url: "/brand-guidelines/primary-logo-dark.svg",
    layout: "horizontal",
    surface: "dark",
  },
  {
    id: "brand-secondary-light",
    label: "GDG Jakarta - Secondary Light",
    url: "/brand-guidelines/secondary-logo-light.svg",
    layout: "horizontal",
    surface: "light",
  },
  {
    id: "brand-secondary-dark",
    label: "GDG Jakarta - Secondary Dark",
    url: "/brand-guidelines/secondary-logo-dark.svg",
    layout: "horizontal",
    surface: "dark",
  },
  {
    id: "brand-tertiary-light",
    label: "GDG Jakarta - Tertiary Light",
    url: "/brand-guidelines/tertiary-logo-light.svg",
    layout: "vertical",
    surface: "light",
  },
  {
    id: "brand-tertiary-dark",
    label: "GDG Jakarta - Tertiary Dark",
    url: "/brand-guidelines/tertiary-logo-dark.svg",
    layout: "vertical",
    surface: "dark",
  },
];

export const DEFAULT_INVENTORY_LABEL_CONFIG: InventoryLabelConfig = {
  labelTag: "X-Banner",
  itemName: "GDG Jakarta - Primary Dark",
  includeLogo: true,
  itemDescription: "",
  itemDescriptionAlign: "center",
  logoUrl: DEFAULT_INVENTORY_HORIZONTAL_LOGO_URL,
  logoSurface: "dark",
  logoLayout: "horizontal",
};

const HTTP_URL_RE = /^https?:\/\/[^/?#\s"'<>]+([/?#][^\s"'<>]*)?$/i;
const RELATIVE_PATH_RE = /^\/[^/\\\s"'<>][^\s"'<>]*$/;

function hasAsciiControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

export function isValidInventoryLogoUrl(rawUrl?: string | null): boolean {
  const trimmed = (rawUrl ?? "").trim();
  if (!trimmed) return true;
  if (trimmed.length > 2048) return false;
  if (hasAsciiControlChar(trimmed)) return false;
  return HTTP_URL_RE.test(trimmed) || RELATIVE_PATH_RE.test(trimmed);
}

export function sanitizeInventoryLogoUrl(rawUrl?: string | null, options?: { origin?: string }): string {
  const trimmed = (rawUrl ?? "").trim();
  if (!trimmed || !isValidInventoryLogoUrl(trimmed)) return "";
  const normalized = trimmed.replace(/^https?:/i, (s) => s.toLowerCase());
  const origin = options?.origin?.trim().replace(/\/+$/, "");
  if (normalized.startsWith("/") && origin) {
    return `${origin}${normalized}`;
  }
  return normalized;
}

export function normalizeInventoryLabelConfig(raw?: Partial<InventoryLabelConfig> | null): InventoryLabelConfig {
  const logoSurface: InventoryLogoSurface =
    raw?.logoSurface === "dark" || raw?.logoSurface === "light"
      ? raw.logoSurface
      : DEFAULT_INVENTORY_LABEL_CONFIG.logoSurface;
  const logoLayout: InventoryLogoLayout =
    raw?.logoLayout === "horizontal" || raw?.logoLayout === "vertical"
      ? raw.logoLayout
      : DEFAULT_INVENTORY_LABEL_CONFIG.logoLayout;
  const logoUrl =
    typeof raw?.logoUrl === "string" && isValidInventoryLogoUrl(raw.logoUrl)
      ? sanitizeInventoryLogoUrl(raw.logoUrl)
      : DEFAULT_INVENTORY_LABEL_CONFIG.logoUrl;

  const itemDescriptionAlign: InventoryDescriptionAlign =
    raw?.itemDescriptionAlign === "left" || raw?.itemDescriptionAlign === "right" ? raw.itemDescriptionAlign : "center";

  return {
    labelTag: (typeof raw?.labelTag === "string" ? raw.labelTag : DEFAULT_INVENTORY_LABEL_CONFIG.labelTag).slice(0, 60),
    itemName: (typeof raw?.itemName === "string" ? raw.itemName : DEFAULT_INVENTORY_LABEL_CONFIG.itemName).slice(
      0,
      200,
    ),
    includeLogo: typeof raw?.includeLogo === "boolean" ? raw.includeLogo : true,
    itemDescription: (typeof raw?.itemDescription === "string" ? raw.itemDescription : "").slice(0, 1000),
    itemDescriptionAlign,
    logoUrl,
    logoSurface,
    logoLayout,
  };
}

export function getDefaultLogoUrlForLayout(layout: InventoryLogoLayout): string {
  return layout === "vertical" ? DEFAULT_INVENTORY_VERTICAL_LOGO_URL : DEFAULT_INVENTORY_HORIZONTAL_LOGO_URL;
}

const BUILTIN_TAG_PRESET_KEYS = new Set(INVENTORY_TAG_PRESETS.map((tag) => tag.toLowerCase()));

/**
 * Sanitizes and bounds custom organizer label tag presets (max 30, max 60 chars, deduplicated case-insensitively).
 */
export function normalizeInventoryTagPresets(raw?: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>(BUILTIN_TAG_PRESET_KEYS);
  const result: string[] = [];
  for (const item of raw) {
    if (result.length >= MAX_CUSTOM_INVENTORY_TAG_PRESETS) break;
    if (typeof item !== "string") continue;
    const trimmed = item.trim().slice(0, 60);
    const key = trimmed.toLowerCase();
    if (!trimmed || seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

const BUILTIN_PRESET_IDS = new Set(INVENTORY_LOGO_PRESETS.map((p) => p.id));

export function isBuiltinInventoryLogoPresetId(id: string): boolean {
  return BUILTIN_PRESET_IDS.has(id);
}

/**
 * Sanitizes and bounds saved organizer logo presets (custom presets + built-in overrides, max 30, valid non-empty URLs, unique IDs).
 */
export function normalizeInventoryLogoPresets(raw?: unknown): InventoryLogoPreset[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: InventoryLogoPreset[] = [];
  for (const item of raw) {
    if (result.length >= MAX_CUSTOM_INVENTORY_LOGO_PRESETS) break;
    if (!item || typeof item !== "object") continue;
    const candidate = item as Partial<InventoryLogoPreset>;
    const id = typeof candidate.id === "string" ? candidate.id.trim().slice(0, 64) : "";
    const label = typeof candidate.label === "string" ? candidate.label.trim().slice(0, 80) : "";
    const url = typeof candidate.url === "string" ? sanitizeInventoryLogoUrl(candidate.url) : "";
    const layout: InventoryLogoLayout = candidate.layout === "vertical" ? "vertical" : "horizontal";
    const surface: InventoryLogoSurface = candidate.surface === "dark" ? "dark" : "light";
    if (!id || !label || !url || seen.has(id)) continue;
    seen.add(id);
    result.push({ id, label, url, layout, surface });
  }
  return result;
}

/**
 * Merges saved built-in overrides onto the default Brand Kit presets and separates custom presets.
 */
export function resolveInventoryLogoPresets(saved?: unknown): {
  builtinPresets: InventoryLogoPreset[];
  customPresets: InventoryLogoPreset[];
  hasBuiltinOverrides: boolean;
} {
  const normalized = normalizeInventoryLogoPresets(saved);
  const overrideMap = new Map<string, InventoryLogoPreset>();
  const customPresets: InventoryLogoPreset[] = [];
  for (const preset of normalized) {
    if (BUILTIN_PRESET_IDS.has(preset.id)) {
      overrideMap.set(preset.id, preset);
    } else {
      customPresets.push(preset);
    }
  }
  const builtinPresets = INVENTORY_LOGO_PRESETS.map((preset) => overrideMap.get(preset.id) ?? preset);
  return { builtinPresets, customPresets, hasBuiltinOverrides: overrideMap.size > 0 };
}

/**
 * Computes the largest font size (pt) that fits multiline description text inside the logo box without JS.
 */
export function computeInventoryDescriptionFontPt(
  text: string,
  widthMm = 50,
  heightMm = 30,
  orientation: "portrait" | "landscape" = "landscape",
  layout: InventoryLogoLayout = "horizontal",
): number {
  const isPortrait = orientation === "portrait" || heightMm > widthMm;
  const baseW = isPortrait ? 30 : 50;
  const baseH = isPortrait ? 50 : 30;
  const scale = Math.max(0.7, Math.min(2.0, Math.min(widthMm / baseW, heightMm / baseH)));
  const boxW = layout === "vertical" ? Math.max(8, 18 * scale - 2.4 * scale) : Math.max(12, widthMm - 9 * scale);
  const boxH = layout === "vertical" ? Math.max(8, heightMm - 6.4 * scale) : Math.max(6, heightMm * 0.42);
  const lines = text.split(/\r?\n/);
  const maxPt = Math.round(9.5 * scale * 10) / 10;
  const minPt = Math.round(3.2 * scale * 10) / 10;
  const ptToMm = 0.352778;

  for (let pt = maxPt; pt >= minPt; pt = Math.round((pt - 0.2) * 10) / 10) {
    const charW = pt * ptToMm * 0.52;
    const lineH = pt * ptToMm * 1.22;
    const charsPerLine = Math.max(1, Math.floor(boxW / charW));
    let totalLines = 0;
    for (const line of lines) {
      totalLines += Math.max(1, Math.ceil(line.length / charsPerLine));
    }
    if (totalLines * lineH <= boxH) {
      return pt;
    }
  }
  return minPt;
}

/**
 * Generates core CSS dynamically sized to the configured paper roll dimensions and orientation.
 */
export function buildInventoryLabelCoreCss(
  widthMm = 50,
  heightMm = 30,
  orientation: "portrait" | "landscape" = "landscape",
): string {
  const isPortrait = orientation === "portrait" || heightMm > widthMm;
  const baseW = isPortrait ? 30 : 50;
  const baseH = isPortrait ? 50 : 30;
  const scale = Math.max(0.7, Math.min(2.0, Math.min(widthMm / baseW, heightMm / baseH)));
  const round2 = (n: number) => Math.round(n * 100) / 100;

  return `      @page {
        size: ${widthMm}mm ${heightMm}mm;
        margin: 0;
      }
      * {
        box-sizing: border-box;
        margin: 0;
        padding: 0;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
      html,
      body {
        margin: 0;
        padding: 0;
        width: ${widthMm}mm;
        height: ${heightMm}mm;
        overflow: hidden;
        font-family: 'Google Sans', 'Google Sans Flex', -apple-system, BlinkMacSystemFont, Arial, sans-serif;
        font-weight: 400;
        background-color: #ffffff;
        color: #000000;
        -webkit-font-smoothing: antialiased;
      }
      .banner-label {
        width: ${widthMm}mm;
        height: ${heightMm}mm;
        padding: ${round2(2 * scale)}mm ${round2(2.5 * scale)}mm;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        gap: ${round2(1.5 * scale)}mm;
        overflow: hidden;
      }
      .banner-label.layout-vertical {
        flex-direction: row;
        align-items: stretch;
        gap: ${round2(2 * scale)}mm;
      }
      .label-header {
        flex: 0 0 auto;
        width: 100%;
        display: flex;
        flex-direction: column;
        gap: ${round2(0.8 * scale)}mm;
        border-bottom: 0.3mm solid #000000;
        padding-bottom: ${round2(1.2 * scale)}mm;
      }
      .banner-label.layout-vertical .label-header {
        flex: 1 1 0%;
        width: auto;
        min-width: 0;
        justify-content: center;
        gap: ${round2(1 * scale)}mm;
        border-bottom: none;
        padding-bottom: 0;
        border-right: 0.3mm solid #000000;
        padding-right: ${round2(2 * scale)}mm;
      }
      .label-tag {
        align-self: flex-start;
        font-size: ${round2(5 * scale)}pt;
        font-weight: 700;
        padding: ${round2(0.4 * scale)}mm ${round2(1.2 * scale)}mm;
        background-color: #000000;
        color: #ffffff;
        border-radius: 2px;
        letter-spacing: 0.5px;
        text-transform: uppercase;
        line-height: 1.1;
      }
      .label-tag:empty {
        display: none;
      }
      .banner-name {
        width: 100%;
        font-size: ${round2(8.5 * scale)}pt;
        font-weight: 500;
        line-height: 1.15;
        white-space: normal;
        overflow-wrap: break-word;
        word-break: break-word;
        display: -webkit-box;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
        overflow: hidden;
      }
      .banner-label.layout-vertical .banner-name {
        line-height: 1.18;
        -webkit-line-clamp: 4;
      }
      .logo-section {
        flex: 1;
        min-height: 0;
        width: 100%;
        display: flex;
        align-items: center;
        justify-content: center;
        overflow: hidden;
        background-color: #ffffff;
        border: 0.25mm solid #d0d0d0;
        border-radius: ${round2(1.5 * scale)}mm;
        padding: ${round2(1.2 * scale)}mm ${round2(2 * scale)}mm;
      }
      .banner-label.layout-vertical .logo-section {
        flex: 0 0 ${round2(18 * scale)}mm;
        width: ${round2(18 * scale)}mm;
        height: 100%;
        padding: ${round2(1.2 * scale)}mm;
      }
      .logo-section.dark-bg {
        background-color: #000000;
        border-color: #000000;
      }
      .logo-section img {
        max-width: 100%;
        max-height: 100%;
        width: auto;
        height: auto;
        object-fit: contain;
        display: block;
      }
      .item-description {
        width: 100%;
        max-height: 100%;
        overflow: hidden;
        text-align: center;
        white-space: pre-wrap;
        overflow-wrap: break-word;
        word-break: break-word;
        line-height: 1.22;
        font-weight: 400;
        color: #000000;
      }
      .logo-section.dark-bg .item-description {
        color: #ffffff;
      }`;
}

/**
 * Generates the default editable HTML template for Inventory Labels with `[[token]]` placeholders.
 */
export function buildDefaultInventoryLabelTemplate(
  widthMm = 50,
  heightMm = 30,
  orientation: "portrait" | "landscape" = "landscape",
): string {
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>[[labelTag]] Label: [[itemName]]</title>
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link
      href="https://fonts.googleapis.com/css2?family=Google+Sans:wght@400;500;700&family=Google+Sans+Flex:wght@100..900&display=block"
      rel="stylesheet"
    />
    <style>
${buildInventoryLabelCoreCss(widthMm, heightMm, orientation)}
    </style>
  </head>
  <body>
    <div class="banner-label [[logoLayoutClass]]">
      <div class="label-header">
        <span class="label-tag">[[labelTag]]</span>
        <div class="banner-name">[[itemName]]</div>
      </div>

      <div class="logo-section [[logoSurfaceClass]]">
        [[logoImg]]
      </div>
    </div>
  </body>
</html>`;
}

export const DEFAULT_INVENTORY_LABEL_TEMPLATE = buildDefaultInventoryLabelTemplate(50, 30, "landscape");

/**
 * Synchronizes the <style> block inside an Inventory Label HTML template when paper dimensions or orientation change.
 */
export function syncInventoryTemplateDimensions(
  html: string,
  widthMm: number,
  heightMm: number,
  orientation: "portrait" | "landscape",
): string {
  const trimmed = html?.trim() ?? "";
  if (!trimmed) {
    return buildDefaultInventoryLabelTemplate(widthMm, heightMm, orientation);
  }
  const newCss = buildInventoryLabelCoreCss(widthMm, heightMm, orientation);
  if (/<style[^>]*>[\s\S]*?<\/style>/i.test(trimmed)) {
    return trimmed.replace(/<style[^>]*>[\s\S]*?<\/style>/i, () => `<style>\n${newCss}\n    </style>`);
  }
  return buildDefaultInventoryLabelTemplate(widthMm, heightMm, orientation);
}

export function renderInventoryLabelTemplate(
  templateHtml: string,
  config: InventoryLabelConfig,
  options?: {
    widthMm?: number;
    heightMm?: number;
    orientation?: "portrait" | "landscape";
    assetOrigin?: string;
  },
): string {
  const widthMm = options?.widthMm ?? 50;
  const heightMm = options?.heightMm ?? 30;
  const orientation = options?.orientation ?? "landscape";

  const safeLogoUrl = sanitizeInventoryLogoUrl(config.logoUrl, { origin: options?.assetOrigin });
  const escapedTag = escapeHtml(config.labelTag ?? "");
  const escapedName = escapeHtml(config.itemName ?? "");
  const escapedLogoUrl = escapeHtml(safeLogoUrl);
  const logoLayoutClass = config.logoLayout === "vertical" ? "layout-vertical" : "";
  const logoSurfaceClass = config.logoSurface === "dark" ? "dark-bg" : "";
  const includeLogo = config.includeLogo !== false;
  const rawDescription = (config.itemDescription ?? "").trim();
  const escapedDescription = escapeHtml(rawDescription).replace(/\r?\n/g, "<br />");
  const descriptionAlign: InventoryDescriptionAlign =
    config.itemDescriptionAlign === "left" || config.itemDescriptionAlign === "right"
      ? config.itemDescriptionAlign
      : "center";
  const descriptionColor = config.logoSurface === "dark" ? "#ffffff" : "#000000";
  const descFontPt = computeInventoryDescriptionFontPt(
    rawDescription,
    widthMm,
    heightMm,
    orientation,
    config.logoLayout,
  );
  const logoImgHtml = includeLogo
    ? safeLogoUrl
      ? `<img src="${escapedLogoUrl}" alt="${escapedName || "Inventory Logo"}" />`
      : ""
    : rawDescription
      ? `<div class="item-description" style="width:100%;max-height:100%;overflow:hidden;font-size:${descFontPt}pt;line-height:1.22;text-align:${descriptionAlign};white-space:pre-wrap;overflow-wrap:break-word;word-break:break-word;color:${descriptionColor};">${escapedDescription}</div>`
      : "";

  const replacements: Array<[string, string]> = [
    ["[[labelTag]]", escapedTag],
    ["[[itemName]]", escapedName],
    ["[[logoUrl]]", escapedLogoUrl],
    ["[[logoSurfaceClass]]", logoSurfaceClass],
    ["[[logoLayoutClass]]", logoLayoutClass],
  ];

  let rendered = templateHtml;
  for (const [token, value] of replacements) {
    rendered = rendered.replaceAll(token, () => value);
  }
  // Replace [[logoImg]] after text tokens so escaped user text can never double-interpolate.
  rendered = rendered.replace(/\[\[\s*logoImg\s*\]\]/gi, () => logoImgHtml);

  // Return script-free HTML so stored print_jobs.rendered_html passes Firestore isSafePrinterHtml.
  return ensureFullLabelHtml(rendered, widthMm, heightMm, orientation);
}

export function buildInventoryLabelHtml(
  config: InventoryLabelConfig,
  options?: {
    widthMm?: number;
    heightMm?: number;
    orientation?: "portrait" | "landscape";
    templateHtml?: string;
    assetOrigin?: string;
  },
): string {
  const widthMm = options?.widthMm ?? 50;
  const heightMm = options?.heightMm ?? 30;
  const orientation = options?.orientation ?? "landscape";
  const template = options?.templateHtml?.trim() || buildDefaultInventoryLabelTemplate(widthMm, heightMm, orientation);
  return renderInventoryLabelTemplate(template, config, {
    widthMm,
    heightMm,
    orientation,
    assetOrigin: options?.assetOrigin,
  });
}
