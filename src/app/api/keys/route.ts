import {
  defaultRouteInfo,
  providerKeyStatus,
  publicModelRoutes,
} from '@/lib/server/provider-keys';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Read-only key/routing interface. It never returns a key, only whether a
 * provider has one configured and which environment variable supplied it.
 * Secrets stay in the deployment environment or the browser vault.
 */
export async function GET() {
  return Response.json(
    {
      providers: providerKeyStatus(),
      defaults: defaultRouteInfo(),
      routes: publicModelRoutes(),
      keyEnv: 'OPEN_SOURCE_API_KEY',
    },
    { headers: { 'cache-control': 'no-store' } },
  );
}
