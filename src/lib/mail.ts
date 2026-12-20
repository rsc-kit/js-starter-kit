import { after } from '@rsc-kit/core/request';
import { createTransport, type Transporter } from 'nodemailer';
import { config } from './config';

/**
 * Email over SMTP when MAIL_HOST is set. Without it - in development - each
 * message is written to the server's output instead, link and all, so a
 * reset or a verification can be followed from the terminal.
 */
interface Message {
    to: string;
    subject: string;
    text: string;
}

let transport: Transporter | null = null;

function smtp(): Transporter {
    transport ??= createTransport({
        host: process.env.MAIL_HOST,
        port: Number(process.env.MAIL_PORT || 587),
        secure: Number(process.env.MAIL_PORT) === 465,
        auth: process.env.MAIL_USERNAME
            ? { user: process.env.MAIL_USERNAME, pass: process.env.MAIL_PASSWORD ?? '' }
            : undefined,
    });

    return transport;
}

async function deliver(message: Message): Promise<void> {
    if (!process.env.MAIL_HOST) {
        console.log(
            [`\n--- mail to ${message.to}: ${message.subject} ---`, message.text, '--- end of mail ---\n'].join('\n'),
        );

        return;
    }

    await smtp().sendMail({
        from: { name: config.name, address: process.env.MAIL_FROM_ADDRESS || 'hello@example.com' },
        ...message,
    });
}

/** Sent once the answer is on its way: the visitor does not wait for SMTP. */
function send(message: Message): void {
    after(() => deliver(message));
}

/** The reset link for a token Better Auth made: it calls this from sendResetPassword. */
export function sendPasswordResetLink(user: { email: string }, token: string): void {
    const link = `${config.url}/reset-password/${encodeURIComponent(token)}?email=${encodeURIComponent(user.email)}`;

    send({
        to: user.email,
        subject: 'Reset Password Notification',
        text: [
            'You are receiving this email because we received a password reset request for your account.',
            `Reset Password: ${link}`,
            'This password reset link will expire in 60 minutes.',
            'If you did not request a password reset, no further action is required.',
        ].join('\n\n'),
    });
}

/** The verification link for a token Better Auth made: it calls this from sendVerificationEmail. */
export function sendEmailVerification(user: { email: string }, token: string): void {
    const link = `${config.url}/auth/verify-email/${encodeURIComponent(token)}`;

    send({
        to: user.email,
        subject: 'Verify Email Address',
        text: [
            'Please click the link below to verify your email address.',
            `Verify Email Address: ${link}`,
            'If you did not create an account, no further action is required.',
        ].join('\n\n'),
    });
}
