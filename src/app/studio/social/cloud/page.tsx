import { redirect } from 'next/navigation';

/** Kept only so old links to the split cloud-social page still resolve. */
export default function LegacyCloudSocialPage() {
  redirect('/studio/social');
}
