export async function sendEmail(
  mailTo: string,
  subject: string,
  html: string,
): Promise<void> {
  const API_KEY = process.env.BREVO_API_KEY;
  const MAIL_FROM = process.env.MAIL_FROM;

  if (!API_KEY) {
     console.log("--- EMAIL (not sent, no BREVO_API_KEY) ---");
    console.log("To:", mailTo);
    console.log("Subject:", subject);
    console.log(html);
    return;
  }
    if (!MAIL_FROM) {
    throw new Error("MAIL_FROM is not set");
  }

  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
        "api-key": API_KEY,
        "Content-Type": "application/json",
        accept: "application/json"
    },
    body: JSON.stringify({sender: {name: "DKompass", email: MAIL_FROM},  to: [{email: mailTo}], subject, htmlContent: html})
  })

  if (!res.ok) {
   const details = await res.text()
    throw new Error(`Brevo error ${res.status}: ${details}`)
  }
}
