import type { Metadata } from 'next';
import WhiteboardStudio from '@/components/studio/WhiteboardStudio';

export const metadata: Metadata = {
  title: 'Whiteboard',
  description: 'A hand-drawn whiteboard with shapes, stickies, freehand drawing and export.',
};

export default function WhiteboardPage() {
  return (
    <div className="h-full min-h-0">
      <WhiteboardStudio />
    </div>
  );
}
