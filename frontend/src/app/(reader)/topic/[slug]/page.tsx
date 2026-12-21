import { TopicView } from '@/components/taxonomy';

/* A topic's name comes from the register, and the river under it is read per request, so
   the route blocks instead of baking a mark that the desk may rename in a minute. */
export const instant = false;

/* The topic page is the register's own address (10.2). The names come from the desk, so
   this route holds no list of its own: it hands the slug to the view that reads the
   register and says so when a mark was never named. */
export default async function TopicPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <TopicView slug={slug} />;
}
