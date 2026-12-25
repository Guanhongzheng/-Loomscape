import { CreateWorkspace } from '@/components/studio/create/create-workspace';
import { isCreateTab } from '@/lib/create-tabs';

/** One module for the five tools that produce a file from a prompt. */
export default async function CreatePage({
  searchParams,
}: {
  searchParams?: Promise<{ tab?: string }>;
}) {
  const query = await searchParams;
  const tab = isCreateTab(query?.tab) ? query.tab : 'text';
  return <CreateWorkspace initialTab={tab} />;
}
