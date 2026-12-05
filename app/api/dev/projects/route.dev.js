// dev-only: *.dev.js files exist only under `npm run dev` (see pageExtensions in next.config.mjs)
import { NextResponse } from 'next/server';
import { read_projects, create_project, update_project, delete_project } from '@/lib/dev-projects-file';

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
const allowed = (request) => process.env.NODE_ENV === 'development' && is_local_request(request);
const reply = (result) => NextResponse.json(result, { status: result.ok ? 200 : 400 });
const fail = (err) => NextResponse.json({ ok: false, problems: [err.message] }, { status: 500 });

const read_upload = async (request) => {
  const data = await request.formData();
  return {
    form: JSON.parse(data.get('project') || '{}'),
    plan: JSON.parse(data.get('image_plan') || '[]'),
    original_slug: String(data.get('original_slug') || ''),
    images: data.getAll('images').filter((file) => typeof file === 'object' && file.size > 0)
  };
};

// list of groups and projects, or one project (?slug=) to edit
export async function GET(request)
{
  if(!allowed(request)) return refuse();

  try
  {
    const categories = await read_projects();
    const slug = new URL(request.url).searchParams.get('slug');

    if(slug)
    {
      const group = categories.find((cat) => cat.projects.some((p) => p.slug === slug));
      if(!group) return NextResponse.json({ ok: false, problems: [`Project "${slug}" not found.`] }, { status: 404 });
      return NextResponse.json({ ok: true, group: group.name, project: group.projects.find((p) => p.slug === slug) });
    }

    return NextResponse.json({
      ok: true,
      groups: categories.map((cat) => ({
        name: cat.name,
        projects: cat.projects.map((p) => ({ slug: p.slug, title: p.title, image: p.image }))
      }))
    });
  }
  catch(err)
  {
    return fail(err);
  }
}

export async function POST(request)
{
  if(!allowed(request)) return refuse();

  try
  {
    const { form, images } = await read_upload(request);
    return reply(await create_project(form, images));
  }
  catch(err)
  {
    return fail(err);
  }
}

export async function PUT(request)
{
  if(!allowed(request)) return refuse();

  try
  {
    const { form, plan, original_slug, images } = await read_upload(request);
    return reply(await update_project(original_slug, form, plan, images));
  }
  catch(err)
  {
    return fail(err);
  }
}

export async function DELETE(request)
{
  if(!allowed(request)) return refuse();

  try
  {
    return reply(await delete_project(new URL(request.url).searchParams.get('slug') || ''));
  }
  catch(err)
  {
    return fail(err);
  }
}
