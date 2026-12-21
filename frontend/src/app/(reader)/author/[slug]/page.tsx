import { AuthorView } from '@/components/taxonomy';

/* The byline is what the desk writes at any minute, and the river under it reads the
   register, so this route blocks on purpose rather than freeze one person's page. */
export const instant = false;

/* A byline with a profile on the desk gets this page (10.3). The name, not the slug, is
   what the river filters on, because the byline a piece carries is free text. */
export default async function AuthorPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <AuthorView slug={slug} />;
}
