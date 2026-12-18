import type { Metadata } from 'next';
import RepoStudio from '@/components/repos/RepoStudio';
export const metadata: Metadata = { title: 'Repositories', description: 'Browse, create, inspect and upload to your GitHub repositories.' };
export default function RepositoriesPage() { return <RepoStudio />; }
