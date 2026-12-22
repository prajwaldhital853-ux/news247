'use client';

import React, { useEffect, useState } from 'react';
import { useEdition } from './Edition';
import { AdCreative, Piece, adsSlots, apiUrl, imgSrc } from '@/lib/config';
import { useHome } from './home';
import { PlainCard } from './pieces';

interface ShelvesPayload {
  opinionWeek?: Piece[];
  archiveShelf?: Piece[];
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

export function AdBand({ ad, slotLabel }: { ad: AdCreative | null; slotLabel: string }) {
  const { ui } = useEdition();
  if (!ad) return null;
  const src = imgSrc(ad.img);
  return (
    <div className="adslot">
      <p className="adtag"><i>{ui('Ad')}</i> {slotLabel}</p>
      <div className="creative ad-band">
        <span className="ph">{src && <img src={src} alt={ad.alt_text} loading="lazy" decoding="async" onError={(e) => e.currentTarget.remove()} />}</span>
        <span className="bd">
          <span className="ad-brand"><b>{ad.brand.charAt(0)}</b> {ad.brand}</span>
          <span className="ad-head">{ad.head}</span>
          <span className="ad-sub">{ad.sub}</span>
          <button className="ad-cta" type="button" data-ad={ad.ad_note}>{ad.cta}</button>
        </span>
      </div>
    </div>
  );
}

export function AdTall({ ad, slotLabel }: { ad: AdCreative | null; slotLabel: string }) {
  const { ui } = useEdition();
  if (!ad) return null;
  const src = imgSrc(ad.img);
  return (
    <div className="adslot">
      <p className="adtag"><i>{ui('Ad')}</i> {slotLabel}</p>
      <div className="creative ad-tall">
        <span className="ph">{src && <img src={src} alt={ad.alt_text} loading="lazy" decoding="async" onError={(e) => e.currentTarget.remove()} />}</span>
        <span className="bd">
          <span className="ad-brand"><b>{ad.brand.charAt(0)}</b> {ad.brand}</span>
          <span className="ad-head">{ad.head}</span>
          <span className="ad-sub">{ad.sub}</span>
          {ad.fine && <span className="fine">{ad.fine}</span>}
          <button className="ad-cta" type="button" data-ad={ad.ad_note}>{ad.cta}</button>
        </span>
      </div>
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
  const [slot2, setSlot2] = useState<AdCreative | null>(null);
  useEffect(() => {
    let on = true;
    void shelvesData().then((d) => { if (on && d) setMostRead(d.opinionWeek || []); });
    void adsSlots().then((slots) => { if (on) setSlot2(slots['2'] || null); });
    return () => { on = false; };
  }, []);
  return (
    <aside className="aside">
      <div className="panel">
        <h4>{ui('Most read articles')}</h4>
        <ul className="list">
          {mostRead.map((item) => <PlainCard key={item.slug} item={item} />)}
        </ul>
      </div>
      <AdTall ad={slot2} slotLabel={ui('Slot 2.')} />
    </aside>
  );
}

export function OpinionsAside() {
  const { ui } = useEdition();
  const [slot5, setSlot5] = useState<AdCreative | null>(null);
  useEffect(() => {
    let on = true;
    void adsSlots().then((slots) => { if (on) setSlot5(slots['5'] || null); });
    return () => { on = false; };
  }, []);
  return (
    <aside className="aside">
      <div className="panel">
        <h4>{ui('Write for us')}</h4>
        <p>{ui('We take guest contributions on politics, economics, international affairs and society. 700 to 1,200 words, one photograph if you have the rights to it.')}</p>
        <p style={{ marginTop: '10px' }}>
          <a className="btn btn--ghost btn--sm" href="/write">{ui('How to pitch')}</a>
        </p>
      </div>
      <div className="panel">
        <h4>{ui('The article letter')}</h4>
        <p>{ui('Every opinion piece we publish, once in your inbox. Free, no account needed beyond an email.')}</p>
      </div>
      <AdTall ad={slot5} slotLabel={ui('Slot 2.')} />
    </aside>
  );
}

export function Aside({ archiveHref = '/archive' }: { archiveHref?: string }) {
  const { ui, toast } = useEdition();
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

  const alertClick = () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      toast(ui('This browser cannot receive site alerts. On an iPhone, add News247 to the Home Screen first.'));
      return;
    }
    Notification.requestPermission().then((state) => {
      toast(state === 'granted'
        ? ui('Alerts are on. Breaking pieces and the day\'s opinion will reach this device.')
        : ui('You said no. You can turn alerts on again from your browser settings.'));
    }).catch(() => {
      toast(ui('The browser refused the request.'));
    });
  };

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

      <div className="panel">
        <h4>{ui('Breaking alerts')}</h4>
        <p>{ui('We send an alert only for breaking news and for the day\'s lead opinion. Nothing else.')}</p>
        <p style={{ marginTop: '10px' }}>
          <button className="btn btn--accent btn--sm" id="alertBtn" type="button" onClick={alertClick}>
            {ui('Turn on alerts')}
          </button>
        </p>
        <p className="hint" style={{ marginTop: '8px' }}>
          {ui('On an iPhone, add News247 to the Home Screen first. Safari only delivers alerts to an installed site.')}
        </p>
      </div>

      <AdTall ad={slot3} slotLabel={ui('Slot 3.')} />
    </aside>
  );
}
