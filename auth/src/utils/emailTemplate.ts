// Colors are the same as on the website (see index.css in the frontend).
const COLORS = {
  page: "#F9F8F4",
  card: "#FFFFFF",
  border: "#DCE7E4",
  mint: "#78EC99",
  text: "#022C22",
  muted: "#4B6660",
  button: "#03594D",
};

const FONT = "-apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

interface EmailContent {
  title: string;
  paragraphs: string[];
  button?: { label: string; url: string };
  footer?: string;
}

// Email clients ignore most CSS, so the layout uses tables and inline styles.
export function renderEmail({ title, paragraphs, button, footer }: EmailContent): string {
  const body = paragraphs
    .map(
      (text) =>
        `<p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:${COLORS.text};">${text}</p>`,
    )
    .join("");

  const buttonHtml = button
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;">
         <tr>
           <td style="border-radius:999px;background:${COLORS.button};">
             <a href="${button.url}" style="display:inline-block;padding:14px 32px;font-size:16px;font-weight:600;color:#FFFFFF;text-decoration:none;border-radius:999px;">${button.label}</a>
           </td>
         </tr>
       </table>`
    : "";

  const footerHtml = footer
    ? `<p style="margin:0;font-size:13px;line-height:1.5;color:${COLORS.muted};">${footer}</p>`
    : "";

  return `<!DOCTYPE html>
<html lang="de">
  <body style="margin:0;padding:0;background:${COLORS.page};font-family:${FONT};">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLORS.page};">
      <tr>
        <td align="center" style="padding:32px 16px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;">
            <tr>
              <td style="padding:0 0 16px;font-size:20px;font-weight:700;letter-spacing:-0.02em;color:${COLORS.text};">
                <span style="display:inline-block;width:12px;height:12px;border-radius:50%;background:${COLORS.mint};margin-right:8px;"></span>dkompass
              </td>
            </tr>
            <tr>
              <td style="background:${COLORS.card};border:1px solid ${COLORS.border};border-radius:24px;padding:32px;">
                <h1 style="margin:0 0 20px;font-size:24px;line-height:1.3;color:${COLORS.text};">${title}</h1>
                ${body}
                ${buttonHtml}
                ${footerHtml}
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}
