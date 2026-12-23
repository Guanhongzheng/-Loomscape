import { FriendSpace } from '@/components/studio/friend-space';

export default function FriendSpacePage({ params }: { params: { uid: string } }) {
  return <FriendSpace uid={decodeURIComponent(params.uid)} />;
}
