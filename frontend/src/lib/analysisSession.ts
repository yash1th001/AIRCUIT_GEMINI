import type { AnalysisResult } from "@/components/AnalyzerSection";

export interface AnalysisSession {
  results: AnalysisResult;
  resumeText: string;
  jobDescription: string;
}

const SESSION_KEY = "aicruit_active_analysis";

export const saveAnalysisSession = (session: AnalysisSession) => {
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
};

export const getAnalysisSession = (): AnalysisSession | null => {
  try {
    const value = sessionStorage.getItem(SESSION_KEY);
    return value ? (JSON.parse(value) as AnalysisSession) : null;
  } catch {
    return null;
  }
};

export const clearAnalysisSession = () => sessionStorage.removeItem(SESSION_KEY);
