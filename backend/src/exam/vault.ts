import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto';

const CERTIFICATE_PREFIX = 'CLX1';

/**
 * Keeps exam state unreadable and unforgeable while the browser stores it (the server has no database
 * and restarts at any time), and signs results. Both keys derive from one secret.
 */
export class Vault {
  private readonly sealKey: Buffer;
  private readonly signKey: Buffer;

  constructor(secret: string) {
    const derive = (purpose: string) => Buffer.from(hkdfSync('sha256', secret, 'codelens-exam', purpose, 32));
    this.sealKey = derive('session');
    this.signKey = derive('certificate');
  }

  seal(value: unknown): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.sealKey, iv);
    const body = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
  }

  /** null when the token was altered or sealed with another secret. */
  open(token: string): unknown {
    try {
      const raw = Buffer.from(token, 'base64url');
      const decipher = createDecipheriv('aes-256-gcm', this.sealKey, raw.subarray(0, 12), { authTagLength: 16 });
      decipher.setAuthTag(raw.subarray(12, 28));
      return JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8'));
    } catch { return null; }
  }

  private mac(text: string): Buffer { return createHmac('sha256', this.signKey).update(text).digest(); }

  sign(value: unknown): string {
    const body = `${CERTIFICATE_PREFIX}.${Buffer.from(JSON.stringify(value)).toString('base64url')}`;
    return `${body}.${this.mac(body).toString('base64url')}`;
  }

  verify(certificate: string): unknown {
    const cut = certificate.lastIndexOf('.');
    const body = certificate.slice(0, cut), given = Buffer.from(certificate.slice(cut + 1), 'base64url'), want = this.mac(body);
    if (!body.startsWith(`${CERTIFICATE_PREFIX}.`) || given.length !== want.length || !timingSafeEqual(given, want)) return null;
    try { return JSON.parse(Buffer.from(body.slice(CERTIFICATE_PREFIX.length + 1), 'base64url').toString('utf8')); } catch { return null; }
  }
}
