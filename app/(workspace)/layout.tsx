import { WorkspaceShell } from '@/components/shell/WorkspaceShell';
import { ToastProvider } from '@/components/ui/kit';

export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  return (
    <ToastProvider>
      <WorkspaceShell>{children}</WorkspaceShell>
    </ToastProvider>
  );
}
