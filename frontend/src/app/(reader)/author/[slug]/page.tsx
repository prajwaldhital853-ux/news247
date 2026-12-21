import { AuthorView } from '@/components/taxonomy';

/* A byline with a profile on the desk gets this page (10.3). The name, not the slug, is
   what the river filters on, because the byline a piece carries is free text. */
export default async function AuthorPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <AuthorView slug={slug} />;
}
