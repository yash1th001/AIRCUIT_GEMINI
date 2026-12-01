import {
  ArrowRight,
  BarChart3,
  Check,
  CheckCircle2,
  FileSearch,
  FileText,
  Gauge,
  LineChart,
  ShieldCheck,
  Sparkles,
  Target,
  WandSparkles,
} from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "./ui/button";

const proofPoints = [
  "ATS-friendly feedback",
  "Role-specific insights",
  "Actionable edits",
];

const workflow = [
  {
    number: "01",
    icon: FileText,
    title: "Add your resume",
    description: "Upload your resume in seconds. AIcruit keeps the review focused on the story you want to tell.",
  },
  {
    number: "02",
    icon: Target,
    title: "Choose your target",
    description: "Paste a job description or pick a role so every recommendation is relevant to your next move.",
  },
  {
    number: "03",
    icon: LineChart,
    title: "Make the right edits",
    description: "Get a clear score, prioritized fixes, and language you can confidently bring into your resume.",
  },
];

const features = [
  {
    icon: Gauge,
    title: "See what is holding you back",
    description: "A focused scorecard surfaces readability, impact, and alignment gaps without burying you in jargon.",
  },
  {
    icon: WandSparkles,
    title: "Turn feedback into momentum",
    description: "Move from broad advice to specific, high-value edits with practical examples for your target role.",
  },
  {
    icon: ShieldCheck,
    title: "Keep your voice intact",
    description: "AIcruit guides your edits instead of rewriting your career into a generic template.",
  },
];

const HeroSection = () => {
  return (
    <div className="overflow-hidden">
      <section
        aria-labelledby="hero-heading"
        className="relative border-b border-border bg-background py-16 sm:py-20 lg:py-28"
      >
        <div className="absolute inset-0 -z-0 bg-[radial-gradient(circle_at_75%_15%,hsl(var(--primary)/0.12),transparent_34%),radial-gradient(circle_at_10%_80%,hsl(var(--accent)/0.08),transparent_28%)]" />
        <div className="container relative z-10 mx-auto px-4 sm:px-6">
          <div className="grid items-center gap-14 lg:grid-cols-[minmax(0,0.92fr)_minmax(480px,1.08fr)] lg:gap-16">
            <div className="max-w-2xl">
              <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/5 px-3.5 py-2 text-sm font-medium text-primary">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>Your next opportunity starts here</span>
              </div>
              <h1
                id="hero-heading"
                className="font-display text-4xl font-semibold leading-[1.08] tracking-tight text-foreground sm:text-5xl lg:text-[4.25rem]"
              >
                A better resume is closer than you think.
              </h1>
              <p className="mt-6 max-w-xl text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8">
                AIcruit gives you a clear read on what your resume says, how it matches your target role, and which edits will make the biggest difference.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Button variant="hero" size="xl" asChild className="group">
                  <Link to="/analyze">
                    Analyze my resume
                    <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-1" aria-hidden="true" />
                  </Link>
                </Button>
                <Button variant="outline" size="xl" asChild>
                  <Link to="/guide">Explore the resume guide</Link>
                </Button>
              </div>
              <div className="mt-6 flex items-center gap-2 text-sm text-muted-foreground">
                <CheckCircle2 className="h-4 w-4 text-accent" aria-hidden="true" />
                <span>Start with one resume review. Leave with a sharper plan.</span>
              </div>
            </div>

            <div className="relative mx-auto w-full max-w-2xl lg:mx-0" aria-label="Sample AIcruit resume analysis dashboard" role="img">
              <div className="absolute -inset-4 rounded-[2rem] bg-primary/10 blur-2xl" aria-hidden="true" />
              <div className="relative overflow-hidden rounded-2xl border border-border bg-card shadow-elevated">
                <div className="flex items-center justify-between border-b border-border px-4 py-3 sm:px-6">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-8 w-8 items-center justify-center rounded-md bg-primary/10 text-primary">
                      <FileSearch className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-foreground">Resume analysis</p>
                      <p className="text-xs text-muted-foreground">Product Designer · Sample review</p>
                    </div>
                  </div>
                  <span className="hidden rounded-full bg-accent/10 px-2.5 py-1 text-xs font-medium text-accent sm:inline-flex">Updated just now</span>
                </div>

                <div className="grid gap-5 p-4 sm:grid-cols-[132px_1fr] sm:p-6">
                  <div className="flex flex-row items-center gap-4 rounded-xl border border-border bg-background p-4 sm:flex-col sm:justify-center sm:gap-2 sm:p-5 sm:text-center">
                    <div className="relative flex h-20 w-20 shrink-0 items-center justify-center rounded-full border-[7px] border-primary/15 sm:h-24 sm:w-24">
                      <div className="absolute inset-[-7px] rounded-full border-[7px] border-transparent border-l-primary border-t-primary rotate-[28deg]" aria-hidden="true" />
                      <span className="font-display text-3xl font-semibold text-foreground">86</span>
                    </div>
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Overall score</p>
                      <p className="mt-1 text-sm font-medium text-accent">Strong foundation</p>
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-semibold text-foreground">Your resume at a glance</p>
                        <p className="mt-1 text-xs text-muted-foreground">Three signals to improve first</p>
                      </div>
                      <BarChart3 className="h-5 w-5 text-primary" aria-hidden="true" />
                    </div>
                    <div className="space-y-3">
                      {[
                        { label: "Role alignment", value: "92%", width: "w-[92%]", tone: "bg-accent" },
                        { label: "ATS readability", value: "88%", width: "w-[88%]", tone: "bg-primary" },
                        { label: "Impact & clarity", value: "76%", width: "w-[76%]", tone: "bg-score-average" },
                      ].map((item) => (
                        <div key={item.label}>
                          <div className="mb-1.5 flex items-center justify-between text-xs">
                            <span className="font-medium text-muted-foreground">{item.label}</span>
                            <span className="font-semibold text-foreground">{item.value}</span>
                          </div>
                          <div className="h-2 overflow-hidden rounded-full bg-muted">
                            <div className={`h-full rounded-full ${item.width} ${item.tone}`} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="border-t border-border bg-muted/30 px-4 py-4 sm:px-6">
                  <div className="mb-3 flex items-center justify-between">
                    <p className="text-sm font-semibold text-foreground">Recommended next edits</p>
                    <span className="text-xs font-medium text-primary">View all 6</span>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {["Lead with measurable outcomes", "Clarify your product scope", "Add skills from the role"].map((edit) => (
                      <div key={edit} className="flex items-start gap-2 rounded-lg border border-border bg-card p-2.5 text-xs leading-4 text-muted-foreground">
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
                        <span>{edit}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              <div className="absolute -bottom-5 -left-5 hidden items-center gap-2 rounded-xl border border-border bg-card px-3 py-2.5 shadow-elevated sm:flex">
                <div className="flex h-7 w-7 items-center justify-center rounded-full bg-accent/10 text-accent">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-[11px] font-semibold text-foreground">High-impact edit found</p>
                  <p className="text-[10px] text-muted-foreground">Ready for your review</p>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-20 border-y border-border py-5 sm:mt-24">
            <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
              <p className="text-sm font-medium text-muted-foreground">Built for the details that move a job search forward</p>
              <div className="flex flex-wrap gap-x-6 gap-y-3">
                {proofPoints.map((point) => (
                  <div key={point} className="flex items-center gap-2 text-sm font-medium text-foreground">
                    <CheckCircle2 className="h-4 w-4 text-accent" aria-hidden="true" />
                    {point}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="workflow-heading" className="bg-card py-20 sm:py-24">
        <div className="container mx-auto px-4 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-sm font-semibold uppercase tracking-[0.16em] text-primary">A clearer way forward</p>
            <h2 id="workflow-heading" className="mt-3 font-display text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">From uncertain to ready in three focused steps.</h2>
            <p className="mt-4 text-base leading-7 text-muted-foreground">Skip the guesswork. AIcruit turns a blank review into a practical checklist you can use right away.</p>
          </div>
          <div className="mt-14 grid gap-8 md:grid-cols-3 md:gap-6">
            {workflow.map((step) => (
              <article key={step.number} className="relative rounded-2xl border border-border bg-background p-6 shadow-card">
                <div className="flex items-center justify-between">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <step.icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <span className="font-display text-sm font-semibold text-muted-foreground/60">{step.number}</span>
                </div>
                <h3 className="mt-6 text-lg font-semibold text-foreground">{step.title}</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{step.description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section aria-labelledby="features-heading" className="border-y border-border bg-muted/30 py-20 sm:py-24">
        <div className="container mx-auto px-4 sm:px-6">
          <div className="grid gap-12 lg:grid-cols-[0.8fr_1.2fr] lg:items-end">
            <div className="max-w-xl">
              <p className="text-sm font-semibold uppercase tracking-[0.16em] text-primary">More signal, less noise</p>
              <h2 id="features-heading" className="mt-3 font-display text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">The kind of feedback you can actually use.</h2>
              <p className="mt-4 text-base leading-7 text-muted-foreground">Every recommendation is designed to help you make a confident decision about what to change, keep, or explain better.</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              {features.map((feature) => (
                <article key={feature.title} className="rounded-2xl border border-border bg-card p-5 shadow-card">
                  <feature.icon className="h-6 w-6 text-primary" aria-hidden="true" />
                  <h3 className="mt-5 text-base font-semibold leading-6 text-foreground">{feature.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">{feature.description}</p>
                </article>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="cta-heading" className="relative overflow-hidden bg-secondary py-20 sm:py-24">
        <div className="absolute right-0 top-0 h-72 w-72 translate-x-1/3 -translate-y-1/3 rounded-full bg-primary/20 blur-3xl" aria-hidden="true" />
        <div className="container relative mx-auto px-4 text-center sm:px-6">
          <div className="mx-auto max-w-2xl">
            <p className="text-sm font-semibold uppercase tracking-[0.16em] text-primary-foreground/70">Your next draft starts here</p>
            <h2 id="cta-heading" className="mt-3 font-display text-3xl font-semibold tracking-tight text-secondary-foreground sm:text-4xl">Give your resume the clarity it deserves.</h2>
            <p className="mx-auto mt-4 max-w-xl text-base leading-7 text-secondary-foreground/70">Get a sharper read on your resume and a focused list of improvements for the role you want next.</p>
            <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
              <Button variant="hero" size="xl" asChild className="bg-primary hover:bg-primary/90">
                <Link to="/analyze">
                  Start my analysis
                  <ArrowRight className="h-5 w-5" aria-hidden="true" />
                </Link>
              </Button>
              <Button variant="outline" size="xl" asChild className="border-secondary-foreground/20 bg-transparent text-secondary-foreground hover:bg-secondary-foreground/10 hover:text-secondary-foreground">
                <Link to="/guide">Read the guide first</Link>
              </Button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

export default HeroSection;
