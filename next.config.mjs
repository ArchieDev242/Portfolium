import { PHASE_DEVELOPMENT_SERVER } from 'next/constants.js';

const basePath = process.env.NEXT_PUBLIC_BASE_PATH || '';

/** @type {(phase: string) => import('next').NextConfig} */
const nextConfig = (phase) =>
{
    const is_dev_server = phase === PHASE_DEVELOPMENT_SERVER;

    return {
        // the dev server skips static-export rules so the project editor's API can write files;
        // `next build` still exports a fully static site
        output: is_dev_server ? undefined : "export",
        trailingSlash: true,
        basePath: basePath || undefined,
        // *.dev.jsx / *.dev.js pages and routes (the project editor) only exist under `npm run dev`
        pageExtensions: is_dev_server
            ? ["dev.jsx", "dev.js", "jsx", "js"]
            : ["jsx", "js"],
        images:
        {
            unoptimized: true
        }
    };
};

export default nextConfig;
