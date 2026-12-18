import type { Metadata } from 'next';
import RepoDetail from '@/components/repos/RepoDetail';
export const metadata: Metadata = { title: 'Repository', description: 'Browse repository files and recent activity.' };
export default async function RepoPage({ params }: { params: Promise<{ owner: string; name: string }> }) {
  const { owner, name } = await params;
  return <RepoDetail owner={decodeURIComponent(owner)} name={decodeURIComponent(name)} />;
}
