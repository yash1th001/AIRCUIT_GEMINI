import { useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import ResumeChat from "@/components/ResumeChat";
import PageLayout from "./PageLayout";
import { getAnalysisSession } from "@/lib/analysisSession";
import { useProfile } from "@/hooks/use-profile";

const Assistant = () => {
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
            <p className="text-sm font-medium text-primary">Resume workspace</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight md:text-4xl">Ask about your resume</h1>
            <p className="mt-3 max-w-2xl leading-7 text-muted-foreground">
              Get specific explanations and wording suggestions using the resume and analysis currently in your workspace.
            </p>
            <Link className="mt-4 inline-block text-sm text-primary hover:underline" to="/results">Back to results</Link>
          </div>
          <div className="mx-auto max-w-3xl">
            <ResumeChat
              resumeText={session.resumeText}
              jobDescription={session.jobDescription}
              analysisResults={session.results}
              geminiApiKey={geminiApiKey}
              pageMode
            />
          </div>
        </div>
      </section>
    </PageLayout>
  );
};

export default Assistant;
