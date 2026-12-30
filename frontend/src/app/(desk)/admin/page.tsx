import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Desk } from '@/components/desk';

/* The desk is staff-only and lives on its own surface: no reader page links to it, the
   proxy sends an admin. host here, and any /admin address on the reader's host is
   redirected to that host. Not indexed. */
export const metadata: Metadata = {
  title: 'NNA Media Nepal · Publishing desk',
  description:
    'The NNA Media Nepal publishing desk: compose, schedule in Nepal time, keep history, seats, ad slots and alerts.',
  robots: { index: false, follow: false },
};

export default function DeskPage() {
  return (
    <Suspense fallback={null}>
      <Desk />
    </Suspense>
  );
}
