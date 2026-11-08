import Link from 'next/link';
import {
  ArrowRight,
  BadgeCheck,
  BarChart3,
  Check,
  CircleDot,
  FileText,
  Inbox,
  Layers,
  Lock,
  MessageSquare,
  Send,
  Sparkles,
  Workflow,
  Zap,
} from 'lucide-react';
import { Brand } from '@/components/layout/brand';
import { ThemeToggle } from '@/components/layout/theme-toggle';
import { Button } from '@/components/ui/button';

const capabilities = [
  {
    icon: Inbox,
    title: 'A shared inbox with taste',
    copy: 'Assignment, priorities, labels and internal notes — arranged so your team always knows who is holding the conversation.',
    span: 'lg:col-span-2',
  },
  {
    icon: Send,
    title: 'Campaigns that behave',
    copy: 'Meta-approved templates, precise consent audiences and per-recipient delivery truth.',
  },
  {
    icon: Workflow,
    title: 'Automation, drawn',
    copy: 'Triggers, keyword branches, business hours and gentle follow-ups on a visual canvas.',
  },
  {
    icon: BarChart3,
    title: 'Numbers worth reading',
    copy: 'Response times, resolution, campaign outcomes and agent performance — no vanity metrics.',
    span: 'lg:col-span-2',
  },
];

const principles = [
  {
    number: '01',
    title: 'Official by construction',
    copy: 'Built exclusively on the Meta WhatsApp Business Cloud API. No grey-area bridges, no fragile hacks.',
  },
  {
    number: '02',
    title: 'Tenant isolation as a promise',
    copy: 'Every query, file and socket is scoped to your workspace. Your data never crosses a boundary.',
  },
  {
    number: '03',
    title: 'Human where it matters',
    copy: 'Automation handles the repetitive. Your team keeps the nuance, the tone and the relationship.',
  },
];

const metrics = [
  { value: '2.4M+', label: 'Messages orchestrated' },
  { value: '99.98%', label: 'Platform uptime' },
  { value: '< 14m', label: 'Median first reply' },
  { value: '31', label: 'Permission boundaries' },
];

export default function LandingPage() {
  return (
    <div className="relative min-h-screen overflow-hidden bg-background">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[900px] luxe-grid opacity-60" />
      <div className="pointer-events-none absolute -top-52 left-1/2 h-[640px] w-[900px] -translate-x-1/2 rounded-full bg-primary/12 blur-[150px]" />
      <div className="pointer-events-none absolute right-[-10%] top-40 h-[420px] w-[420px] animate-float rounded-full bg-gold/10 blur-[130px]" />

      <header className="relative z-30 mx-auto flex w-full max-w-[1320px] items-center justify-between px-6 py-5 lg:px-10">
        <Brand href="/" />
        <nav className="hidden items-center gap-8 text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground md:flex">
          <a href="#capabilities" className="transition hover:text-foreground">
            Capabilities
          </a>
          <a href="#craft" className="transition hover:text-foreground">
            The craft
          </a>
          <a href="#security" className="transition hover:text-foreground">
            Security
          </a>
          <a href="#pricing" className="transition hover:text-foreground">
            Pricing
          </a>
        </nav>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
            <Link href="/login">Sign in</Link>
          </Button>
          <Button asChild size="sm" className="gap-1.5">
            <Link href="/register">
              Start free
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </div>
      </header>

      <main className="relative z-10">
        <section className="mx-auto grid w-full max-w-[1320px] items-center gap-14 px-6 pb-20 pt-12 lg:grid-cols-[1.02fr_0.98fr] lg:px-10 lg:pb-28 lg:pt-20">
          <div className="animate-fade-up">
            <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.34em] text-gold">
              <span className="h-px w-8 bg-gold/60" />
              WhatsApp, reimagined
            </p>
            <h1 className="mt-6 font-display text-[3.4rem] font-light leading-[0.98] tracking-[-0.03em] text-foreground sm:text-[4.4rem] lg:text-[5rem]">
              The quiet
              <br />
              luxury of a
              <br />
              <span className="italic text-gradient-gold">perfect reply.</span>
            </h1>
            <p className="mt-7 max-w-lg text-[15px] leading-relaxed text-muted-foreground">
              Noir is an editorial-grade WhatsApp CRM for teams who treat service as craft. A shared
              inbox, campaigns and automation — in one considered workspace.
            </p>

            <div className="mt-9 flex flex-col gap-3 sm:flex-row">
              <Button asChild size="lg" className="group h-12 gap-2 px-7">
                <Link href="/register">
                  Create your workspace
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </Link>
              </Button>
              <Button asChild variant="outline" size="lg" className="h-12 px-7">
                <Link href="/login">Enter existing studio</Link>
              </Button>
            </div>

            <div className="mt-9 flex flex-wrap items-center gap-x-6 gap-y-2 text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <BadgeCheck className="h-3.5 w-3.5 text-primary" />
                Meta Cloud API
              </span>
              <span className="flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5 text-primary" />
                Self-hosted
              </span>
              <span className="flex items-center gap-1.5">
                <Layers className="h-3.5 w-3.5 text-primary" />
                Multi-tenant
              </span>
            </div>
          </div>

          <div className="relative animate-fade-up animate-delay-2">
            <div className="absolute -inset-6 rounded-[2.4rem] bg-gradient-to-br from-primary/20 via-transparent to-gold/20 blur-2xl" />
            <div className="relative overflow-hidden rounded-[2rem] border border-border/80 bg-card/90 shadow-[0_50px_120px_-40px_hsl(var(--shadow)/0.8)] backdrop-blur-xl">
              <div className="flex items-center justify-between border-b border-border/70 px-5 py-4">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/15 text-primary">
                    <MessageSquare className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold">Atelier Concierge</p>
                    <p className="flex items-center gap-1 text-[10px] text-muted-foreground">
                      <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                      Online · usually replies in 2 min
                    </p>
                  </div>
                </div>
                <CircleDot className="h-4 w-4 text-gold" />
              </div>

              <div className="space-y-3 px-5 py-6">
                <div className="max-w-[78%] rounded-2xl rounded-tl-md border border-border/70 bg-muted/50 px-4 py-3 text-[13px] leading-relaxed text-foreground">
                  Good evening — I&apos;ve been eyeing the walnut writing desk. Is it available for
                  delivery before Friday?
                  <span className="mt-1.5 block text-right text-[9px] uppercase tracking-wider text-muted-foreground">
                    19:42
                  </span>
                </div>
                <div className="ml-auto max-w-[82%] rounded-2xl rounded-tr-md bg-primary px-4 py-3 text-[13px] leading-relaxed text-primary-foreground shadow-[0_18px_40px_-20px_hsl(var(--primary)/0.9)]">
                  It is. We can arrange white-glove delivery for Thursday evening — would 6pm suit?
                  <span className="mt-1.5 flex items-center justify-end gap-1 text-[9px] uppercase tracking-wider text-primary-foreground/70">
                    19:43 <Check className="h-3 w-3" />
                  </span>
                </div>
                <div className="flex items-center gap-2 rounded-xl border border-gold/25 bg-gold/[0.06] px-3 py-2 text-[10px] text-muted-foreground">
                  <Sparkles className="h-3.5 w-3.5 text-gold" />
                  Automatically tagged <span className="font-semibold text-foreground">VIP · Desk</span>
                  and assigned to Maya
                </div>
              </div>

              <div className="grid grid-cols-3 border-t border-border/70">
                {[
                  { label: 'Response', value: '48s' },
                  { label: 'Sentiment', value: 'Warm' },
                  { label: 'Order', value: '€2,480' },
                ].map((item) => (
                  <div key={item.label} className="border-r border-border/60 px-4 py-3 last:border-r-0">
                    <p className="text-[9px] uppercase tracking-[0.16em] text-muted-foreground">
                      {item.label}
                    </p>
                    <p className="mt-0.5 font-display text-lg text-foreground">{item.value}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="absolute -bottom-6 -left-5 hidden rounded-2xl border border-border/80 bg-card/95 p-4 shadow-xl backdrop-blur-lg sm:block">
              <p className="text-[9px] uppercase tracking-[0.18em] text-muted-foreground">
                Delivery rate
              </p>
              <p className="mt-1 font-display text-2xl text-foreground">98.6%</p>
              <div className="mt-2 h-1 w-28 overflow-hidden rounded-full bg-muted">
                <div className="h-full w-[98%] rounded-full bg-gradient-to-r from-primary to-gold" />
              </div>
            </div>
          </div>
        </section>

        <section className="border-y border-border/60 bg-card/30">
          <div className="mx-auto grid w-full max-w-[1320px] grid-cols-2 gap-px bg-border/60 px-0 lg:grid-cols-4">
            {metrics.map((metric) => (
              <div key={metric.label} className="bg-background px-8 py-8 text-center">
                <p className="font-display text-3xl font-light tracking-tight text-foreground">
                  {metric.value}
                </p>
                <p className="mt-1 text-[9px] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
                  {metric.label}
                </p>
              </div>
            ))}
          </div>
        </section>

        <section id="capabilities" className="mx-auto w-full max-w-[1320px] px-6 py-24 lg:px-10">
          <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.3em] text-gold">
                <span className="h-px w-8 bg-gold/60" />
                The collection
              </p>
              <h2 className="mt-4 max-w-2xl font-display text-4xl font-light leading-tight tracking-tight md:text-5xl">
                Everything essential. <span className="italic text-muted-foreground">Nothing loud.</span>
              </h2>
            </div>
            <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">
              Six disciplines, one surface. Each built to be lived in daily rather than demoed once.
            </p>
          </div>

          <div className="mt-12 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {capabilities.map((capability) => (
              <article
                key={capability.title}
                className={`group relative overflow-hidden rounded-2xl border border-border/80 bg-card p-7 transition-all duration-300 hover:-translate-y-1 hover:border-primary/25 hover:shadow-[0_30px_70px_-40px_hsl(var(--shadow)/0.7)] ${capability.span ?? ''}`}
              >
                <div className="absolute -right-10 -top-12 h-32 w-32 rounded-full bg-primary/5 blur-2xl transition group-hover:bg-primary/10" />
                <div className="relative flex h-11 w-11 items-center justify-center rounded-xl border border-border/80 bg-muted/40 text-primary">
                  <capability.icon className="h-5 w-5" strokeWidth={1.6} />
                </div>
                <h3 className="relative mt-5 font-display text-xl text-foreground">{capability.title}</h3>
                <p className="relative mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
                  {capability.copy}
                </p>
              </article>
            ))}
            <article className="relative flex flex-col justify-between overflow-hidden rounded-2xl border border-gold/25 bg-gradient-to-br from-gold/[0.08] via-card to-card p-7">
              <div>
                <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-gold/30 bg-gold/10 text-gold">
                  <Zap className="h-5 w-5" strokeWidth={1.6} />
                </div>
                <h3 className="mt-5 font-display text-xl text-foreground">Ready in an evening</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  Create a workspace, connect a number, invite the team. The rest is muscle memory.
                </p>
              </div>
              <Link
                href="/register"
                className="mt-6 inline-flex items-center gap-1.5 text-xs font-semibold text-gold hover:underline"
              >
                Begin the setup <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </article>
          </div>
        </section>

        <section id="craft" className="relative border-y border-border/60 bg-card/20">
          <div className="mx-auto grid w-full max-w-[1320px] gap-14 px-6 py-24 lg:grid-cols-[0.9fr_1.1fr] lg:px-10">
            <div className="lg:sticky lg:top-24 lg:self-start">
              <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.3em] text-gold">
                <span className="h-px w-8 bg-gold/60" />
                The craft
              </p>
              <h2 className="mt-4 font-display text-4xl font-light leading-tight tracking-tight md:text-5xl">
                Software with <span className="italic text-gradient-gold">manners.</span>
              </h2>
              <p className="mt-5 max-w-md text-sm leading-relaxed text-muted-foreground">
                Three convictions shape every screen: official APIs, absolute tenant privacy, and a
                deep respect for the person on the other end of the message.
              </p>
              <div className="mt-8 flex items-center gap-3 rounded-xl border border-border/70 bg-background/60 p-4">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <FileText className="h-4 w-4" />
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Every action is audited. Every permission is explicit.
                </p>
              </div>
            </div>

            <div className="space-y-4">
              {principles.map((principle) => (
                <div
                  key={principle.number}
                  className="group grid gap-4 rounded-2xl border border-border/80 bg-background/60 p-7 transition hover:border-primary/25 sm:grid-cols-[auto_1fr]"
                >
                  <span className="font-display text-3xl font-light text-gold/70">
                    {principle.number}
                  </span>
                  <div>
                    <h3 className="font-display text-xl text-foreground">{principle.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                      {principle.copy}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="security" className="mx-auto w-full max-w-[1320px] px-6 py-24 lg:px-10">
          <div className="relative overflow-hidden rounded-[2rem] border border-border/80 bg-gradient-to-br from-card via-card to-muted/30 p-8 md:p-14">
            <div className="absolute -right-24 -top-24 h-72 w-72 rounded-full bg-primary/10 blur-[100px]" />
            <div className="absolute -bottom-24 -left-24 h-72 w-72 rounded-full bg-gold/10 blur-[100px]" />
            <div className="relative grid gap-12 lg:grid-cols-2">
              <div>
                <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.3em] text-gold">
                  <span className="h-px w-8 bg-gold/60" />
                  Security & sovereignty
                </p>
                <h2 className="mt-4 font-display text-4xl font-light leading-tight tracking-tight">
                  Your data stays <span className="italic text-gradient-gold">yours.</span>
                </h2>
                <p className="mt-4 max-w-md text-sm leading-relaxed text-muted-foreground">
                  Self-host the entire stack. Postgres, Redis, S3-compatible storage and the API live
                  inside your perimeter — with row-level tenant scoping baked in.
                </p>
                <Button asChild className="mt-7 h-11 gap-2">
                  <Link href="/register">
                    Start a private workspace
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {[
                  'Row-level tenant isolation',
                  'Argon2id password hashing',
                  'HttpOnly rotating refresh tokens',
                  'CSRF double-submit protection',
                  'Per-route rate limiting',
                  'Granular role permissions',
                  'Encrypted provider credentials',
                  'Immutable audit trail',
                ].map((item) => (
                  <div
                    key={item}
                    className="flex items-start gap-2.5 rounded-xl border border-border/60 bg-background/50 p-3.5"
                  >
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                    <span className="text-xs leading-relaxed text-muted-foreground">{item}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section id="pricing" className="mx-auto w-full max-w-[1320px] px-6 pb-24 lg:px-10">
          <div className="relative overflow-hidden rounded-[2rem] border border-gold/25 bg-[#07110e] px-8 py-16 text-center md:px-16">
            <div className="absolute inset-0 opacity-30 luxe-grid" />
            <div className="absolute inset-x-1/4 -top-24 h-56 rounded-full bg-primary/25 blur-[100px]" />
            <div className="relative mx-auto max-w-2xl">
              <p className="text-[10px] font-semibold uppercase tracking-[0.36em] text-[#d8b774]">
                One audacious price
              </p>
              <h2 className="mt-5 font-display text-4xl font-light leading-tight tracking-tight text-[#f4efe4] md:text-6xl">
                Beautifully <span className="italic text-[#d8b774]">free</span> to begin.
              </h2>
              <p className="mx-auto mt-5 max-w-lg text-sm leading-relaxed text-[#a9b8b2]">
                Self-host it, own it, shape it. No per-seat theatre. Your workspace, your rules, your
                conversations.
              </p>
              <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <Button asChild size="lg" className="h-12 bg-[#d8b774] px-7 text-[#07110e] hover:bg-[#e4c98c]">
                  <Link href="/register">
                    Create your workspace
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
                <Button
                  asChild
                  variant="outline"
                  size="lg"
                  className="h-12 border-white/20 bg-white/5 px-7 text-[#f4efe4] hover:bg-white/10 hover:text-[#f4efe4]"
                >
                  <Link href="/login">Sign in</Link>
                </Button>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="relative border-t border-border/60">
        <div className="mx-auto flex w-full max-w-[1320px] flex-col gap-6 px-6 py-10 md:flex-row md:items-center md:justify-between lg:px-10">
          <div className="flex items-center gap-4">
            <Brand href="/" />
            <span className="hidden text-[10px] uppercase tracking-[0.2em] text-muted-foreground md:inline">
              Made for considered teams
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            <Link href="/login" className="hover:text-foreground">
              Sign in
            </Link>
            <Link href="/register" className="hover:text-foreground">
              Start free
            </Link>
            <a href="#security" className="hover:text-foreground">
              Security
            </a>
            <span>© {new Date().getFullYear()} Noir CRM</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
