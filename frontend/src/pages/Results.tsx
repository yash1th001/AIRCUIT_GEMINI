import { useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import ResultsSection from "@/components/ResultsSection";
import PageLayout from "./PageLayout";
import { getAnalysisSession, clearAnalysisSession } from "@/lib/analysisSession";

const Results = () => {
  const navigate = useNavigate();
  const session = getAnalysisSession();

  useEffect(() => {
    if (!session) navigate("/analyze", { replace: true });
  }, [navigate, session]);

  if (!session) return null;

  return (
    <PageLayout>
      <section className="py-12 lg:py-16">
        <div className="container mx-auto px-4">
          <div className="max-w-6xl mx-auto mb-8 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-primary">Step 2 of 3</p>
              <h1 className="font-display text-3xl md:text-4xl font-bold text-foreground">Your analysis results</h1>
              <p className="text-muted-foreground mt-2">Review your scores and the highest-impact improvements.</p>
            </div>
            <Link className="text-sm text-primary hover:underline" to="/analyze">Start a new analysis</Link>
             <div className="flex flex-wrap gap-4">
               <Link className="text-sm text-primary hover:underline" to="/assistant">Ask the assistant</Link>
               <Link className="text-sm text-primary hover:underline" to="/audit">Bias audit</Link>
               <Link className="text-sm text-primary hover:underline" to="/tailor">Tailor and export</Link>
             </div>
          </div>
          <ResultsSection
            results={session.results}
            resumeText={session.resumeText}
            jobDescription={session.jobDescription}
            onReset={() => { clearAnalysisSession(); navigate("/analyze"); }}
          />
        </div>
      </section>
    </PageLayout>
  );
};

export default Results;
