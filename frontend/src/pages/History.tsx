import { useNavigate } from "react-router-dom";
import AnalysisHistory from "@/components/AnalysisHistory";
import PageLayout from "./PageLayout";
import { saveAnalysisSession } from "@/lib/analysisSession";
import type { AnalysisResult } from "@/components/AnalyzerSection";

const History = () => {
  const navigate = useNavigate();
  const handleLoad = (results: AnalysisResult, resumeText: string, jobDescription: string) => {
    saveAnalysisSession({ results, resumeText, jobDescription });
    navigate("/results");
  };

  return (
    <PageLayout>
      <section className="py-12 lg:py-16">
        <div className="container mx-auto px-4">
          <div className="max-w-3xl mx-auto mb-8">
            <p className="text-sm font-medium text-primary">Workspace</p>
            <h1 className="font-display text-3xl md:text-4xl font-bold text-foreground">Analysis history</h1>
            <p className="text-muted-foreground mt-2">Open a saved analysis to review its results or tailor it again.</p>
          </div>
          <div className="max-w-3xl mx-auto"><AnalysisHistory inline onLoadAnalysis={handleLoad} /></div>
        </div>
      </section>
    </PageLayout>
  );
};

export default History;
