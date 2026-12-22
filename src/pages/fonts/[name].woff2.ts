import type { APIRoute } from 'astro';
import { PIXEL_FONTS, pixelFont } from '../../fonts/subset';

export const getStaticPaths = () => PIXEL_FONTS.map((name) => ({ params: { name } }));

export const GET: APIRoute = async ({ params }) =>
  new Response(new Uint8Array(await pixelFont(params.name!)), { headers: { 'Content-Type': 'font/woff2' } });
