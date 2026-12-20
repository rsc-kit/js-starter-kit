// An SMTP server that keeps what it is sent, and an HTTP endpoint to read it.
//
// The kit sends its mail to MAIL_HOST:MAIL_PORT, so pointing it here is how
// the suite reads the verification and reset links - without Mailpit
// installed, and without parsing the server's output.
//
//   node support/mail-sink.mjs         SMTP on E2E_SMTP_PORT (2525), HTTP on E2E_MAIL_PORT (2526)
//   GET /messages                      every message, oldest first: { to, subject, text }
//
// It speaks the least SMTP a client needs: no TLS and no AUTH are offered, so a
// kit sends in the clear and without credentials, which is what a kit with
// MAIL_USERNAME unset does.
import { createServer as createSmtp } from 'node:net';
import { createServer as createHttp } from 'node:http';

const smtpPort = Number(process.env.E2E_SMTP_PORT || 2525);
const httpPort = Number(process.env.E2E_MAIL_PORT || 2526);
const messages = [];

createSmtp((socket) => {
    let buffer = '';
    let data = null;
    let to = [];

    const reply = (line) => socket.write(line + '\r\n');

    reply('220 e2e mail sink');

    socket.on('data', (chunk) => {
        buffer += chunk.toString('latin1');

        while (true) {
            if (data !== null) {
                const end = buffer.indexOf('\r\n.\r\n');

                if (end === -1) return;

                data += buffer.slice(0, end);
                buffer = buffer.slice(end + 5);
                messages.push({ to, ...parse(data.replace(/^\.\./gm, '.')) });
                data = null;
                to = [];
                reply('250 Kept');
                continue;
            }

            const end = buffer.indexOf('\r\n');

            if (end === -1) return;

            const line = buffer.slice(0, end);
            buffer = buffer.slice(end + 2);
            const verb = line.slice(0, 4).toUpperCase();

            if (verb === 'EHLO') reply('250 e2e');
            else if (verb === 'HELO') reply('250 e2e');
            else if (verb === 'RCPT') {
                to.push(/<([^>]*)>/.exec(line)?.[1]?.toLowerCase() ?? '');
                reply('250 OK');
            } else if (verb === 'DATA') {
                data = '';
                // The terminator search starts at a line break, and the body may
                // be nothing but the terminator.
                buffer = '\r\n' + buffer;
                reply('354 Go ahead');
            } else if (verb === 'QUIT') {
                reply('221 Bye');
                socket.end();
                return;
            } else reply('250 OK');
        }
    });

    socket.on('error', () => {});
}).listen(smtpPort, '127.0.0.1');

createHttp((request, response) => {
    if (request.method === 'DELETE') messages.length = 0;

    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify(messages));
}).listen(httpPort, '127.0.0.1', () => {
    console.log(`mail sink: smtp 127.0.0.1:${smtpPort}, messages at http://127.0.0.1:${httpPort}/messages`);
});

/** The subject, and every text part decoded and joined - enough to find a link. */
function parse(raw) {
    const [head, ...rest] = raw.replace(/^\r\n/, '').split('\r\n\r\n');
    const headers = unfold(head);
    const subject = decodeWords(headers.subject ?? '');

    return { subject, text: body(headers, rest.join('\r\n\r\n')) };
}

function body(headers, content) {
    const type = headers['content-type'] ?? 'text/plain';
    const boundary = /boundary="?([^";]+)"?/i.exec(type)?.[1];

    if (/^multipart\//i.test(type) && boundary) {
        return content
            .split('--' + boundary)
            .slice(1, -1)
            .map((part) => {
                const [partHead, ...partBody] = part.replace(/^\r\n/, '').split('\r\n\r\n');

                return body(unfold(partHead), partBody.join('\r\n\r\n'));
            })
            .join('\n');
    }

    const encoding = (headers['content-transfer-encoding'] ?? '').toLowerCase();

    if (encoding === 'base64') return Buffer.from(content.replace(/\s+/g, ''), 'base64').toString('utf8');

    if (encoding === 'quoted-printable') {
        const bytes = content
            .replace(/=\r?\n/g, '')
            .replace(/=([0-9A-F]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));

        return Buffer.from(bytes, 'latin1').toString('utf8');
    }

    return Buffer.from(content, 'latin1').toString('utf8');
}

function unfold(head) {
    const headers = {};

    for (const line of head.replace(/\r\n[ \t]+/g, ' ').split('\r\n')) {
        const colon = line.indexOf(':');

        if (colon > 0) headers[line.slice(0, colon).trim().toLowerCase()] = line.slice(colon + 1).trim();
    }

    return headers;
}

/** An =?utf-8?Q?...?= or =?utf-8?B?...?= subject, as the text it says. */
function decodeWords(value) {
    return value.replace(/=\?[^?]+\?([QB])\?([^?]*)\?=/gi, (_, kind, text) =>
        kind.toUpperCase() === 'B'
            ? Buffer.from(text, 'base64').toString('utf8')
            : Buffer.from(
                  text.replace(/_/g, ' ').replace(/=([0-9A-F]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16))),
                  'latin1',
              ).toString('utf8'),
    );
}
