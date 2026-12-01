import { useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import TailoredResumeSection from "@/components/TailoredResumeSection";
import PageLayout from "./PageLayout";
import { getAnalysisSession } from "@/lib/analysisSession";
import { useProfile } from "@/hooks/use-profile";

const Tailor = () => {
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
          <div className="max-w-6xl mx-auto mb-8 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-primary">Step 3 of 3</p>
              <h1 className="font-display text-3xl md:text-4xl font-bold text-foreground">Tailor and export</h1>
              <p className="text-muted-foreground mt-2">Align your resume to the role, edit the preview, and export it.</p>
            </div>
            <Link className="text-sm text-primary hover:underline" to="/results">Back to results</Link>
          </div>
          <div className="max-w-6xl mx-auto">
            <TailoredResumeSection
              resumeText={session.resumeText}
              jobDescription={session.jobDescription}
              results={session.results}
              geminiApiKey={geminiApiKey}
            />
          </div>
        </div>
      </section>
    </PageLayout>
  );
};

export default Tailor;
