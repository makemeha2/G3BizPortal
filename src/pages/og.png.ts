import type { APIRoute } from 'astro';
import { ogImage } from '../art/scene';
import { site } from '../data/site';

/** Link preview picture (KakaoTalk, LinkedIn): follows the services in site.ts. */
export const GET: APIRoute = () =>
  new Response(new Uint8Array(ogImage(site.services).toPng(5)), { headers: { 'Content-Type': 'image/png' } });
