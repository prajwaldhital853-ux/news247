'use client';

import React, { useEffect, useState } from 'react';
import { useEdition } from './Edition';
import { AdCreative, Piece, adsSlots, apiUrl, imgSrc } from '@/lib/config';
import { useHome } from './home';
import { PlainCard } from './pieces';

interface ShelvesPayload {
  opinionWeek?: Piece[];
  archiveShelf?: Piece[];
  mostRead?: Piece[];
  mostReadNews?: Piece[];
}

let shelvesRead: Promise<ShelvesPayload | null> | null = null;

/* The opinion week and the archive shelf ride in one payload; both rails share one read. */
function shelvesData(): Promise<ShelvesPayload | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (!shelvesRead) {
    shelvesRead = fetch(apiUrl('/api/shelves/'))
      .then((r) => (r.ok ? (r.json() as Promise<ShelvesPayload>) : null))
      .catch(() => null);
  }
  return shelvesRead;
}

function AdSenseUnit({ code }: { code: string }) {
  const boxRef = React.useRef<HTMLDivElement | null>(null);
  const [html, setHtml] = useState('');

  useEffect(() => {
    const doc = new DOMParser().parseFromString(code, 'text/html');
    const srcs: string[] = [];
    doc.querySelectorAll('script[src]').forEach((s) => {
      const src = s.getAttribute('src');
      if (src) srcs.push(src);
      s.remove();
    });
    doc.querySelectorAll('script').forEach((s) => s.remove());
    setHtml(doc.body.innerHTML);
    srcs.forEach((src) => {
      if (document.querySelector(`script[src="${src}"]`)) return;
      const el = document.createElement('script');
      el.async = true;
      el.src = src;
      el.crossOrigin = 'anonymous';
      document.head.appendChild(el);
    });
  }, [code]);

  useEffect(() => {
    if (!html || !boxRef.current) return;
    if (!boxRef.current.querySelector('.adsbygoogle')) return;
    try {
      const w = window as unknown as { adsbygoogle?: unknown[] };
      w.adsbygoogle = w.adsbygoogle || [];
      w.adsbygoogle.push({});
    } catch {}
  }, [html]);

  if (!html) return null;
  return <div className="ad-adsense" ref={boxRef} dangerouslySetInnerHTML={{ __html: html }} />;
}

function BannerCreative({ ad, tall }: { ad: AdCreative; tall?: boolean }) {
  const src = imgSrc(ad.img);
  const inner = (
    <div className={`creative ${tall ? 'ad-tall' : 'ad-band'}`}>
      {src && (
        <span className="ph">
          <img src={src} alt={ad.alt_text || ad.brand} loading="lazy" decoding="async" onError={(e) => e.currentTarget.remove()} />
        </span>
      )}
      <span className="bd">
        {ad.brand && <span className="ad-brand"><b>{ad.brand.charAt(0)}</b> {ad.brand}</span>}
        {ad.head && <span className="ad-head">{ad.head}</span>}
        {ad.sub && <span className="ad-sub">{ad.sub}</span>}
        {tall && ad.fine && <span className="fine">{ad.fine}</span>}
        {ad.cta && <span className="ad-cta">{ad.cta}</span>}
      </span>
    </div>
  );
  return ad.url ? (
    <a href={ad.url} target="_blank" rel="noopener sponsored" className="ad-link">{inner}</a>
  ) : inner;
}

export function AdBand({ ad, slotLabel }: { ad: AdCreative | null; slotLabel: string }) {
  const { ui } = useEdition();
  if (!ad || ad.state === 'closed') return null;
  const isAdsense = ad.state === 'adsense' && !!ad.adsense_code;
  return (
    <div className="adslot">
      <p className="adtag"><i>{ui('Ad')}</i> {slotLabel}</p>
      {isAdsense ? <AdSenseUnit code={ad.adsense_code!} /> : <BannerCreative ad={ad} />}
    </div>
  );
}

export function AdTall({ ad, slotLabel }: { ad: AdCreative | null; slotLabel: string }) {
  const { ui } = useEdition();
  if (!ad || ad.state === 'closed') return null;
  const isAdsense = ad.state === 'adsense' && !!ad.adsense_code;
  return (
    <div className="adslot">
      <p className="adtag"><i>{ui('Ad')}</i> {slotLabel}</p>
      {isAdsense ? <AdSenseUnit code={ad.adsense_code!} /> : <BannerCreative ad={ad} tall />}
    </div>
  );
}

export function AdSlot1() {
  const { ui } = useEdition();
  const [ad, setAd] = useState<AdCreative | null>(null);
  useEffect(() => {
    let on = true;
    void adsSlots().then((slots) => { if (on) setAd(slots['1'] || null); });
    return () => { on = false; };
  }, []);
  return <AdBand ad={ad} slotLabel={ui('Slot 1, switchable from the desk.')} />;
}

export function MostReadAside() {
  const { ui } = useEdition();
  const [mostRead, setMostRead] = useState<Piece[]>([]);
  const [sideAd, setSideAd] = useState<AdCreative | null>(null);
  useEffect(() => {
    let on = true;
    void shelvesData().then((d) => { if (on && d) setMostRead((d.mostReadNews || []).slice(0, 10)); });
    void adsSlots().then((slots) => { if (on) setSideAd(slots['3'] || null); });
    return () => { on = false; };
  }, []);
  return (
    <aside className="aside">
      <div className="panel">
        <h4>{ui('Most read news')}</h4>
        <ul className="list">
          {mostRead.map((item) => <PlainCard key={item.slug} item={item} />)}
        </ul>
      </div>
      <AdTall ad={sideAd} slotLabel={ui('Side column slot.')} />
    </aside>
  );
}

export function OpinionsAside() {
  const { ui } = useEdition();
  const [sideAd, setSideAd] = useState<AdCreative | null>(null);
  useEffect(() => {
    let on = true;
    void adsSlots().then((slots) => { if (on) setSideAd(slots['3'] || null); });
    return () => { on = false; };
  }, []);
  return (
    <aside className="aside">
      <div className="panel">
        <h4>{ui('Write for us')}</h4>
        <p>{ui('We take guest contributions on politics, economics, international affairs, society and sports. 700 to 1,200 words, one photograph if you have the rights to it.')}</p>
        <p style={{ marginTop: '10px' }}>
          <a className="btn btn--ghost btn--sm" href="/write">{ui('How to pitch')}</a>
        </p>
      </div>
      <div className="panel">
        <h4>{ui('The article letter')}</h4>
        <p>{ui('Tick the subjects you want and only those pieces reach your inbox, free. No account or password needed, just one click to confirm your email.')}</p>
        <p style={{ marginTop: '10px' }}>
          <a className="btn btn--ghost btn--sm" href="/#foot">{ui('Choose letter subjects')}</a>
        </p>
      </div>
      <AdTall ad={sideAd} slotLabel={ui('Side column slot.')} />
    </aside>
  );
}

function urlB64ToUint8(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  return Uint8Array.from(Array.from(raw).map((ch) => ch.charCodeAt(0)));
}

/* Real Web Push subscribe/unsubscribe shared by the home rail and Saved page
   (7.3, 7.4, 7.7). All hooks sit at the top so it can render anywhere safely. */
export function PushAlertsCard({ bare = false }: { bare?: boolean }) {
  const { ui, toast } = useEdition();
  const [pushOn, setPushOn] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) return;
    navigator.serviceWorker.getRegistration('/sw.js')
      .then((reg) => (reg ? reg.pushManager.getSubscription() : null))
      .then((sub) => setPushOn(!!sub))
      .catch(() => {});
  }, []);

  const alertClick = async () => {
    if (typeof window === 'undefined' || !('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
      toast(ui('This browser cannot receive site alerts directly. On an iPhone, add News247 to the Home Screen first.'));
      return;
    }
    setPushBusy(true);
    try {
      const reg = await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();
      if (pushOn && existing) {
        await fetch('/api/alerts/subscribe/', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpoint: existing.endpoint }),
        }).catch(() => {});
        await existing.unsubscribe();
        setPushOn(false);
        toast(ui('Alerts are off for this browser.'));
        return;
      }
      const state = await Notification.requestPermission();
      if (state !== 'granted') {
        toast(ui('You said no. You can turn alerts on again from your browser settings.'));
        return;
      }
      const kr = await fetch('/api/alerts/vapid-key/');
      const kd = await kr.json();
      if (!kr.ok || !kd.publicKey) throw new Error('No key');
      const sub = existing || await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlB64ToUint8(kd.publicKey) as BufferSource,
      });
      const json = sub.toJSON();
      const res = await fetch('/api/alerts/subscribe/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: sub.endpoint, keys: json.keys || {} }),
      });
      if (!res.ok) throw new Error('Save failed');
      setPushOn(true);
      toast(ui('Alerts are on. Breaking alerts will link straight to the story.'));
    } catch {
      toast(ui('The browser could not turn on alerts right now.'));
    } finally {
      setPushBusy(false);
    }
  };

  const body = (
    <>
      <p>{ui('At most three alerts a day, only for breaking news or the day\'s lead opinion. Every alert opens the piece itself.')}</p>
      <p style={{ marginTop: '10px' }}>
        <button className="btn btn--accent btn--sm" id="alertBtn" type="button" disabled={pushBusy} onClick={alertClick}>
          {ui(pushOn ? 'Turn off alerts' : pushBusy ? 'Working...' : 'Turn on alerts')}
        </button>
      </p>
      <p className="hint" style={{ marginTop: '8px' }}>
        {ui('Android and desktop browsers work directly. On an iPhone, add News247 to the Home Screen first and allow notifications in the two iOS prompts; Apple drops an unused Home Screen registration after about a week. To unsubscribe anytime, press Turn off alerts above or block News247 in your browser site permission settings.')}
      </p>
    </>
  );
  if (bare) return body;
  return (
    <div className="panel">
      <h4>{ui('Breaking alerts')}</h4>
      {body}
    </div>
  );
}

export function Aside({ archiveHref = '/archive' }: { archiveHref?: string }) {
  const { ui } = useEdition();
  const cfg = useHome();
  const [opinionWeek, setOpinionWeek] = useState<Piece[]>([]);
  const [shelf, setShelf] = useState<Piece[]>([]);
  const [slot3, setSlot3] = useState<AdCreative | null>(null);

  useEffect(() => {
    let on = true;
    void shelvesData().then((d) => {
      if (!on || !d) return;
      setOpinionWeek(d.opinionWeek || []);
      setShelf(d.archiveShelf || []);
    });
    void adsSlots().then((slots) => { if (on) setSlot3(slots['3'] || null); });
    return () => { on = false; };
  }, []);

  /* The whole column is the desk's call (10.1): closed, the river takes the page. */
  if (cfg && !cfg.bands.aside) return null;

  return (
    <aside className="aside">
      <div className="panel">
        <h4>{ui('Opinion this week')}</h4>
        <ul className="list">
          {opinionWeek.map((item) => <PlainCard key={item.slug} item={item} />)}
        </ul>
      </div>

      <div className="panel">
        <h4>{ui('From the archive')}</h4>
        <ul className="list">
          {shelf.map((item) => <PlainCard key={item.slug} item={item} />)}
        </ul>
        <p style={{ marginTop: '10px' }}>
          <a className="btn btn--ghost btn--sm" href={archiveHref}>{ui('Open the archive')}</a>
        </p>
      </div>

      <PushAlertsCard />

      <AdTall ad={slot3} slotLabel={ui('Side column slot.')} />
    </aside>
  );
}
