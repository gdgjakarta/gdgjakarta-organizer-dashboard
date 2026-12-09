/**
 * Idempotent HTML footer builder for GDG Jakarta chapter member bulk emails.
 * Inserts the unsubscribe terms block inside `.footer` directly below the bubble signature.
 */

export const UNSUBSCRIBE_URL_TOKEN = "[[UnsubscribeUrl]]";

export const CHAPTER_UNSUBSCRIBE_FOOTER_SNIPPET = `<p style="border-top: 1px solid #e0e0e0; margin: 14px auto 0; padding-top: 12px; max-width: 440px; font-size: 11.5px; line-height: 1.5; color: #5f6368; font-family: 'Google Sans', 'Google Sans Text', Roboto, Arial, sans-serif;">
            You received this email because you are a member of Google Developer Group Jakarta (GDG Jakarta). You can unsubscribe by leaving the chapter by <a href="${UNSUBSCRIBE_URL_TOKEN}" target="_blank" rel="noopener noreferrer" style="color: #1a73e8; text-decoration: underline;">clicking this link</a>.
          </p>`;

const UNSUBSCRIBE_TOKEN_PATTERN = /\[\[\s*UnsubscribeUrl\s*\]\]/i;

/**
 * Appends the chapter-member unsubscribe terms block into an HTML email body.
 * - Idempotent: if `[[UnsubscribeUrl]]` already exists, normalizes its casing/spacing and returns unchanged structure.
 * - Places the terms inside `<div class="footer">...</div>` directly below the bubble signature when present,
 *   or before `</body>` / at the end of the markup for custom templates without `.footer`.
 */
export function injectChapterUnsubscribeFooter(html: string): string {
  if (!html) return html;

  if (UNSUBSCRIBE_TOKEN_PATTERN.test(html)) {
    return html.replace(/\[\[\s*UnsubscribeUrl\s*\]\]/gi, UNSUBSCRIBE_URL_TOKEN);
  }

  // Primary: inject directly before the closing </div> of `<div class="footer">...</div>`
  const footerDivRegex = /(<div\b[^>]*class=["'][^"']*\bfooter\b[^"']*["'][^>]*>[\s\S]*?)(<\/div>)/i;
  if (footerDivRegex.test(html)) {
    return html.replace(footerDivRegex, `$1\n          ${CHAPTER_UNSUBSCRIBE_FOOTER_SNIPPET}\n        $2`);
  }

  // Fallback for custom HTML without a `.footer` container: insert a standalone footer before </body>
  const standaloneBlock = `<div style="margin-top: 24px; padding: 16px; background-color: #f8f9fa; text-align: center;">${CHAPTER_UNSUBSCRIBE_FOOTER_SNIPPET}</div>`;
  if (/<\/body>/i.test(html)) {
    return html.replace(/<\/body>/i, `${standaloneBlock}\n  </body>`);
  }

  return `${html}\n${standaloneBlock}`;
}
