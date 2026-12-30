'use client';

import { useEffect, useState } from 'react';

/* The desk's own slim bar. Nothing of the reader's chrome reaches here: no search, no
   section row, no footer. The site link swaps back to the reader's host when the desk
   is served on its own admin. host. */
export function AdminBar() {
  const [siteHref, setSiteHref] = useState('/');
  useEffect(() => {
    if (location.hostname.startsWith('admin.')) {
      setSiteHref(location.origin.replace('//admin.', '//'));
    }
  }, []);
  return (
    <header className="admin-bar">
      <span className="admin-brand">
        <span className="admin-glyph" aria-hidden="true">N</span>
        <b>NNA Media Nepal</b>
        <span className="admin-tag">Publishing desk</span>
      </span>
      <a className="admin-site" href={siteHref}>View the site ↗</a>
    </header>
  );
}
