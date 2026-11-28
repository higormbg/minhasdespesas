// Bloqueio do app com Face ID / Touch ID / senha do aparelho (WebAuthn, autenticador do próprio aparelho).
//
// O que protege: quem pega o celular já desbloqueado não abre o app sem o rosto/digital do dono.
// O que não substitui: o login Google e a API continuam sendo a proteção dos dados. Este bloqueio é
// local, como o de app de banco. Nenhum dado biométrico sai do aparelho nem chega ao app: o sistema
// só responde "a verificação passou".

const CRED_KEY = 'md_lock_cred';
const RELOCK_AFTER_MS = 5 * 60 * 1000; // voltou ao app depois de 5 min: pede de novo

const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* sem storage */ } };

const rnd = (n) => crypto.getRandomValues(new Uint8Array(n));
const toB64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

let unlocked = false;
let hiddenAt = null;

export const lock = {
  /** O aparelho tem Face ID / Touch ID / senha utilizável pelo navegador? */
  async supported() {
    try {
      return Boolean(window.PublicKeyCredential
        && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
    } catch { return false; }
  },

  enabled: () => Boolean(get(CRED_KEY)),
  isLocked: () => Boolean(get(CRED_KEY)) && !unlocked,
  /** Depois de um login Google, o app já está desbloqueado. */
  markUnlocked() { unlocked = true; },

  /** Cria a credencial no aparelho (pede Face ID). */
  async enable(label) {
    const cred = await navigator.credentials.create({
      publicKey: {
        rp: { name: 'Minhas Despesas' },
        user: { id: rnd(16), name: label || 'Bloqueio do app', displayName: 'Minhas Despesas · bloqueio' },
        challenge: rnd(32),
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
        timeout: 60000,
        attestation: 'none',
      },
    });
    set(CRED_KEY, toB64(cred.rawId));
    unlocked = true;
  },

  /** Pede Face ID. true se passou. */
  async verify() {
    const id = get(CRED_KEY);
    if (!id) { unlocked = true; return true; }
    try {
      const res = await navigator.credentials.get({
        publicKey: {
          challenge: rnd(32),
          allowCredentials: [{ type: 'public-key', id: fromB64(id) }],
          userVerification: 'required',
          timeout: 60000,
        },
      });
      unlocked = Boolean(res);
    } catch { unlocked = false; }
    return unlocked;
  },

  /** Desliga (exige Face ID antes). */
  async disable() {
    if (!(await this.verify())) return false;
    set(CRED_KEY, null);
    return true;
  },

  /** Chamado quando o app some/volta. Retorna true se precisa bloquear agora. */
  onVisibility(hidden) {
    if (!this.enabled()) return false;
    if (hidden) { hiddenAt = Date.now(); return false; }
    if (hiddenAt && Date.now() - hiddenAt > RELOCK_AFTER_MS) unlocked = false;
    hiddenAt = null;
    return !unlocked;
  },
};
