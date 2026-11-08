import { cn } from '@/lib/utils';

export function PageContainer({
  children,
  className,
  width = 'wide',
}: {
  children: React.ReactNode;
  className?: string;
  width?: 'wide' | 'narrow' | 'full';
}) {
  return (
    <div
      className={cn(
        'mx-auto w-full px-4 py-6 md:px-8 md:py-8',
        width === 'wide' && 'max-w-[1520px]',
        width === 'narrow' && 'max-w-4xl',
        width === 'full' && 'max-w-none',
        className,
      )}
    >
      {children}
    </div>
  );
}
