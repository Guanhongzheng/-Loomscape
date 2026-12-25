import { FriendSpace } from '@/components/studio/friend-space';

export default async function FriendSpacePage({ params }: { params: Promise<{ uid: string }> }) {
  const { uid } = await params;
  return <FriendSpace uid={decodeURIComponent(uid)} />;
}
