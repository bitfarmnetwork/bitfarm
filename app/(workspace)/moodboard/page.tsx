import type { Metadata } from 'next';
import MoodboardStudio from '@/components/moodboard/MoodboardStudio';

export const metadata: Metadata = { title: 'Moodboard', description: 'Collect and arrange visual inspiration into local moodboards.' };
export default function MoodboardPage() { return <MoodboardStudio />; }
