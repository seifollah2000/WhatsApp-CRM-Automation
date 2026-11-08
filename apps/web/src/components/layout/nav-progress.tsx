'use client';

import * as React from 'react';
import { usePathname } from 'next/navigation';

/**
 * A hairline loading beam that runs whenever the route changes. It gives the
 * product a sense of velocity without blocking the new page.
 */
export function NavProgress() {
  const pathname = usePathname();
  const [visible, setVisible] = React.useState(false);

  React.useEffect(() => {
    setVisible(true);
    const timeout = window.setTimeout(() => setVisible(false), 450);
    return () => window.clearTimeout(timeout);
  }, [pathname]);

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-px overflow-hidden">
      <div
        className={`h-full bg-gradient-to-r from-transparent via-gold to-transparent transition-opacity duration-300 ${
          visible ? 'opacity-100' : 'opacity-0'
        }`}
        style={{ width: visible ? '100%' : '0%' }}
      />
    </div>
  );
}
