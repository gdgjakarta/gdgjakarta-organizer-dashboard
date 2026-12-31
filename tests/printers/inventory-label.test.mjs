/**
 * Inventory Label Template Engine, URL Hygiene & Firestore Rules Invariants
 *
 * Tests `@/lib/printers/inventory-label` via Node's native TypeScript strip-types loader
 * plus static invariants in `firestore.rules`.
 *
 * Run:
 *   node --test tests/printers/inventory-label.test.mjs
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "../..");

function resolveTsFile(candidateBase) {
  for (const ext of [".ts", ".tsx", ".js", ".mjs"]) {
    const full = candidateBase.endsWith(ext) ? candidateBase : `${candidateBase}${ext}`;
    if (fs.existsSync(full) && fs.statSync(full).isFile()) {
      return pathToFileURL(full).href;
    }
  }
  return null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/")) {
      const target = path.join(REPO_ROOT, "src", specifier.slice(2));
      const resolved = resolveTsFile(target);
      if (resolved) {
        return { url: resolved, shortCircuit: true };
      }
    }
    if ((specifier.startsWith("./") || specifier.startsWith("../")) && context.parentURL?.startsWith("file://")) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const resolved = resolveTsFile(path.resolve(parentDir, specifier));
      if (resolved) {
        return { url: resolved, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
});

const inventoryLabel = await import("@/lib/printers/inventory-label");

const {
  DEFAULT_INVENTORY_HORIZONTAL_LOGO_URL,
  DEFAULT_INVENTORY_VERTICAL_LOGO_URL,
  DEFAULT_INVENTORY_LABEL_CONFIG,
  DEFAULT_INVENTORY_LABEL_TEMPLATE,
  INVENTORY_LOGO_PRESETS,
  INVENTORY_TAG_PRESETS,
  MAX_CUSTOM_INVENTORY_TAG_PRESETS,
  MAX_CUSTOM_INVENTORY_LOGO_PRESETS,
  isValidInventoryLogoUrl,
  sanitizeInventoryLogoUrl,
  normalizeInventoryLabelConfig,
  normalizeInventoryTagPresets,
  normalizeInventoryLogoPresets,
  resolveInventoryLogoPresets,
  computeInventoryDescriptionFontPt,
  buildInventoryLabelCoreCss,
  buildDefaultInventoryLabelTemplate,
  syncInventoryTemplateDimensions,
  renderInventoryLabelTemplate,
  buildInventoryLabelHtml,
} = inventoryLabel;

function extractRuleBlock(rules, headerPattern, name) {
  const match = rules.match(headerPattern);
  assert.ok(match, `${name} block missing from firestore.rules`);
  return match[0];
}

describe("Inventory label rendering across all 4 layout × surface combinations", () => {
  const cases = [
    {
      name: "horizontal/dark",
      logoLayout: "horizontal",
      logoSurface: "dark",
      logoUrl: DEFAULT_INVENTORY_HORIZONTAL_LOGO_URL,
      expectVertical: false,
      expectDarkBg: true,
    },
    {
      name: "horizontal/light",
      logoLayout: "horizontal",
      logoSurface: "light",
      logoUrl: DEFAULT_INVENTORY_HORIZONTAL_LOGO_URL,
      expectVertical: false,
      expectDarkBg: false,
    },
    {
      name: "vertical/light",
      logoLayout: "vertical",
      logoSurface: "light",
      logoUrl: DEFAULT_INVENTORY_VERTICAL_LOGO_URL,
      expectVertical: true,
      expectDarkBg: false,
    },
    {
      name: "vertical/dark",
      logoLayout: "vertical",
      logoSurface: "dark",
      logoUrl: DEFAULT_INVENTORY_VERTICAL_LOGO_URL,
      expectVertical: true,
      expectDarkBg: true,
    },
  ];

  for (const tc of cases) {
    test(`renders ${tc.name} at 50mm × 30mm landscape with expected classes, CSS rules, logo URL, and alt text`, () => {
      const config = {
        labelTag: "X-Banner",
        itemName: "GDG Jakarta Banner",
        logoUrl: tc.logoUrl,
        logoLayout: tc.logoLayout,
        logoSurface: tc.logoSurface,
      };

      const html = buildInventoryLabelHtml(config, {
        widthMm: 50,
        heightMm: 30,
        orientation: "landscape",
      });
      const directRendered = renderInventoryLabelTemplate(DEFAULT_INVENTORY_LABEL_TEMPLATE, config, {
        widthMm: 50,
        heightMm: 30,
        orientation: "landscape",
      });
      assert.equal(html, directRendered);

      assert.match(html, /@page\s*\{\s*size:\s*50mm 30mm;/);

      if (tc.expectVertical) {
        assert.match(html, /class="banner-label\s+layout-vertical"/);
      } else {
        assert.match(html, /class="banner-label\s*"/);
        assert.equal(/class="banner-label\s+layout-vertical"/.test(html), false);
      }

      if (tc.expectDarkBg) {
        assert.match(html, /class="logo-section\s+dark-bg"/);
      } else {
        assert.match(html, /class="logo-section\s*"/);
        assert.equal(/class="logo-section\s+dark-bg"/.test(html), false);
      }

      assert.match(html, /flex:\s*0\s+0\s+18mm;/);
      assert.match(html, /-webkit-line-clamp:\s*2;/);
      assert.match(html, /-webkit-line-clamp:\s*4;/);
      assert.match(html, /border-bottom:\s*0\.3mm\s+solid\s+#000000;/);
      assert.match(html, /border-right:\s*0\.3mm\s+solid\s+#000000;/);
      assert.match(html, /border:\s*0\.25mm\s+solid\s+#d0d0d0;/);
      assert.match(html, /\.logo-section\.dark-bg\s*\{[^}]*background-color:\s*#000000;\s*border-color:\s*#000000;/);

      assert.ok(html.includes(`<img src="${tc.logoUrl}" alt="GDG Jakarta Banner" />`));
    });
  }

  test("uses 'Inventory Logo' fallback alt text when itemName is empty and omits <img> when logoUrl is empty", () => {
    const withLogoNoName = buildInventoryLabelHtml({
      labelTag: "Equipment",
      itemName: "",
      logoUrl: DEFAULT_INVENTORY_HORIZONTAL_LOGO_URL,
      logoLayout: "horizontal",
      logoSurface: "dark",
    });
    assert.ok(withLogoNoName.includes(`<img src="${DEFAULT_INVENTORY_HORIZONTAL_LOGO_URL}" alt="Inventory Logo" />`));

    const withoutLogo = buildInventoryLabelHtml({
      labelTag: "Merch Box",
      itemName: "Stickers",
      logoUrl: "",
      logoLayout: "horizontal",
      logoSurface: "light",
    });
    assert.equal(/<img\b/i.test(withoutLogo), false);
  });

  test("renders multiline Item Description with auto-fit font size when includeLogo is false", () => {
    const shortHtml = buildInventoryLabelHtml({
      labelTag: "e-Money",
      itemName: "Combo - Flazz BCA",
      includeLogo: false,
      itemDescription: "Qty: 10 pcs",
      logoUrl: DEFAULT_INVENTORY_HORIZONTAL_LOGO_URL,
      logoLayout: "horizontal",
      logoSurface: "light",
    });
    const longText = "Line 1: GDG Jakarta DevFest\nLine 2: Limited edition cards\nLine 3: Keep dry & sealed in box\nLine 4: Handle with care";
    const longHtml = buildInventoryLabelHtml({
      labelTag: "e-Money",
      itemName: "Combo - Flazz BCA",
      includeLogo: false,
      itemDescription: longText,
      itemDescriptionAlign: "left",
      logoUrl: DEFAULT_INVENTORY_HORIZONTAL_LOGO_URL,
      logoLayout: "horizontal",
      logoSurface: "dark",
    });

    assert.equal(/<img\b/i.test(shortHtml), false);
    assert.ok(shortHtml.includes('class="item-description"'));
    assert.ok(shortHtml.includes("text-align:center"));
    assert.ok(shortHtml.includes("Qty: 10 pcs"));
    assert.ok(longHtml.includes("text-align:left"));
    assert.ok(longHtml.includes("Line 1: GDG Jakarta DevFest<br />Line 2: Limited edition cards"));

    const shortPt = computeInventoryDescriptionFontPt("Qty: 10 pcs", 50, 30, "landscape", "horizontal");
    const longPt = computeInventoryDescriptionFontPt(longText, 50, 30, "landscape", "horizontal");
    assert.ok(shortPt > longPt, `Expected short description (${shortPt}pt) > long description (${longPt}pt)`);
  });

  test("exposes all 6 Brand Kit logo presets with GDG Jakarta default names and valid URLs", () => {
    assert.deepEqual(
      INVENTORY_LOGO_PRESETS.map((p) => p.label),
      [
        "GDG Jakarta - Primary Light",
        "GDG Jakarta - Primary Dark",
        "GDG Jakarta - Secondary Light",
        "GDG Jakarta - Secondary Dark",
        "GDG Jakarta - Tertiary Light",
        "GDG Jakarta - Tertiary Dark",
      ],
    );
    assert.equal(DEFAULT_INVENTORY_LABEL_CONFIG.itemName, "GDG Jakarta - Primary Dark");
    assert.deepEqual([...INVENTORY_TAG_PRESETS], [
      "X-Banner",
      "Roll-Up Banner",
      "Backdrop",
      "Equipment",
      "Merch Box",
      "e-Money",
      "Stickers",
      "Enamel Pin",
      "Pin",
    ]);
    for (const preset of INVENTORY_LOGO_PRESETS) {
      assert.equal(isValidInventoryLogoUrl(preset.url), true, `Preset ${preset.id} URL invalid: ${preset.url}`);
    }
  });
});

describe("syncInventoryTemplateDimensions scaling and fallback", () => {
  test("scales CSS accurately for 60×40mm landscape (scale = 1.2)", () => {
    const synced = syncInventoryTemplateDimensions(DEFAULT_INVENTORY_LABEL_TEMPLATE, 60, 40, "landscape");
    assert.match(synced, /@page\s*\{\s*size:\s*60mm 40mm;/);
    assert.match(synced, /padding:\s*2\.4mm\s+3mm;/);
    assert.match(synced, /flex:\s*0\s+0\s+21\.6mm;/);
    assert.match(synced, /width:\s*21\.6mm;/);
    assert.match(synced, /font-size:\s*6pt;/);
    assert.match(synced, /font-size:\s*10\.2pt;/);
  });

  test("scales CSS accurately for 40×30mm landscape (scale = 0.8)", () => {
    const synced = syncInventoryTemplateDimensions(DEFAULT_INVENTORY_LABEL_TEMPLATE, 40, 30, "landscape");
    assert.match(synced, /@page\s*\{\s*size:\s*40mm 30mm;/);
    assert.match(synced, /padding:\s*1\.6mm\s+2mm;/);
    assert.match(synced, /flex:\s*0\s+0\s+14\.4mm;/);
    assert.match(synced, /width:\s*14\.4mm;/);
    assert.match(synced, /font-size:\s*4pt;/);
    assert.match(synced, /font-size:\s*6\.8pt;/);
  });

  test("falls back to full default template when HTML lacks a <style> block", () => {
    const noStyleHtml = `<div class="banner-label"><span>Custom Body Only</span></div>`;
    const fallback = syncInventoryTemplateDimensions(noStyleHtml, 60, 40, "landscape");
    const expected = buildDefaultInventoryLabelTemplate(60, 40, "landscape");
    assert.equal(fallback, expected);
    assert.ok(fallback.includes(buildInventoryLabelCoreCss(60, 40, "landscape")));
  });
});

describe("XSS escaping and double-interpolation protection", () => {
  test("escapes HTML, quotes, and [[logoUrl]] inside labelTag and itemName without double-interpolation", () => {
    const maliciousTag = `<script>alert("x")</script> [[logoUrl]]`;
    const maliciousName = `Banner "Pro" <script>evil()</script> [[logoUrl]] [[logoImg]]`;
    const logoUrl = "https://assets.gdgjakarta.org/gdg-jakarta/unique-sentinel.png";

    const html = buildInventoryLabelHtml({
      labelTag: maliciousTag,
      itemName: maliciousName,
      logoUrl,
      logoLayout: "horizontal",
      logoSurface: "dark",
    });

    const tagMatch = html.match(/<span class="label-tag">([\s\S]*?)<\/span>/);
    const nameMatch = html.match(/<div class="banner-name">([\s\S]*?)<\/div>/);
    assert.ok(tagMatch, ".label-tag element missing");
    assert.ok(nameMatch, ".banner-name element missing");

    for (const content of [tagMatch[1], nameMatch[1]]) {
      assert.equal(content.includes("<script>"), false);
      assert.equal(content.includes('""'), false);
      assert.equal(content.includes("[[logoUrl]]"), false);
      assert.equal(content.includes("unique-sentinel.png"), false);
      assert.ok(content.includes("&lt;script&gt;"));
      assert.ok(content.includes("&quot;"));
      assert.ok(content.includes("&#91;&#91;logoUrl&#93;&#93;"));
    }

    assert.equal(nameMatch[1].includes("<img"), false);
    assert.ok(nameMatch[1].includes("&#91;&#91;logoImg&#93;&#93;"));
    assert.equal(html.split("unique-sentinel.png").length - 1, 1);
  });
});

describe("Inventory logo URL validation and sanitization", () => {
  test("accepts valid https/http URLs, single-slash relative paths, and empty string", () => {
    assert.equal(isValidInventoryLogoUrl("https://assets.gdgjakarta.org/logo.png"), true);
    assert.equal(isValidInventoryLogoUrl("http://example.com/logo.png"), true);
    assert.equal(isValidInventoryLogoUrl("/brand-guidelines/primary-logo-light.svg"), true);
    assert.equal(isValidInventoryLogoUrl(""), true);
    assert.equal(isValidInventoryLogoUrl("   "), true);
  });

  test("rejects dangerous schemes, protocol-relative URLs, empty hosts, bare /, control chars, whitespace, quotes, and angle brackets", () => {
    const invalidUrls = [
      "javascript:alert(1)",
      "data:image/svg+xml,<svg onload=alert(1)></svg>",
      "vbscript:msgbox(1)",
      "//evil.com/logo.png",
      "https:///?x",
      "https://",
      "/",
      "https://example.com/logo\n.png",
      "https://example.com/logo\u0000.png",
      "https://example.com/logo\u007f.png",
      "/brand-guidelines/logo\u0000.svg",
      "https://example.com/bad url.png",
      'https://example.com/logo.png"onerror="x',
      "https://example.com/logo.png'onerror='x",
      "https://example.com/<script>.png",
      "https://example.com/logo>.png",
    ];

    for (const url of invalidUrls) {
      assert.equal(isValidInventoryLogoUrl(url), false, `Expected invalid URL to be rejected: ${url}`);
      assert.equal(sanitizeInventoryLogoUrl(url, { origin: "https://gdgjakarta.com" }), "");
    }
  });

  test("normalizes uppercase HTTPS scheme to lowercase in sanitizeInventoryLogoUrl and normalizeInventoryLabelConfig", () => {
    const upperUrl = "HTTPS://assets.gdgjakarta.org/gdg-jakarta/gdg-jakarta-horizontal.png";
    const expectedUrl = "https://assets.gdgjakarta.org/gdg-jakarta/gdg-jakarta-horizontal.png";

    assert.equal(isValidInventoryLogoUrl(upperUrl), true);
    assert.equal(sanitizeInventoryLogoUrl(upperUrl), expectedUrl);
    assert.equal(normalizeInventoryLabelConfig({ logoUrl: upperUrl }).logoUrl, expectedUrl);
  });

  test("resolves relative paths against assetOrigin and strips trailing slashes", () => {
    const relative = "/brand-guidelines/primary-logo-light.svg";
    assert.equal(
      sanitizeInventoryLogoUrl(relative, { origin: "https://gdgjakarta.com" }),
      "https://gdgjakarta.com/brand-guidelines/primary-logo-light.svg",
    );
    assert.equal(
      sanitizeInventoryLogoUrl(relative, { origin: "https://gdgjakarta.com///" }),
      "https://gdgjakarta.com/brand-guidelines/primary-logo-light.svg",
    );

    const html = buildInventoryLabelHtml(
      {
        labelTag: "X-Banner",
        itemName: "Brand Kit Test",
        logoUrl: relative,
        logoLayout: "horizontal",
        logoSurface: "light",
      },
      { assetOrigin: "https://gdgjakarta.com" },
    );
    assert.ok(html.includes('src="https://gdgjakarta.com/brand-guidelines/primary-logo-light.svg"'));
  });
});

describe("normalizeInventoryLabelConfig", () => {
  test("defaults missing or invalid logoSurface and logoLayout while preserving empty logoUrl", () => {
    assert.deepEqual(normalizeInventoryLabelConfig(null), DEFAULT_INVENTORY_LABEL_CONFIG);
    assert.deepEqual(normalizeInventoryLabelConfig(undefined), DEFAULT_INVENTORY_LABEL_CONFIG);

    const normalized = normalizeInventoryLabelConfig({
      logoUrl: "",
      logoSurface: /** @type {any} */ ("neon"),
      logoLayout: /** @type {any} */ ("diagonal"),
    });

    assert.equal(normalized.logoUrl, "");
    assert.equal(normalized.logoSurface, DEFAULT_INVENTORY_LABEL_CONFIG.logoSurface);
    assert.equal(normalized.logoLayout, DEFAULT_INVENTORY_LABEL_CONFIG.logoLayout);
    assert.equal(normalized.labelTag, DEFAULT_INVENTORY_LABEL_CONFIG.labelTag);
    assert.equal(normalized.itemName, DEFAULT_INVENTORY_LABEL_CONFIG.itemName);
  });

  test("clamps labelTag to 60 chars and itemName to 200 chars while preserving empty whitespace logoUrl", () => {
    const normalized = normalizeInventoryLabelConfig({
      labelTag: "T".repeat(85),
      itemName: "I".repeat(260),
      logoUrl: "   ",
    });

    assert.equal(normalized.labelTag.length, 60);
    assert.equal(normalized.itemName.length, 200);
    assert.equal(normalized.logoUrl, "");
  });
});

describe("normalizeInventoryTagPresets", () => {
  test("trims, clamps to 60 chars, deduplicates case-insensitively against built-ins and custom tags, and caps at 30", () => {
    const raw = [
      "  Lanyard  ",
      "lanyard",
      "e-money", // collides with built-in
      "Stickers", // collides with built-in
      "",
      "   ",
      123,
      "T".repeat(80),
    ];

    const normalized = normalizeInventoryTagPresets(raw);
    assert.deepEqual(normalized, ["Lanyard", "T".repeat(60)]);

    const overCap = Array.from({ length: MAX_CUSTOM_INVENTORY_TAG_PRESETS + 5 }, (_, i) => `Tag ${i}`);
    assert.equal(normalizeInventoryTagPresets(overCap).length, MAX_CUSTOM_INVENTORY_TAG_PRESETS);
  });
});

describe("normalizeInventoryLogoPresets and resolveInventoryLogoPresets", () => {
  test("sanitizes valid custom presets and built-in overrides, drops duplicates/invalid URLs, and enforces max cap", () => {
    const raw = [
      {
        id: "custom-devfest",
        label: "  DevFest 2026  ",
        url: "HTTPS://assets.gdgjakarta.org/devfest.png",
        layout: "vertical",
        surface: "dark",
      },
      // Duplicate ID
      {
        id: "custom-devfest",
        label: "Duplicate",
        url: "https://assets.gdgjakarta.org/dup.png",
        layout: "horizontal",
        surface: "light",
      },
      // Built-in preset override
      {
        id: "brand-primary-light",
        label: "GDG Jakarta - Primary Light Custom",
        url: "https://assets.gdgjakarta.org/primary-custom.png",
        layout: "horizontal",
        surface: "light",
      },
      // Dangerous URL
      {
        id: "custom-xss",
        label: "XSS",
        url: "javascript:alert(1)",
        layout: "horizontal",
        surface: "light",
      },
      // Empty URL
      {
        id: "custom-empty",
        label: "Empty",
        url: "   ",
        layout: "horizontal",
        surface: "light",
      },
    ];

    const normalized = normalizeInventoryLogoPresets(raw);
    assert.equal(normalized.length, 2);
    assert.deepEqual(normalized[0], {
      id: "custom-devfest",
      label: "DevFest 2026",
      url: "https://assets.gdgjakarta.org/devfest.png",
      layout: "vertical",
      surface: "dark",
    });
    assert.deepEqual(normalized[1], {
      id: "brand-primary-light",
      label: "GDG Jakarta - Primary Light Custom",
      url: "https://assets.gdgjakarta.org/primary-custom.png",
      layout: "horizontal",
      surface: "light",
    });

    const resolved = resolveInventoryLogoPresets(normalized);
    assert.equal(resolved.hasBuiltinOverrides, true);
    assert.equal(resolved.builtinPresets[0].label, "GDG Jakarta - Primary Light Custom");
    assert.equal(resolved.builtinPresets[1].label, "GDG Jakarta - Primary Dark");
    assert.equal(resolved.customPresets.length, 1);
    assert.equal(resolved.customPresets[0].id, "custom-devfest");

    // Resetting built-in overrides keeps custom presets intact
    const afterRestore = resolveInventoryLogoPresets(resolved.customPresets);
    assert.equal(afterRestore.hasBuiltinOverrides, false);
    assert.equal(afterRestore.builtinPresets[0].label, "GDG Jakarta - Primary Light");
    assert.equal(afterRestore.customPresets.length, 1);

    const overCap = Array.from({ length: MAX_CUSTOM_INVENTORY_LOGO_PRESETS + 5 }, (_, i) => ({
      id: `custom-${i}`,
      label: `Logo ${i}`,
      url: `/brand-guidelines/logo-${i}.svg`,
      layout: "horizontal",
      surface: "light",
    }));
    assert.equal(normalizeInventoryLogoPresets(overCap).length, MAX_CUSTOM_INVENTORY_LOGO_PRESETS);
  });
});

describe("Static firestore.rules invariants for inventory labels", () => {
  test("validates inventory logo URL, inventory label config, tightened printer setting bounds, and inventory_label job_type", () => {
    const rules = fs.readFileSync(path.join(REPO_ROOT, "firestore.rules"), "utf8");

    assert.match(rules, /function isValidInventoryLogoUrl\(/);

    const labelConfigBlock = extractRuleBlock(
      rules,
      /function isValidInventoryLabelConfig\(v\)\s*\{[\s\S]*?\n    \}/,
      "isValidInventoryLabelConfig",
    );
    assert.match(labelConfigBlock, /isValidInventoryLogoUrl\(/);

    assert.ok(labelConfigBlock.includes("optBool(v, 'includeLogo')"));
    assert.ok(labelConfigBlock.includes("optStr(v, 'itemDescription', 1000)"));
    assert.ok(labelConfigBlock.includes("optEnum(v, 'itemDescriptionAlign', ['left', 'center', 'right'])"));

    const printerSettingBlock = extractRuleBlock(
      rules,
      /function isValidPrinterSetting\(data\)\s*\{[\s\S]*?\n    \}/,
      "isValidPrinterSetting",
    );
    assert.ok(printerSettingBlock.includes("'inventory_template_html'"));
    assert.ok(printerSettingBlock.includes("'inventory_default_template_html'"));
    assert.ok(printerSettingBlock.includes("'inventory_label_config'"));
    assert.ok(printerSettingBlock.includes("'inventory_logo_presets'"));
    assert.ok(printerSettingBlock.includes("'inventory_tag_presets'"));
    assert.match(printerSettingBlock, /isValidInventoryLabelConfig\(/);
    assert.match(printerSettingBlock, /data\.id\s*==\s*'printer'/);
    assert.ok(printerSettingBlock.includes("optBool(data, 'auto_print_on_checkin')"));
    assert.ok(printerSettingBlock.includes("optStr(data, 'selected_event_id', 128)"));
    assert.ok(printerSettingBlock.includes("optMap(data, 'sample_data', 200)"));
    assert.ok(printerSettingBlock.includes("optStr(data, 'updated_at', 50)"));
    assert.ok(printerSettingBlock.includes("optStr(data, 'updated_by', 150)"));

    const printJobBlock = extractRuleBlock(
      rules,
      /function isValidPrintJob\(data\)\s*\{[\s\S]*?\n    \}/,
      "isValidPrintJob",
    );
    assert.match(printJobBlock, /optEnum\(data,\s*'job_type',\s*\[[^\]]*'inventory_label'[^\]]*\]\)/);
  });
});
