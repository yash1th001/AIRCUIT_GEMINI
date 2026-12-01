import { useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import BiasAuditSection from "@/components/BiasAuditSection";
import PageLayout from "./PageLayout";
import { getAnalysisSession } from "@/lib/analysisSession";
import { useProfile } from "@/hooks/use-profile";

const Audit = () => {
  const navigate = useNavigate();
  const session = getAnalysisSession();
  const { geminiApiKey } = useProfile();

  useEffect(() => {
    if (!session) navigate("/analyze", { replace: true });
  }, [navigate, session]);

  if (!session) return null;

  return (
    <PageLayout>
      <section className="py-12 lg:py-16">
        <div className="container mx-auto px-4">
          <div className="mx-auto mb-8 max-w-3xl">
            <p className="text-sm font-medium text-primary">AI review tool</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight md:text-4xl">Run a bias audit</h1>
            <p className="mt-3 max-w-2xl leading-7 text-muted-foreground">
              Compare the AI's response across controlled name variants. This is a diagnostic signal, not a guarantee of fairness.
            </p>
            <Link className="mt-4 inline-block text-sm text-primary hover:underline" to="/results">Back to results</Link>
          </div>
          <div className="mx-auto max-w-5xl">
            {session.results.mode === "ai_analyse" ? (
              <BiasAuditSection
                resumeText={session.resumeText}
                jobDescription={session.jobDescription}
                geminiApiKey={geminiApiKey}
              />
            ) : (
              <div className="rounded-lg border border-border bg-card p-6 text-sm text-muted-foreground">
                Run an AI analysis first to use the bias audit.
              </div>
            )}
          </div>
        </div>
      </section>
    </PageLayout>
  );
};

export default Audit;
