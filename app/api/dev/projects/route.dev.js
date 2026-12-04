// dev-only: *.dev.js files exist only under `npm run dev` (see pageExtensions in next.config.mjs)
import { NextResponse } from 'next/server';
import { read_projects, create_project } from '@/lib/dev-projects-file';

export const dynamic = 'force-dynamic';

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

// `next dev` listens on the whole network and any website can post forms to localhost,
// so only accept requests addressed to this machine and sent from this dev server's own pages
const is_local_request = (request) => {
  const host = request.headers.get('host') || '';
  const hostname = host.replace(/:\d+$/, '');
  if(!LOCAL_HOSTS.includes(hostname)) return false;

  const origin = request.headers.get('origin');
  return !origin || origin === `http://${host}`;
};

const refuse = () => NextResponse.json({ ok: false, problems: ['Only available from localhost in dev mode.'] }, { status: 403 });

export async function GET(request)
{
  if(process.env.NODE_ENV !== 'development' || !is_local_request(request)) return refuse();

  const categories = await read_projects();
  return NextResponse.json({
    groups: categories.map((cat) => ({ name: cat.name, count: cat.projects.length })),
    slugs: categories.flatMap((cat) => cat.projects.map((p) => p.slug))
  });
}

export async function POST(request)
{
  if(process.env.NODE_ENV !== 'development' || !is_local_request(request)) return refuse();

  try
  {
    const data = await request.formData();
    const form = JSON.parse(data.get('project') || '{}');
    const images = data.getAll('images').filter((file) => typeof file === 'object' && file.size > 0);

    const result = await create_project(form, images);
    return NextResponse.json(result, { status: result.ok ? 201 : 400 });
  }
  catch(err)
  {
    return NextResponse.json({ ok: false, problems: [err.message] }, { status: 500 });
  }
}
