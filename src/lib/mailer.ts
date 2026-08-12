/**
 * Outbound email.
 *
 * There is no SMTP provider wired up yet, so the default transport writes the
 * message to the server log. That keeps the password-reset flow genuinely
 * testable in development without pretending an email was delivered — the
 * console transport says plainly that nothing left the machine.
 */
export interface Mail {
  to: string;
  subject: string;
  text: string;
}

export interface MailTransport {
  send(mail: Mail): Promise<void>;
}

class ConsoleTransport implements MailTransport {
  async send(mail: Mail): Promise<void> {
    console.info(
      [
        "",
        "──────── EMAIL (not sent — console transport) ────────",
        `To:      ${mail.to}`,
        `Subject: ${mail.subject}`,
        "",
        mail.text,
        "──────────────────────────────────────────────────────",
        "",
      ].join("\n"),
    );
  }
}

let transport: MailTransport = new ConsoleTransport();

/** Swap in a real transport (Resend, SES, Postmark) during app bootstrap. */
export function setMailTransport(next: MailTransport): void {
  transport = next;
}

export const sendMail = (mail: Mail) => transport.send(mail);
