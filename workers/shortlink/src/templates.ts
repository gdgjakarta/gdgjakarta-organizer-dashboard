import type { LinkBundleItem, LinkPixelConfig } from "@/lib/shortlinks/types";

const META_PIXEL_REGEX = /^\d{5,20}$/;
const GTM_REGEX = /^GTM-[A-Z0-9]{4,12}$/;
const GA4_REGEX = /^G-[A-Z0-9]{6,16}$/;

const GDG_LOGO_SVG = `<svg width="36" height="20" viewBox="0 0 45 25" fill="none" aria-hidden="true">
  <path d="M19.1089 2.36861C20.6308 4.48836 20.1416 7.47775 18.0219 8.99962L7.91232 16.2829C5.79257 17.8047 2.80319 17.3156 1.28132 15.1958C-0.24055 13.0761 0.248622 10.0867 2.36837 8.5648L12.4779 1.28156C14.652 -0.240306 17.5871 0.248867 19.1089 2.36861Z" fill="#EA4335"/>
  <path d="M12.4736 0.809832C14.7968 -0.651543 17.8313 -0.0887805 19.4303 2.13838C21.0794 4.43534 20.5501 7.67135 18.253 9.32096L8.14383 16.6044L8.14337 16.6048C5.84624 18.254 2.60937 17.7246 0.959867 15.4271C-0.689353 13.1299 -0.159886 9.89306 2.13764 8.24355L12.2463 0.961063L12.2509 0.957855L12.4736 0.809832ZM18.7873 2.59986C17.3942 0.659535 14.7048 0.206562 12.7051 1.60632L12.7046 1.60586L2.59958 8.88651L2.59913 8.88697C0.657262 10.2812 0.208341 13.0232 1.60283 14.9656C2.99707 16.9074 5.73909 17.3563 7.68142 15.9619L17.7906 8.67891L17.791 8.67846C19.733 7.28421 20.1818 4.54221 18.7873 2.59986Z" fill="#1E1E1E"/>
  <path d="M1.28132 9.65231C-0.24055 11.7721 0.248622 14.7614 2.36837 16.2833L12.4779 23.5665C14.5977 25.0884 17.5871 24.5992 19.1089 22.4795C20.6308 20.3597 20.1416 17.3704 18.0219 15.8485L7.91232 8.56526C5.79257 7.04339 2.80319 7.53256 1.28132 9.65231Z" fill="#4285F4"/>
  <path d="M0.959825 9.42151C2.55779 7.19577 5.64534 6.62907 7.92518 8.09525L8.14332 8.24373L8.14378 8.24419L18.2534 15.5271H18.2529C20.5502 17.1767 21.0794 20.4132 19.4302 22.7102C17.7808 25.0076 14.5443 25.5371 12.2472 23.888L12.2463 23.8875L2.13714 16.6045V16.6041C-0.15993 14.9545 -0.689234 11.7185 0.959825 9.42151ZM7.68138 8.8867C5.73903 7.4922 2.99703 7.94107 1.60279 9.88299C0.20829 11.8253 0.657191 14.5673 2.59908 15.9616L2.59954 15.962L12.7087 23.245L12.8929 23.3701C14.8209 24.6099 17.4365 24.1299 18.7873 22.2487C20.1818 20.3064 19.7329 17.5644 17.791 16.1701L17.7905 16.1696L7.68138 8.8867Z" fill="#1E1E1E"/>
  <path d="M43.6221 9.65231C45.144 11.7721 44.6548 14.7614 42.5351 16.2833L32.4255 23.5665C30.3058 25.0884 27.3164 24.5992 25.7945 22.4795C24.2726 20.3597 24.7618 17.3704 26.8816 15.8485L36.9911 8.56526C39.1109 7.04339 42.0459 7.53256 43.6221 9.65231Z" fill="#F9AB00"/>
  <path d="M36.7604 8.24379C38.9891 6.64375 42.041 7.09681 43.7762 9.20663L43.9398 9.41606L43.9439 9.42156H43.9435C45.5926 11.7185 45.0633 14.9545 42.7662 16.6041L32.657 23.8876L32.6566 23.888C30.3594 25.5372 27.1226 25.0078 25.4731 22.7102C23.8238 20.4131 24.3533 17.1762 26.6508 15.5267L36.7595 8.24425L36.7604 8.24379ZM43.3 9.88305C41.8478 7.93608 39.159 7.49604 37.2219 8.88675L27.1128 16.1697L27.1123 16.1702C25.1704 17.5644 24.7215 20.3064 26.116 22.2488C27.5103 24.1906 30.2523 24.6395 32.1946 23.245L42.3038 15.9621L42.3042 15.9616C44.2461 14.5674 44.695 11.8254 43.3005 9.88305H43.3Z" fill="#1E1E1E"/>
  <path d="M25.7399 2.36861C24.2181 4.48836 24.7072 7.47775 26.827 8.99962L36.9365 16.2829C39.0563 17.8047 42.0457 17.3156 43.5676 15.1958C45.0894 13.0761 44.6003 10.0867 42.4805 8.5648L32.3709 1.28156C30.2512 -0.240306 27.3162 0.248867 25.7399 2.36861Z" fill="#34A853"/>
  <path d="M25.5862 1.92288C27.2654 -0.118716 30.1774 -0.608991 32.3833 0.811553L32.6019 0.960035L32.6024 0.960494L42.712 8.24344H42.7115C45.0088 9.89301 45.538 13.1295 43.8889 15.4265C42.2394 17.7239 39.0029 18.2534 36.7058 16.6043L36.7049 16.6038L26.5958 9.32085V9.32039C24.2987 7.67078 23.7694 4.43476 25.4184 2.13781L25.4221 2.13231L25.5862 1.92288ZM32.14 1.603C30.2029 0.212243 27.5136 0.652116 26.0614 2.59929C24.6669 4.54163 25.1158 7.28363 27.0577 8.67789L27.0582 8.67834L37.1673 15.9613L37.3515 16.0864C39.2796 17.3262 41.8952 16.8462 43.2459 14.965C44.6404 13.0227 44.1915 10.2807 42.2496 8.8864L42.2491 8.88594L32.14 1.603Z" fill="#1E1E1E"/>
</svg>`;

const BASE_STYLES = `
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    min-height: 100vh;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
    background: radial-gradient(circle at top right, #e8f0fe 0%, #f8fafc 55%, #ffffff 100%);
    color: #0f172a;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px;
  }
  .card {
    width: 100%;
    max-width: 480px;
    background: #ffffff;
    border: 1px solid #e2e8f0;
    border-radius: 16px;
    padding: 28px;
    box-shadow: 0 10px 30px rgba(15, 23, 42, 0.08);
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-bottom: 18px;
  }
  .brand-name {
    font-weight: 700;
    font-size: 15px;
    letter-spacing: -0.01em;
    color: #0f172a;
  }
  .brand-sub {
    font-size: 12px;
    color: #64748b;
  }
  h1 {
    margin: 0 0 10px;
    font-size: 22px;
    line-height: 1.25;
    color: #0f172a;
  }
  p {
    margin: 0 0 18px;
    font-size: 14px;
    line-height: 1.6;
    color: #475569;
    word-break: break-word;
  }
  .btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    padding: 11px 16px;
    border-radius: 10px;
    border: none;
    background: #1a73e8;
    color: #ffffff;
    font-weight: 600;
    font-size: 14px;
    text-decoration: none;
    cursor: pointer;
  }
  .btn:hover { background: #1557b0; }
  .pill {
    display: inline-block;
    padding: 3px 10px;
    border-radius: 999px;
    background: #f1f5f9;
    color: #334155;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 12px;
    margin-bottom: 12px;
  }
  .error {
    background: #fef2f2;
    border: 1px solid #fecaca;
    color: #b91c1c;
    border-radius: 10px;
    padding: 10px 12px;
    font-size: 13px;
    margin-bottom: 14px;
  }
  input[type="password"] {
    width: 100%;
    padding: 11px 12px;
    border: 1px solid #cbd5e1;
    border-radius: 10px;
    font-size: 14px;
    margin-bottom: 12px;
    outline: none;
  }
  input[type="password"]:focus {
    border-color: #1a73e8;
    box-shadow: 0 0 0 3px rgba(26, 115, 232, 0.16);
  }
  .bundle-list {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin-top: 16px;
  }
  .bundle-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 14px 16px;
    border-radius: 12px;
    border: 1px solid #e2e8f0;
    background: #f8fafc;
    color: #0f172a;
    text-decoration: none;
    transition: border-color 0.15s ease, background 0.15s ease;
  }
  .bundle-item:hover {
    border-color: #1a73e8;
    background: #eff6ff;
  }
  .bundle-title { font-weight: 600; font-size: 14px; }
  .bundle-desc { font-size: 12px; color: #64748b; margin-top: 3px; }
  .bundle-arrow { color: #1a73e8; font-weight: 700; font-size: 16px; }
  .footer {
    margin-top: 20px;
    padding-top: 14px;
    border-top: 1px solid #f1f5f9;
    font-size: 12px;
    color: #94a3b8;
    text-align: center;
  }
  .footer a { color: #475569; text-decoration: none; }
`;

export function escapeHtml(value: unknown): string {
  const str = value === null || value === undefined ? "" : String(value);
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/`/g, "&#96;");
}

export function serializeJsString(value: string): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

export function sanitizePixels(pixels: LinkPixelConfig | null | undefined): LinkPixelConfig | null {
  if (!pixels || typeof pixels !== "object") {
    return null;
  }

  const sanitized: LinkPixelConfig = {};
  if (typeof pixels.metaPixelId === "string") {
    const candidate = pixels.metaPixelId.trim();
    if (META_PIXEL_REGEX.test(candidate)) {
      sanitized.metaPixelId = candidate;
    }
  }
  if (typeof pixels.gtmId === "string") {
    const candidate = pixels.gtmId.trim().toUpperCase();
    if (GTM_REGEX.test(candidate)) {
      sanitized.gtmId = candidate;
    }
  }
  if (typeof pixels.ga4Id === "string") {
    const candidate = pixels.ga4Id.trim().toUpperCase();
    if (GA4_REGEX.test(candidate)) {
      sanitized.ga4Id = candidate;
    }
  }

  if (!sanitized.metaPixelId && !sanitized.gtmId && !sanitized.ga4Id) {
    return null;
  }
  return sanitized;
}

export function buildPixelHeadSnippets(pixels: LinkPixelConfig | null): string {
  if (!pixels) {
    return "";
  }

  const snippets: string[] = [];

  if (pixels.metaPixelId) {
    const safeId = serializeJsString(pixels.metaPixelId);
    snippets.push(`<script>
!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?
n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;
n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;
t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,
document,'script','https://connect.facebook.net/en_US/fbevents.js');
fbq('init', ${safeId});
fbq('track', 'PageView');
</script>`);
  }

  if (pixels.gtmId) {
    const safeId = serializeJsString(pixels.gtmId);
    snippets.push(`<script>
(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});
var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;
j.src='https://www.googletagmanager.com/gtm.js?id='+encodeURIComponent(i)+dl;f.parentNode.insertBefore(j,f);
})(window,document,'script','dataLayer',${safeId});
</script>`);
  }

  if (pixels.ga4Id) {
    const escapedId = escapeHtml(pixels.ga4Id);
    const safeId = serializeJsString(pixels.ga4Id);
    snippets.push(`<script async src="https://www.googletagmanager.com/gtag/js?id=${escapedId}"></script>
<script>
window.dataLayer=window.dataLayer||[];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());
gtag('config', ${safeId});
</script>`);
  }

  return snippets.join("\n");
}

function buildPageShell(params: { title: string; body: string; headExtra?: string }): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(params.title)}</title>
  <style>${BASE_STYLES}</style>
  ${params.headExtra ?? ""}
</head>
<body>
  <main class="card">
    <div class="brand">
      ${GDG_LOGO_SVG}
      <div>
        <div class="brand-name">GDG Jakarta</div>
        <div class="brand-sub">gdgjakarta.org</div>
      </div>
    </div>
    ${params.body}
    <div class="footer">
      <a href="https://gdgjakarta.com">gdgjakarta.com</a>
    </div>
  </main>
</body>
</html>`;
}

const NOT_FOUND_STYLES = `
  :root {
    color-scheme: light dark;
    --bg: #ffffff;
    --bg-subtle: #f8fafc;
    --surface: #ffffff;
    --surface-hover: #f8fafc;
    --border: #e2e8f0;
    --border-strong: #cbd5e1;
    --text: #0f172a;
    --text-muted: #475569;
    --text-subtle: #64748b;
    --ghost-404: rgba(15, 23, 42, 0.07);
    --badge-bg: rgba(248, 250, 252, 0.9);
    --dot-grid: rgba(15, 23, 42, 0.06);
    --glow-opacity: 0.16;
    --btn-primary-bg: #0f172a;
    --btn-primary-hover: #1e293b;
    --btn-primary-text: #ffffff;
    --btn-secondary-bg: #ffffff;
    --btn-secondary-hover: #f8fafc;
    --shadow-sm: 0 1px 2px rgba(15, 23, 42, 0.05);
    --shadow-md: 0 8px 24px rgba(15, 23, 42, 0.07);
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #09090b;
      --bg-subtle: #111114;
      --surface: #141418;
      --surface-hover: #1c1c22;
      --border: #27272a;
      --border-strong: #3f3f46;
      --text: #fafafa;
      --text-muted: #a1a1aa;
      --text-subtle: #71717a;
      --ghost-404: rgba(250, 250, 250, 0.06);
      --badge-bg: rgba(20, 20, 24, 0.9);
      --dot-grid: rgba(255, 255, 255, 0.06);
      --glow-opacity: 0.22;
      --btn-primary-bg: #fafafa;
      --btn-primary-hover: #e4e4e7;
      --btn-primary-text: #09090b;
      --btn-secondary-bg: #141418;
      --btn-secondary-hover: #1c1c22;
      --shadow-sm: 0 1px 2px rgba(0, 0, 0, 0.35);
      --shadow-md: 0 10px 28px rgba(0, 0, 0, 0.45);
    }
  }
  * { box-sizing: border-box; }
  html, body { height: 100%; }
  body {
    margin: 0;
    min-height: 100vh;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, system-ui, sans-serif;
    background-color: var(--bg);
    background-image: radial-gradient(var(--dot-grid) 1px, transparent 1px);
    background-size: 24px 24px;
    color: var(--text);
    display: flex;
    flex-direction: column;
    overflow-x: hidden;
    -webkit-font-smoothing: antialiased;
  }
  .topbar {
    width: 100%;
    max-width: 960px;
    margin: 0 auto;
    padding: 20px 24px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }
  .brand-link {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    text-decoration: none;
    color: var(--text);
  }
  .brand-text {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .brand-name {
    font-weight: 700;
    font-size: 15px;
    letter-spacing: -0.02em;
  }
  .domain-chip {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 11px;
    color: var(--text-subtle);
    background: var(--surface);
    border: 1px solid var(--border);
    padding: 2px 8px;
    border-radius: 999px;
  }
  .top-action {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 13px;
    font-weight: 500;
    color: var(--text-muted);
    text-decoration: none;
    padding: 6px 12px;
    border-radius: 8px;
    border: 1px solid transparent;
    transition: color 0.15s ease, border-color 0.15s ease, background 0.15s ease;
  }
  .top-action:hover {
    color: var(--text);
    border-color: var(--border);
    background: var(--surface);
  }
  .main {
    position: relative;
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    width: 100%;
    max-width: 960px;
    margin: 0 auto;
    padding: 28px 24px 48px;
    text-align: center;
  }
  .ambient-glow {
    pointer-events: none;
    position: absolute;
    top: 40px;
    left: 50%;
    transform: translateX(-50%);
    width: min(640px, 92vw);
    height: 220px;
    border-radius: 999px;
    background: linear-gradient(90deg, #4285f4 0%, #ea4335 33%, #f9ab00 66%, #34a853 100%);
    filter: blur(72px);
    opacity: var(--glow-opacity);
    z-index: 0;
  }
  .hero {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    width: 100%;
    max-width: 600px;
  }
  .status-pill {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 5px 14px;
    border-radius: 999px;
    border: 1px solid var(--border);
    background: var(--badge-bg);
    box-shadow: var(--shadow-sm);
    font-size: 12px;
    font-weight: 500;
    color: var(--text-muted);
    backdrop-filter: blur(8px);
  }
  .dots {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .dot {
    width: 7px;
    height: 7px;
    border-radius: 999px;
  }
  .dot-b { background: #4285f4; }
  .dot-r { background: #ea4335; }
  .dot-y { background: #f9ab00; }
  .dot-g { background: #34a853; }
  .code-stage {
    position: relative;
    margin-top: 18px;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    user-select: none;
  }
  .ghost-num {
    font-size: clamp(96px, 18vw, 152px);
    font-weight: 900;
    line-height: 0.92;
    letter-spacing: -0.06em;
    color: var(--ghost-404);
  }
  .slug-badge {
    position: absolute;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    max-width: min(100%, 460px);
    padding: 9px 16px;
    border-radius: 14px;
    border: 1px solid var(--border);
    background: var(--badge-bg);
    box-shadow: var(--shadow-md);
    backdrop-filter: blur(12px);
    user-select: text;
  }
  .slug-icon {
    flex-shrink: 0;
    color: #ea4335;
  }
  .slug-text {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 13px;
    font-weight: 600;
    color: var(--text);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  h1 {
    margin: 20px 0 10px;
    font-size: clamp(26px, 4.5vw, 38px);
    font-weight: 800;
    line-height: 1.15;
    letter-spacing: -0.03em;
    color: var(--text);
  }
  .lead {
    margin: 0;
    max-width: 500px;
    font-size: 15px;
    line-height: 1.6;
    color: var(--text-muted);
    overflow-wrap: anywhere;
  }
  .lead code {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 0.9em;
    font-weight: 600;
    color: var(--text);
    background: var(--bg-subtle);
    border: 1px solid var(--border);
    padding: 1px 6px;
    border-radius: 6px;
  }
  .actions {
    margin-top: 26px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 10px;
  }
  .btn-primary, .btn-secondary {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    padding: 11px 18px;
    border-radius: 10px;
    font-size: 14px;
    font-weight: 600;
    text-decoration: none;
    transition: transform 0.15s ease, background 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease;
  }
  .btn-primary {
    background: var(--btn-primary-bg);
    color: var(--btn-primary-text);
    border: 1px solid transparent;
    box-shadow: var(--shadow-sm);
  }
  .btn-primary:hover {
    background: var(--btn-primary-hover);
    transform: translateY(-1px);
  }
  .btn-secondary {
    background: var(--btn-secondary-bg);
    color: var(--text);
    border: 1px solid var(--border);
    box-shadow: var(--shadow-sm);
  }
  .btn-secondary:hover {
    background: var(--btn-secondary-hover);
    border-color: var(--border-strong);
    transform: translateY(-1px);
  }
  .btn-primary:focus-visible,
  .btn-secondary:focus-visible,
  .dest-card:focus-visible,
  .top-action:focus-visible,
  .brand-link:focus-visible {
    outline: 2px solid #4285f4;
    outline-offset: 2px;
  }
  .destinations {
    position: relative;
    z-index: 1;
    width: 100%;
    margin-top: 44px;
    padding-top: 28px;
    border-top: 1px solid var(--border);
    text-align: left;
  }
  .section-label {
    margin: 0 0 14px;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--text-subtle);
  }
  .dest-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 12px;
  }
  @media (max-width: 820px) {
    .dest-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  @media (max-width: 500px) {
    .dest-grid { grid-template-columns: 1fr; }
    .topbar { padding: 16px; }
    .main { padding: 20px 16px 36px; }
  }
  .dest-card {
    display: flex;
    flex-direction: column;
    padding: 16px;
    border-radius: 14px;
    border: 1px solid var(--border);
    background: var(--surface);
    text-decoration: none;
    color: inherit;
    box-shadow: var(--shadow-sm);
    transition: transform 0.16s ease, border-color 0.16s ease, background 0.16s ease, box-shadow 0.16s ease;
  }
  .dest-card:hover {
    transform: translateY(-2px);
    border-color: var(--border-strong);
    background: var(--surface-hover);
    box-shadow: var(--shadow-md);
  }
  .dest-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 12px;
  }
  .dest-icon {
    width: 32px;
    height: 32px;
    border-radius: 9px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: 1px solid transparent;
  }
  .ic-blue { color: #2563eb; background: rgba(66, 133, 244, 0.12); border-color: rgba(66, 133, 244, 0.24); }
  .ic-red { color: #dc2626; background: rgba(234, 67, 53, 0.12); border-color: rgba(234, 67, 53, 0.24); }
  .ic-amber { color: #d97706; background: rgba(249, 171, 0, 0.14); border-color: rgba(249, 171, 0, 0.28); }
  .ic-green { color: #16a34a; background: rgba(52, 168, 83, 0.12); border-color: rgba(52, 168, 83, 0.24); }
  @media (prefers-color-scheme: dark) {
    .ic-blue { color: #60a5fa; }
    .ic-red { color: #f87171; }
    .ic-amber { color: #fbbf24; }
    .ic-green { color: #4ade80; }
  }
  .dest-arrow {
    color: var(--text-subtle);
    transition: transform 0.16s ease, color 0.16s ease;
  }
  .dest-card:hover .dest-arrow {
    color: var(--text);
    transform: translate(2px, -2px);
  }
  .dest-title {
    font-size: 14px;
    font-weight: 600;
    color: var(--text);
    margin: 0 0 4px;
  }
  .dest-desc {
    font-size: 12px;
    line-height: 1.5;
    color: var(--text-muted);
    margin: 0;
  }
  .page-footer {
    width: 100%;
    max-width: 960px;
    margin: 0 auto;
    padding: 16px 24px 24px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
    font-size: 12px;
    color: var(--text-subtle);
  }
  .page-footer a {
    color: var(--text-muted);
    text-decoration: none;
  }
  .page-footer a:hover { color: var(--text); }
`;

export function renderNotFoundPage(pathname: string): Response {
  const safePath = escapeHtml(pathname || "/");
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>404 — Short Link Not Found | GDG Jakarta</title>
  <style>${NOT_FOUND_STYLES}</style>
</head>
<body>
  <header class="topbar">
    <a class="brand-link" href="https://gdgjakarta.com">
      ${GDG_LOGO_SVG}
      <span class="brand-text">
        <span class="brand-name">GDG Jakarta</span>
        <span class="domain-chip">gdgjakarta.org</span>
      </span>
    </a>
    <a class="top-action" href="https://gdgjakarta.com">
      <span>gdgjakarta.com</span>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7"/><path d="M7 7h10v10"/></svg>
    </a>
  </header>

  <main class="main">
    <div class="ambient-glow" aria-hidden="true"></div>

    <div class="hero">
      <div class="status-pill">
        <span class="dots" aria-hidden="true">
          <span class="dot dot-b"></span>
          <span class="dot dot-r"></span>
          <span class="dot dot-y"></span>
          <span class="dot dot-g"></span>
        </span>
        <span>Error 404 &middot; Short Link Not Found</span>
      </div>

      <div class="code-stage">
        <span class="ghost-num" aria-hidden="true">404</span>
        <div class="slug-badge" title="${safePath}">
          <svg class="slug-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18.84 12.25 1.72-1.71h-.02a5.004 5.004 0 0 0-.12-7.07 5.006 5.006 0 0 0-6.95 0l-1.72 1.71"/><path d="m5.17 11.75-1.71 1.71a5.004 5.004 0 0 0 .12 7.07 5.006 5.006 0 0 0 6.95 0l1.71-1.71"/><line x1="8" x2="8" y1="2" y2="5"/><line x1="2" x2="5" y1="8" y2="8"/><line x1="16" x2="16" y1="19" y2="22"/><line x1="19" x2="22" y1="16" y2="16"/></svg>
          <span class="slug-text">${safePath}</span>
        </div>
      </div>

      <h1>Short link not found</h1>
      <p class="lead">
        The link <code>${safePath}</code> doesn&rsquo;t exist, may have a typo, or has been archived by GDG Jakarta organizers.
      </p>

      <div class="actions">
        <a class="btn-primary" href="https://gdgjakarta.com">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
          <span>Visit GDG Jakarta</span>
        </a>
        <a class="btn-secondary" href="https://gdgjakarta.com/events">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/></svg>
          <span>Explore Events</span>
        </a>
      </div>
    </div>

    <section class="destinations" aria-label="Popular destinations">
      <p class="section-label">Popular destinations you might be looking for</p>
      <div class="dest-grid">
        <a class="dest-card" href="https://gdgjakarta.com/events">
          <div class="dest-top">
            <span class="dest-icon ic-blue" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/></svg>
            </span>
            <svg class="dest-arrow" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7"/><path d="M7 7h10v10"/></svg>
          </div>
          <div class="dest-title">Upcoming Events</div>
          <p class="dest-desc">Browse meetups, workshops, and DevFest conferences.</p>
        </a>

        <a class="dest-card" href="https://gdgjakarta.com">
          <div class="dest-top">
            <span class="dest-icon ic-red" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
            </span>
            <svg class="dest-arrow" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7"/><path d="M7 7h10v10"/></svg>
          </div>
          <div class="dest-title">Community &amp; Pillars</div>
          <p class="dest-desc">Discover tracks across Android, Web, Cloud, and AI.</p>
        </a>

        <a class="dest-card" href="https://gdgjakarta.com/partnership">
          <div class="dest-top">
            <span class="dest-icon ic-amber" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m11 17 2 2a1 1 0 1 0 3-3"/><path d="m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4"/><path d="m21 3 1 11h-2"/><path d="M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3"/><path d="M3 4h8"/></svg>
            </span>
            <svg class="dest-arrow" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7"/><path d="M7 7h10v10"/></svg>
          </div>
          <div class="dest-title">Partnership &amp; Sponsors</div>
          <p class="dest-desc">Explore sponsorship packages and collaboration options.</p>
        </a>

        <a class="dest-card" href="https://gdgjakarta.com/faq">
          <div class="dest-top">
            <span class="dest-icon ic-green" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/></svg>
            </span>
            <svg class="dest-arrow" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7"/><path d="M7 7h10v10"/></svg>
          </div>
          <div class="dest-title">FAQ &amp; Support</div>
          <p class="dest-desc">Find answers about ticketing, registration, and events.</p>
        </a>
      </div>
    </section>
  </main>

  <footer class="page-footer">
    <span>Google Developer Group Jakarta</span>
    <a href="https://gdgjakarta.com">gdgjakarta.com</a>
  </footer>
</body>
</html>`;

  return new Response(html, {
    status: 404,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
    },
  });
}

export function renderExpiredPage(title?: string | null): Response {
  const heading = title ? `${escapeHtml(title)} has expired` : "This link has expired";
  const html = buildPageShell({
    title: "Link Expired — GDG Jakarta",
    body: `
      <span class="pill">410 &middot; Link Expired</span>
      <h1>${heading}</h1>
      <p>This GDG Jakarta short link is no longer active because its expiration window or click limit has been reached.</p>
      <a class="btn" href="https://gdgjakarta.com">Go to GDG Jakarta</a>
    `,
  });

  return new Response(html, {
    status: 410,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
    },
  });
}

export function renderPasswordPromptPage(params: {
  title?: string | null;
  slug: string;
  errorMessage?: string | null;
  status?: number;
}): Response {
  const safeTitle = escapeHtml(params.title || "Protected Link");
  const safeSlug = escapeHtml(params.slug);
  const errorBanner = params.errorMessage
    ? `<div class="error" role="alert">${escapeHtml(params.errorMessage)}</div>`
    : "";
  const html = buildPageShell({
    title: `${safeTitle} — Password Required`,
    body: `
      <span class="pill">/${safeSlug}</span>
      <h1>Password Required</h1>
      <p>Enter the access password to continue to <strong>${safeTitle}</strong>.</p>
      ${errorBanner}
      <form method="POST">
        <input type="password" name="password" placeholder="Enter password" required autocomplete="current-password" aria-label="Link password" />
        <button class="btn" type="submit">Unlock Link</button>
      </form>
    `,
  });

  return new Response(html, {
    status: params.status ?? 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'",
    },
  });
}

export function renderCloakPage(params: {
  targetUrl: string;
  title?: string | null;
  pixels?: LinkPixelConfig | null;
}): Response {
  const safeUrl = escapeHtml(params.targetUrl);
  const safeTitle = escapeHtml(params.title || "GDG Jakarta");
  const pixelHead = buildPixelHeadSnippets(params.pixels ?? null);
  const csp = params.pixels
    ? "default-src 'none'; script-src 'unsafe-inline' https://connect.facebook.net https://www.googletagmanager.com; img-src https: data:; connect-src https:; style-src 'unsafe-inline'; frame-src https: http:"
    : "default-src 'none'; style-src 'unsafe-inline'; frame-src https: http:";

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${safeTitle}</title>
  <style>
    html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: #ffffff; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    iframe { border: 0; width: 100%; height: 100%; display: block; }
    .fallback { padding: 16px; text-align: center; font-size: 14px; }
  </style>
  ${pixelHead}
</head>
<body>
  <iframe src="${safeUrl}" title="${safeTitle}" referrerpolicy="no-referrer-when-downgrade" allowfullscreen>
    <p class="fallback">Unable to embed destination. <a href="${safeUrl}" rel="noopener noreferrer">Continue to ${safeTitle}</a>.</p>
  </iframe>
  <noscript><p class="fallback"><a href="${safeUrl}" rel="noopener noreferrer">Open ${safeTitle}</a></p></noscript>
</body>
</html>`;

  return new Response(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": csp,
    },
  });
}

export function renderPixelInterstitialPage(params: {
  targetUrl: string;
  title?: string | null;
  pixels: LinkPixelConfig;
}): Response {
  const safeUrl = escapeHtml(params.targetUrl);
  const safeTitle = escapeHtml(params.title || "Redirecting — GDG Jakarta");
  const jsTarget = serializeJsString(params.targetUrl);
  const pixelHead = buildPixelHeadSnippets(params.pixels);

  const html = buildPageShell({
    title: safeTitle,
    headExtra: `${pixelHead}\n<meta http-equiv="refresh" content="1;url=${safeUrl}" />`,
    body: `
      <span class="pill">Redirecting&hellip;</span>
      <h1>Taking you to your destination</h1>
      <p>If your browser does not redirect automatically in a moment, use the button below.</p>
      <a class="btn" href="${safeUrl}" rel="noopener noreferrer">Continue</a>
      <script>setTimeout(function(){window.location.replace(${jsTarget});}, 180);</script>
    `,
  });

  return new Response(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex",
      "Content-Security-Policy":
        "default-src 'none'; script-src 'unsafe-inline' https://connect.facebook.net https://www.googletagmanager.com; img-src https: data:; connect-src https:; style-src 'unsafe-inline'",
    },
  });
}

export function renderBundlePage(params: {
  title?: string | null;
  items: LinkBundleItem[];
  pixels?: LinkPixelConfig | null;
}): Response {
  const safeTitle = escapeHtml(params.title || "GDG Jakarta Links");
  const pixelHead = buildPixelHeadSnippets(params.pixels ?? null);
  const csp = params.pixels
    ? "default-src 'none'; script-src 'unsafe-inline' https://connect.facebook.net https://www.googletagmanager.com; img-src https: data:; connect-src https:; style-src 'unsafe-inline'"
    : "default-src 'none'; style-src 'unsafe-inline'";

  const itemsHtml =
    params.items.length > 0
      ? params.items
          .map((item) => {
            const safeItemUrl = escapeHtml(item.url);
            const safeItemTitle = escapeHtml(item.title || item.url);
            const iconPrefix = item.icon ? `${escapeHtml(item.icon)} ` : "";
            const descHtml = item.description ? `<div class="bundle-desc">${escapeHtml(item.description)}</div>` : "";
            return `<a class="bundle-item" href="${safeItemUrl}" rel="noopener noreferrer">
              <div>
                <div class="bundle-title">${iconPrefix}${safeItemTitle}</div>
                ${descHtml}
              </div>
              <span class="bundle-arrow" aria-hidden="true">&rarr;</span>
            </a>`;
          })
          .join("\n")
      : `<p>No active links are currently listed in this bundle.</p>`;

  const html = buildPageShell({
    title: safeTitle,
    headExtra: pixelHead,
    body: `
      <span class="pill">Link Bundle</span>
      <h1>${safeTitle}</h1>
      <div class="bundle-list">
        ${itemsHtml}
      </div>
    `,
  });

  return new Response(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": csp,
    },
  });
}
