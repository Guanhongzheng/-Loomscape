import { defaultRouteFor, type Channel } from '@/lib/model-routes';
import { resolve } from '@/lib/server/upstream';
import { keyStatusByProvider, routeProviderKey } from '@/lib/server/provider-keys';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Tells the client which channels and provider keys have server-side defaults. */
export async function GET() {
  const hasChannel = (channel: Channel) =>
    Boolean(resolve(channel, {})) || Boolean(routeProviderKey(defaultRouteFor(channel)).key);
  return Response.json(
    {
      text: hasChannel('text'),
      image: hasChannel('image'),
      speech: hasChannel('speech'),
      embedding: hasChannel('embedding'),
      vision: hasChannel('vision'),
      providers: keyStatusByProvider(),
    },
    { headers: { 'cache-control': 'no-store' } },
  );
}
