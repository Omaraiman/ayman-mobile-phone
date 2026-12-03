import { lessonPage } from '@/lib/lesson-page';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, context: { params: Promise<{ role: string; slug: string }> }) {
  const { role, slug } = await context.params;
  return lessonPage(request, role, slug);
}
