'use client';

import { FormEvent, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import DeskTurnstile from './desk-turnstile';
import { api, ApiError } from '@/lib/api';
import { useSession } from '@/lib/session';

type Step = 'wait' | 'credentials' | 'password' | 'enrol' | 'code' | 'codes' | 'forgot' | 'recover';
type Recovery = {
  detail?: string;
  challenge?: number;
  expires_in?: number;
  resend_in?: number;
};

/**
 * Two doors, one screen: the password proves you know something, the authenticator
 * code proves you hold something. Nothing between them hands out a session, the desk's
 * own cookie only ever appears after the code is proved. A seat handed out a temporary
 * password has to trade it for its own before the code is even asked for.
 */
export default function DeskSignIn() {
  const {
    status, session, challenge, newCodes, lapsed, error, busy,
    signIn, setPassword: choosePassword, verify, forgetCodes,
  } = useSession();
  const [identifier, setIdentifier] = useState('');
  const [pass, setPass] = useState('');
  const [fresh, setFresh] = useState('');
  const [repeat, setRepeat] = useState('');
  const [code, setCode] = useState('');
  const [useRecovery, setUseRecovery] = useState(false);
  const [restart, setRestart] = useState(false);
  const [qr, setQr] = useState('');
  const [copied, setCopied] = useState<string | null>(null);
  const [lockUntil, setLockUntil] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  /* 'ask' = the address, 'code' = the letter it sent, 'off' = the sign-in itself. */
  const [recovering, setRecovering] = useState<'off' | 'ask' | 'code'>('off');
  const [sent, setSent] = useState<Recovery | null>(null);
  const [recoverBusy, setRecoverBusy] = useState(false);
  const [recoverError, setRecoverError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  // Both waits are server-set, so reloading the page cannot shorten them.
  const [resendAt, setResendAt] = useState<number | null>(null);
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  /* The bot check's public half, and the answer it hands back: good for one press. */
  const [siteKey, setSiteKey] = useState('');
  const [cfToken, setCfToken] = useState('');
  const [check, setCheck] = useState(0);
  /* The widget's own complaint: a blocked script, not a wrong password. */
  const [checkError, setCheckError] = useState<string | null>(null);

  /* Read once, before the card is drawn. The desk is served beside this API, so a door
     that has switched the check on is a door this card can answer, but the key still
     comes from the server rather than from what this build remembered. */
  useEffect(() => {
    api<{ turnstileSiteKey?: string }>('admin/meta/')
      .then(out => setSiteKey(out.turnstileSiteKey || ''))
      .catch(() => setSiteKey(''));
  }, []);

  /* Only while something is actually counting down, an idle sign-in screen has nothing
     to re-render every second. */
  useEffect(() => {
    if (lockUntil === null && resendAt === null && expiresAt === null) return undefined;
    setNow(Date.now() / 1000);
    const id = setInterval(() => setNow(Date.now() / 1000), 1000);
    return () => clearInterval(id);
  }, [lockUntil, resendAt, expiresAt]);

  const enrolling = challenge?.code === 'two_factor_enrolment';
  const choosing = challenge?.code === 'password_change_required';
  const enrolment = enrolling ? challenge?.totp : undefined;

  useEffect(() => {
    const url = enrolment?.otpauth_url;
    if (!url) {
      setQr('');
      return undefined;
    }
    let live = true;
    QRCode.toDataURL(url, { margin: 1, width: 220, errorCorrectionLevel: 'M' })
      .then(value => { if (live) setQr(value); })
      .catch(() => { if (live) setQr(''); });
    return () => { live = false; };
  }, [enrolment?.otpauth_url]);

  useEffect(() => {
    const retryIn = Number(challenge?.retry_in || 0);
    setLockUntil(retryIn > 0 ? Date.now() / 1000 + retryIn : null);
  }, [challenge?.code, challenge?.retry_in]);

  /* A seat that has lost its password is not in the middle of a sign-in, so the recovery
     screens take the whole card and hand back the door when they are done. */
  const step: Step = recovering === 'ask' ? 'forgot'
    : recovering === 'code' ? 'recover'
    : newCodes ? 'codes'
    : status === 'loading' ? 'wait'
    : restart || !challenge ? 'credentials'
    : choosing ? 'password'
    : enrolling ? 'enrol' : 'code';

  const submitCredentials = async (event: FormEvent) => {
    event.preventDefault();
    setRestart(false);
    setNote(null);
    setCheckError(null);
    const outcome = await signIn(identifier.trim(), pass, cfToken);
    /* Spent or refused, that answer is gone. Re-arm before the seat reads the sentence,
       so the next press has a fresh one waiting. */
    setCheck(value => value + 1);
    if (outcome === 'code') setCode('');
    if (outcome === 'password') {
      // The temporary password is a one-time read: do not keep it in the page while the
      // seat types its own.
      setPass('');
      setFresh('');
      setRepeat('');
    }
  };

  const submitPassword = async (event: FormEvent) => {
    event.preventDefault();
    await choosePassword(fresh, repeat);
  };

  const submitCode = async (event: FormEvent) => {
    event.preventDefault();
    // No navigation here on purpose: a first enrolment has to stop at the recovery
    // codes, and the desk opens as soon as they are put away.
    await verify(code.trim());
  };

  const copy = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      // No permission (plain http, background tab): the text is on screen anyway.
      setCopied(null);
    }
  };

  /** Move the two server-set waits onto the same clock the page ticks against. */
  const arm = (resendIn?: number, expiresIn?: number) => {
    const at = Date.now() / 1000;
    setResendAt(Number(resendIn || 0) > 0 ? at + Number(resendIn) : null);
    setExpiresAt(Number(expiresIn || 0) > 0 ? at + Number(expiresIn) : null);
  };

  const leaveRecovery = () => {
    setRecovering('off');
    setRecoverError(null);
    setSent(null);
    arm(undefined, undefined);
  };

  const askCode = async (event: FormEvent) => {
    event.preventDefault();
    /* This door answers 400 without a token whatever TURNSTILE_STRICT says, so a press
       during the spin is refused anyway. Saying it here saves the seat a round trip and
       a sentence that reads like the network is at fault. */
    if (siteKey && !cfToken) {
      setRecoverError('Complete the bot check before continuing.');
      return;
    }
    setRecoverBusy(true);
    setRecoverError(null);
    try {
      const out = await api<Recovery>('admin/session/forgot/', {
        method: 'POST',
        body: { email: identifier.trim(), cf_token: cfToken },
      });
      setSent(out);
      setCode('');
      setFresh('');
      setRepeat('');
      arm(out.resend_in, out.expires_in);
      setRecovering('code');
    } catch (err) {
      setRecoverError((err as ApiError).message);
    } finally {
      setRecoverBusy(false);
      // Spent or refused, that answer is gone, and the seat that comes back to this card
      // later needs a box that is asking again rather than one holding a dead one.
      setCheck(value => value + 1);
    }
  };

  const resendCode = async () => {
    setRecoverBusy(true);
    setRecoverError(null);
    try {
      const out = await api<Recovery>('admin/session/forgot/resend/', {
        method: 'POST',
        body: { challenge: sent?.challenge },
      });
      setSent(out);
      arm(out.resend_in, out.expires_in);
    } catch (err) {
      // The cooldown arrives as a 429 carrying the seconds left, so the button keeps
      // counting down rather than inviting another press.
      const wait = Number((err as ApiError).data?.resend_in || 0);
      if (wait > 0) arm(wait, undefined);
      setRecoverError((err as ApiError).message);
    } finally {
      setRecoverBusy(false);
    }
  };

  const spendCode = async (event: FormEvent) => {
    event.preventDefault();
    setRecoverBusy(true);
    setRecoverError(null);
    try {
      const out = await api<{ detail?: string; sessions_revoked?: number }>('admin/session/recovery/', {
        method: 'POST',
        body: {
          challenge: sent?.challenge, email: identifier.trim(),
          code: code.trim(), password: fresh, confirm: repeat,
        },
      });
      const kicked = Number(out.sessions_revoked || 0);
      setNote(`${out.detail || 'Your password is changed.'}`
        + (kicked > 0 ? ` ${kicked} signed-in session${kicked === 1 ? '' : 's'} closed.` : ''));
      setPass('');
      setCode('');
      setFresh('');
      setRepeat('');
      leaveRecovery();
      setRestart(true);
    } catch (err) {
      setRecoverError((err as ApiError).message);
    } finally {
      setRecoverBusy(false);
    }
  };

  const locked = lockUntil !== null && lockUntil > now;
  const waiting = resendAt !== null && resendAt > now;
  const gone = expiresAt !== null && expiresAt <= now;

  return (
    <div className="dlogin">
      <div className="dlogin-brand">
        <div className="dlogin-lockup">
          <span className="dlogin-mark" aria-hidden="true">N</span>
          <p className="dlogin-kicker">NNA Media Nepal · The desk</p>
        </div>
        <p className="dlogin-foot">
          The console behind www.news-24.today. Lost your phone or your codes? An owner can
          reset your seat.
        </p>
      </div>

      <div className="dlogin-side">
        {step === 'wait' && (
          <div className="dlogin-card">
            <div className="dlogin-wait">
              <span /><span /><span />
            </div>
          </div>
        )}

        {step === 'credentials' && (
          <form className="dlogin-card" onSubmit={submitCredentials}>
            <h1>Sign in to the desk</h1>
            <p className="dlogin-sub">
              Use the email address on the account the owner gave you. An ordinary reader
              login, and a username, will not open this door.
            </p>
            {lapsed && (
              <p className="dlogin-warn">Your desk window closed while you were away. Sign in again.</p>
            )}
            <div className="field">
              <label className="label" htmlFor="deskEmail">Email on your seat</label>
              <input
                className="input"
                id="deskEmail"
                type="email"
                value={identifier}
                onChange={event => setIdentifier(event.target.value)}
                autoComplete="email"
                autoFocus
                required
                placeholder="you@news-24.today"
              />
            </div>
            <div className="field">
              <label className="label" htmlFor="deskPass">Password</label>
              <input
                className="input"
                id="deskPass"
                type="password"
                value={pass}
                onChange={event => setPass(event.target.value)}
                autoComplete="current-password"
                required
                placeholder="••••••••"
              />
            </div>
            {siteKey && (
              <DeskTurnstile
                siteKey={siteKey}
                attempt={check}
                theme="light"
                onToken={setCfToken}
                onFailed={setCheckError}
              />
            )}
            {(error || checkError) && <p className="dlogin-err">{error || checkError}</p>}
            {note && <p className="dlogin-ok">{note}</p>}
            <button title="Checks your email and password, then asks for the code or a new password." className="btn" type="submit" disabled={busy || !identifier || !pass}>
              {busy ? 'Checking…' : 'Continue'}
            </button>
            <div className="dlogin-links">
              <button title="Opens the steps that mail a reset code to the address on your seat."
                type="button"
                className="link"
                onClick={() => { setNote(null); setRecoverError(null); setRecovering('ask'); }}
              >
                Forgot my password
              </button>
            </div>
            <p className="dlogin-note">
              Eight tries per minute, then the attempt pauses. Five wrong passwords hold the
              seat for fifteen minutes. Wrong answers never say whether the address holds a seat.
            </p>
            {process.env.NODE_ENV !== 'production' && (
              <p className="dlogin-hint">
                Dev seats: <b>superadmin@news-24.today</b> / superadmin247 (every desk),{' '}
                <b>opinion@news-24.today</b> / opinion247 (Opinion editor),{' '}
                <b>news@news-24.today</b> / news247 (News editor).
              </p>
            )}
          </form>
        )}

        {step === 'password' && (
          <form className="dlogin-card" onSubmit={submitPassword}>
            <h1>Choose your own password</h1>
            <p className="dlogin-sub">
              {challenge?.username
                ? <>You signed in as <b>{challenge.username}</b> with the temporary password an owner gave you. That one stops working now, this seat needs a password only you know.</>
                : <>That was the temporary password an owner gave you. It stops working now, this seat needs a password only you know.</>}
            </p>
            <div className="field">
              <label className="label" htmlFor="deskFresh">New password</label>
              <input
                className="input"
                id="deskFresh"
                type="password"
                value={fresh}
                onChange={event => setFresh(event.target.value)}
                autoComplete="new-password"
                autoFocus
                required
                placeholder="At least 10 characters"
              />
            </div>
            <div className="field">
              <label className="label" htmlFor="deskRepeat">Type it again</label>
              <input
                className="input"
                id="deskRepeat"
                type="password"
                value={repeat}
                onChange={event => setRepeat(event.target.value)}
                autoComplete="new-password"
                required
                placeholder="••••••••"
              />
            </div>
            {error && <p className="dlogin-err">{error}</p>}
            <button title="Saves the new password for this seat, then asks for the authenticator code."
              className="btn"
              type="submit"
              disabled={busy || fresh.length < 10 || repeat !== fresh}
            >
              {busy ? 'Saving…' : 'Set my password'}
            </button>
            <p className="dlogin-note">
              At least ten characters with a letter and a number in it. It cannot be the
              temporary one, your own name, your username, a common password, or any password
              this seat has already stood on. The next step is the authenticator code, nothing
              is signed in until that is proved.
            </p>
          </form>
        )}

        {step === 'enrol' && enrolment && (
          <form className="dlogin-card" onSubmit={submitCode}>
            <h1>Set up your authenticator</h1>
            <p className="dlogin-sub">
              Scan this with Google Authenticator, 1Password or Authy. The code it produces is
              what proves the phone is in your hand, {enrolment.digits} digits, changing every{' '}
              {enrolment.period} seconds.
            </p>
            <div className="dlogin-qr">
              {qr
                ? <img className="qr-img" src={qr} alt={`QR code for ${enrolment.account}`} width={220} height={220} />
                : <div className="qr-img qr-empty">QR unavailable offline</div>}
              <div className="qr-manual">
                <span>Or type this key in by hand</span>
                <code>{enrolment.secret}</code>
                <button title="Copies the setup key to the clipboard for typing into the app by hand." type="button" className="link" onClick={() => copy('secret', enrolment.secret)}>
                  {copied === 'secret' ? 'Copied' : 'Copy key'}
                </button>
                <dl>
                  <div><dt>Issuer</dt><dd>{enrolment.issuer}</dd></div>
                  <div><dt>Account</dt><dd>{enrolment.account}</dd></div>
                  <div><dt>Type</dt><dd>Time-based (TOTP)</dd></div>
                </dl>
              </div>
            </div>
            <div className="field">
              <label className="label" htmlFor="deskTotp">Code from the app</label>
              <input
                className="input"
                id="deskTotp"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                value={code}
                onChange={event => setCode(event.target.value)}
                placeholder="123456"
              />
            </div>
            {error && <p className="dlogin-err">{error}</p>}
            <button title="Checks the code from your app and shows the recovery codes when it is right." className="btn" type="submit" disabled={busy || code.trim().length < 6}>
              {busy ? 'Checking…' : 'Finish setup'}
            </button>
            <p className="dlogin-note">
              Ten one-time recovery codes appear next. They are the only way back in if the
              phone is gone, and nothing will ever show them to you again.
            </p>
          </form>
        )}

        {step === 'code' && (
          <form className="dlogin-card" onSubmit={submitCode}>
            <h1>Authenticator code</h1>
            <p className="dlogin-sub">
              {challenge?.username ? <>Enter the code for <b>{challenge.username}</b>.</> : <>Enter your code.</>}
              {typeof challenge?.recovery_left === 'number' && challenge.recovery_left > 0
                && <> {challenge.recovery_left} recovery code{challenge.recovery_left === 1 ? '' : 's'} left.</>}
            </p>
            <div className="field">
              <label className="label" htmlFor="deskCode">{useRecovery ? 'Recovery code' : 'Six-digit code'}</label>
              <input
                className="input"
                id="deskCode"
                inputMode={useRecovery ? 'text' : 'numeric'}
                autoComplete="one-time-code"
                autoFocus
                value={code}
                onChange={event => setCode(event.target.value)}
                placeholder={useRecovery ? 'XXXX-XXXX-XXXX' : '123456'}
              />
            </div>
            {locked && (
              <p className="dlogin-warn">
                Codes are paused after five wrong reads. Usable again in {countdown(lockUntil! - now)}.
              </p>
            )}
            {error && <p className="dlogin-err">{error}</p>}
            <button title="Checks the code and opens the desk when it is right." className="btn" type="submit" disabled={busy || code.trim().length < 6}>
              {busy ? 'Checking…' : 'Sign in'}
            </button>
            <div className="dlogin-links">
              <button title={useRecovery ? 'Switches the box back to the six-digit code from your app.' : 'Switches the box to take a one-time recovery code instead.'}
                type="button"
                className="link"
                onClick={() => setUseRecovery(!useRecovery)}
              >
                {useRecovery ? 'Use the app code' : 'Lost my phone, use a recovery code'}
              </button>
              <button title="Goes back to the email and password boxes so another account can sign in."
                type="button"
                className="link"
                onClick={() => { setRestart(true); setCode(''); }}
              >
                Different account
              </button>
            </div>
          </form>
        )}

        {step === 'forgot' && (
          <form className="dlogin-card" onSubmit={askCode}>
            <h1>Forgot your password</h1>
            <p className="dlogin-sub">
              A six-digit code goes to the email address on your seat. It opens this door only,
              your authenticator setup is not touched, so a stranger who reads your mail still
              cannot sign in.
            </p>
            <div className="field">
              <label className="label" htmlFor="deskForgot">Email on your seat</label>
              <input
                className="input"
                id="deskForgot"
                type="email"
                value={identifier}
                onChange={event => setIdentifier(event.target.value)}
                autoComplete="email"
                autoFocus
                required
                placeholder="you@news-24.today"
              />
            </div>
            {siteKey && (
              <DeskTurnstile
                siteKey={siteKey}
                attempt={check}
                theme="light"
                onToken={setCfToken}
                onFailed={setRecoverError}
              />
            )}
            {recoverError && <p className="dlogin-err">{recoverError}</p>}
            <button title="Sends a six-digit code to the email address on your seat." className="btn" type="submit" disabled={recoverBusy || !identifier.trim()}>
              {recoverBusy ? 'Sending…' : 'Send me a code'}
            </button>
            <div className="dlogin-links">
              <button title="Closes the recovery steps and goes back to sign-in." type="button" className="link" onClick={leaveRecovery}>Back to sign-in</button>
              <span className="dlogin-dim">Three codes an hour, five minutes each.</span>
            </div>
            <p className="dlogin-note">
              The answer is the same whether or not the address holds a seat. Check the spam
              folder before asking again, and an owner can always rebuild the desk from the
              seats page.
            </p>
          </form>
        )}

        {step === 'recover' && (
          <form className="dlogin-card" onSubmit={spendCode}>
            <h1>The code from your email</h1>
            <p className="dlogin-sub">
              {sent?.detail || 'A code is on its way.'}
              {expiresAt !== null && !gone && <> It stops working in {countdown(expiresAt - now)}.</>}
              {gone && <> It has stopped working, ask for a new one.</>}
            </p>
            <div className="field">
              <label className="label" htmlFor="deskRecoverCode">Six-digit code</label>
              <input
                className="input"
                id="deskRecoverCode"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                maxLength={6}
                value={code}
                onChange={event => setCode(event.target.value)}
                placeholder="123456"
              />
            </div>
            <div className="field">
              <label className="label" htmlFor="deskRecoverFresh">New password</label>
              <input
                className="input"
                id="deskRecoverFresh"
                type="password"
                value={fresh}
                onChange={event => setFresh(event.target.value)}
                autoComplete="new-password"
                required
                placeholder="At least 10 characters"
              />
            </div>
            <label className="field">
              <span className="label">Type it again</span>
              <input
                className="input"
                type="password"
                value={repeat}
                onChange={event => setRepeat(event.target.value)}
                autoComplete="new-password"
                required
                placeholder="••••••••"
              />
            </label>
            {recoverError && <p className="dlogin-err">{recoverError}</p>}
            <button title="Sets the new password, closes every signed-in session, and goes back to sign-in."
              className="btn"
              type="submit"
              disabled={recoverBusy || gone || code.trim().length < 6 || fresh.length < 10 || repeat !== fresh}
            >
              {recoverBusy ? 'Saving…' : 'Set my password'}
            </button>
            <div className="dlogin-links">
              <button title={waiting ? 'The wait is counted on the server' : 'Burn this code and mail a new one'}
                type="button"
                className="link"
                disabled={recoverBusy || waiting}
                onClick={resendCode}
              >
                {waiting ? `Send another in ${countdown(resendAt! - now)}` : 'Send another code'}
              </button>
              <button title="Closes the recovery steps and goes back to sign-in." type="button" className="link" onClick={leaveRecovery}>Back to sign-in</button>
            </div>
            <p className="dlogin-note">
              Five wrong codes burn the letter. The password cannot be one this seat has
              already stood on. Every device signed in to this account is closed when it is
              set, and the address is mailed about it.
            </p>
          </form>
        )}

        {step === 'codes' && newCodes && (
          <div className="dlogin-card">
            <h1>Recovery codes</h1>
            <p className="dlogin-sub">
              Save these somewhere outside the phone. Each one signs you in <b>once</b>, then it
              is gone. The desk keeps only a scrambled copy, so a lost list cannot be read back.
            </p>
            <div className="dlogin-codes">
              {newCodes.map(value => (
                <code key={value}>{value}</code>
              ))}
            </div>
            <div className="dlogin-codes-actions">
              <button title="Copies all ten recovery codes to the clipboard, one per line."
                type="button"
                className="link"
                onClick={() => copy('codes', newCodes.join('\n'))}
              >
                {copied === 'codes' ? 'Copied all ten' : 'Copy all ten'}
              </button>
              <button title="Closes this screen and clears the codes from the page, nothing will show them again." type="button" className="btn" onClick={() => forgetCodes()}>
                I have saved them
              </button>
            </div>
            <p className="dlogin-note">
              {session?.user.username} · {session?.role}, the seat is live now. Codes stay here
              until you close this screen.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

function countdown(seconds: number): string {
  const whole = Math.max(0, Math.ceil(seconds));
  const minutes = Math.floor(whole / 60);
  const rest = whole % 60;
  return minutes > 0 ? `${minutes}m ${rest.toString().padStart(2, '0')}s` : `${rest}s`;
}
