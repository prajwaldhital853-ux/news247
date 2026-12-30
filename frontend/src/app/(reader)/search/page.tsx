import { Suspense } from 'react';
import type { Metadata } from 'next';
import SearchClient from './search-client';

export const metadata: Metadata = {
  title: 'Search. NNA Media Nepal',
  description: 'Search NNA Media Nepal articles by keyword, author or subject.',
};

async function SearchResults({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const sp = await searchParams;
  const q = typeof sp.q === 'string' ? sp.q : '';
  return <SearchClient key={q} initialQuery={q} />;
}

export default function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  return (
    <Suspense fallback={null}>
      <SearchResults searchParams={searchParams} />
    </Suspense>
  );
}
