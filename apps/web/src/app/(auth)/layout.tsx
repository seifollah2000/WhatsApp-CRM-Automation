import Link from 'next/link';
import { Brand, BrandMark } from '@/components/layout/brand';
import { ThemeToggle } from '@/components/layout/theme-toggle';

const signals = [
  { value: '2.4M', label: 'messages orchestrated' },
  { value: '99.98%', label: 'delivery uptime' },
  { value: '14 min', label: 'average reply time' },
];

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative min-h-screen overflow-hidden bg-background">
      <div className="pointer-events-none absolute inset-0 luxe-grid opacity-50" />
      <div className="pointer-events-none absolute -left-40 top-0 h-[520px] w-[520px] rounded-full bg-primary/12 blur-[130px]" />
      <div className="pointer-events-none absolute -bottom-40 right-0 h-[440px] w-[440px] rounded-full bg-gold/10 blur-[120px]" />

      <div className="relative mx-auto flex min-h-screen w-full max-w-[1500px] flex-col lg:grid lg:grid-cols-[1.05fr_1fr]">
        <div className="flex min-h-screen flex-col px-6 py-7 sm:px-10 lg:px-16">
          <div className="flex items-center justify-between">
            <Brand href="/" />
            <div className="flex items-center gap-1">
              <span className="hidden text-[10px] font-semibold uppercase tracking-[0.24em] text-muted-foreground sm:inline">
                Private workspace
              </span>
              <ThemeToggle />
            </div>
          </div>

          <div className="flex flex-1 items-center py-10">
            <div className="w-full max-w-md animate-fade-up">{children}</div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-5 text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            <span>© {new Date().getFullYear()} Noir CRM</span>
            <div className="flex items-center gap-4">
              <Link href="/#privacy" className="hover:text-foreground">
                Privacy
              </Link>
              <Link href="/#terms" className="hover:text-foreground">
                Terms
              </Link>
              <Link href="/#contact" className="hover:text-foreground">
                Support
              </Link>
            </div>
          </div>
        </div>

        <aside className="relative hidden overflow-hidden border-l border-border/60 lg:block">
          <div className="absolute inset-0 bg-gradient-to-br from-[#07110e] via-[#0a1512] to-[#0d1a16]" />
          <div className="absolute inset-0 opacity-40 luxe-grid" />
          <div className="absolute -right-24 top-1/4 h-80 w-80 animate-float rounded-full bg-primary/30 blur-[110px]" />
          <div className="absolute -left-16 bottom-1/4 h-72 w-72 animate-float rounded-full bg-gold/20 blur-[100px]" />
          <div className="absolute inset-0 opacity-[0.035] noise" />

          <div className="relative flex h-full flex-col justify-between p-12 text-[#f4efe4] xl:p-16">
            <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.32em] text-[#d8b774]">
              <span className="h-px w-8 bg-[#d8b774]/70" />
              The quiet advantage
            </div>

            <div className="space-y-8">
              <blockquote className="max-w-md font-display text-[2.6rem] font-light leading-[1.15] tracking-tight xl:text-[3.1rem]">
                Every conversation, handled with{' '}
                <span className="italic text-[#d8b774]">uncommon care</span>.
              </blockquote>
              <p className="max-w-sm text-sm leading-relaxed text-[#a9b8b2]">
                A WhatsApp workspace built for teams who treat service as craft — shared inbox,
                Meta-approved campaigns and automation that feels human.
              </p>

              <div className="grid max-w-md grid-cols-3 gap-6 border-t border-white/10 pt-7">
                {signals.map((signal) => (
                  <div key={signal.label}>
                    <p className="font-display text-2xl text-[#f4efe4]">{signal.value}</p>
                    <p className="mt-1 text-[9px] uppercase leading-relaxed tracking-[0.16em] text-[#8fa39b]">
                      {signal.label}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4 backdrop-blur-md">
              <div className="flex items-center gap-3">
                <BrandMark size="sm" />
                <div className="flex-1">
                  <p className="text-xs font-semibold text-[#f4efe4]">Meta Cloud API · Official</p>
                  <p className="text-[10px] text-[#8fa39b]">
                    Verified business messaging, fully self-hosted.
                  </p>
                </div>
                <span className="flex h-2 w-2 rounded-full bg-[#7ddc9a]" />
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
