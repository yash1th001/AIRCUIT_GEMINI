import { ArrowRight, Check, FileSearch, History, UserRound } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "./ui/button";
import { Card } from "./ui/card";

const LoginPrompt = () => {
  return (
    <>
      <Card className="mx-auto max-w-4xl overflow-hidden border-border bg-card shadow-card">
        <div className="grid md:grid-cols-[1.1fr_0.9fr]">
          <div className="p-7 sm:p-10">
            <div className="mb-8 flex h-11 w-11 items-center justify-center rounded-lg border border-primary/20 bg-primary/10 text-primary">
              <FileSearch className="h-5 w-5" />
            </div>

            <p className="text-sm font-semibold uppercase tracking-[0.16em] text-primary">Resume workspace</p>
            <h3 className="mt-3 font-display text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
              Pick up where your next opportunity begins.
            </h3>
            <p className="mt-4 max-w-xl text-base leading-7 text-muted-foreground">
              Sign in to review your resume, save your results, and keep every version of your job search in one place.
            </p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Button asChild
                variant="default"
                size="lg"
                className="group"
              >
                <Link to="/auth">Sign in<ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" /></Link>
              </Button>

              <Button asChild
                variant="outline"
                size="lg"
              >
                <Link to="/auth#signup">Create free account</Link>
              </Button>
            </div>

            <p className="mt-4 text-xs text-muted-foreground">No credit card required. Your resume stays yours.</p>
          </div>

          <div className="border-t border-border bg-muted/35 p-7 md:border-l md:border-t-0 sm:p-10">
            <p className="text-sm font-semibold text-foreground">Inside your workspace</p>
            <div className="mt-6 divide-y divide-border">
              {[
                {
                  icon: FileSearch,
                  title: "A focused resume review",
                  description: "See the strongest parts and the gaps worth fixing first.",
                },
                {
                  icon: History,
                  title: "A record of your progress",
                  description: "Compare versions as your resume gets sharper.",
                },
                {
                  icon: UserRound,
                  title: "Feedback that stays relevant",
                  description: "Keep recommendations tied to the roles you want.",
                },
              ].map((item) => (
                <div key={item.title} className="flex gap-3 py-4 first:pt-0 last:pb-0">
                  <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-card text-primary shadow-sm">
                    <item.icon className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-foreground">{item.title}</p>
                    <p className="mt-1 text-sm leading-5 text-muted-foreground">{item.description}</p>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-7 flex items-center gap-2 border-t border-border pt-5 text-xs font-medium text-muted-foreground">
              <Check className="h-3.5 w-3.5 text-accent" />
              <span>Start with one review and build from there.</span>
            </div>
          </div>
        </div>
      </Card>

    </>
  );
};

export default LoginPrompt;
