import { useState, useEffect, useRef } from "react";
import { Sparkles, Loader2, Brain, Cpu, Key, CheckCircle } from "lucide-react";
import { Button } from "./ui/button";
import { Label } from "./ui/label";
import FileUpload from "./FileUpload";
import TextInput from "./TextInput";
import LoginPrompt from "./LoginPrompt";
import ApiKeyDialog from "./profile/ApiKeyDialog";
import { toast } from "@/hooks/use-toast";
import { useNavigate } from "react-router-dom";
import { getAnalysisSession, saveAnalysisSession } from "@/lib/analysisSession";

import { useAuth } from "@/hooks/use-auth";
import { useProfile } from "@/hooks/use-profile";
import { extractTextFromPDF, isValidPDFFile } from "@/lib/pdfParser";
import { analyzeResumeLocally } from "@/lib/localResumeAnalyzer";
import { apiFetch, DEFAULT_GEMINI_MODEL } from "@/lib/api";

export interface ScoreBreakdownItem {
  criterionName: string;
  scoreAwarded: number;
  maxPossible: number;
  evidence: string;
}

export interface AnalysisResult {
  atsScore: number;
  jdMatchScore?: number;
  structureScore: number;
  hasJobDescription: boolean;
  suggestions: {
    additions: string[];
    removals: string[];
    improvements: string[];
  };
  structureAnalysis: {
    sections: { name: string; status: "good" | "needs-improvement" | "missing"; feedback?: string }[];
    formatting: string[];
  };
  candidateContext?: {
    name: string;
    currentRole: string;
    yearsExperience: string;
    topSkills: string[];
  };
  keyFindings?: {
    strongMatches: string[];
    criticalGaps: string[];
    quickWins: string[];
  };
  // Research enhancement fields
  analysisId?: string;
  promptVersion?: string;
  mode?: string;
  semanticMatchScore?: number;
  scoreBreakdown?: {
    ats?: ScoreBreakdownItem[];
    jdMatch?: ScoreBreakdownItem[];
    structure?: ScoreBreakdownItem[];
  };
  biasFlag?: string;
  priorityActions?: Array<{ priority: number; action: string; impact: string }>;
}

type AnalysisMode = "normal" | "ai";

const AnalyzerSection = () => {
  const navigate = useNavigate();
  const { user, isLoading: authLoading } = useAuth();
  const { geminiApiKey, hasApiKey, isLoading: profileLoading } = useProfile();
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const activeSession = getAnalysisSession();
  const [resumeText, setResumeText] = useState(activeSession?.resumeText ?? "");
  const [jobDescription, setJobDescription] = useState(activeSession?.jobDescription ?? "");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  
  // Mode selection and API key dialog state
  const [analysisMode, setAnalysisMode] = useState<AnalysisMode>("normal");
  const [showApiKeyDialog, setShowApiKeyDialog] = useState(false);
  const [pendingAnalysis, setPendingAnalysis] = useState(false);
  const handleAnalyzeRef = useRef<() => Promise<void>>(async () => {});

  // When API key is successfully saved and we have pending analysis, trigger it
  useEffect(() => {
    if (pendingAnalysis && hasApiKey) {
      setPendingAnalysis(false);
      void handleAnalyzeRef.current();
    }
  }, [hasApiKey, pendingAnalysis]);

  const handleFileSelect = async (file: File | null) => {
    setResumeFile(file);
    
    if (file && isValidPDFFile(file)) {
      setIsParsing(true);
      try {
        const text = await extractTextFromPDF(file);
        setResumeText(text);
        toast({
          title: "PDF Parsed Successfully",
          description: `Extracted ${text.length} characters from your resume.`,
        });
      } catch (error) {
        console.error("PDF parsing error:", error);
        toast({
          title: "PDF Parsing Failed",
          description: "Could not extract text from PDF. Please paste your resume text manually.",
          variant: "destructive",
        });
      } finally {
        setIsParsing(false);
      }
    }
  };

  const handleAnalyze = async () => {
    if (!resumeFile && !resumeText.trim()) {
      toast({
        title: "Missing Resume",
        description: "Please upload a resume file or paste your resume text.",
        variant: "destructive",
      });
      return;
    }

    // For AI mode, user MUST have an API key configured
    if (analysisMode === "ai" && !hasApiKey) {
      setShowApiKeyDialog(true);
      setPendingAnalysis(true);
      return;
    }

    setIsAnalyzing(true);

    try {
      // Get resume text - either from parsed PDF or manual input
      let finalResumeText = resumeText.trim();
      
      if (!finalResumeText && resumeFile) {
        // If we have a file but no text, try to parse it
        if (isValidPDFFile(resumeFile)) {
          finalResumeText = await extractTextFromPDF(resumeFile);
        } else {
          toast({
            title: "Unsupported File",
            description: "Please upload a PDF file or paste your resume text.",
            variant: "destructive",
          });
          setIsAnalyzing(false);
          return;
        }
      }

      let analysisResult: AnalysisResult;

      if (analysisMode === "normal") {
        // Local TF-IDF based analysis
        analysisResult = analyzeResumeLocally(finalResumeText, jobDescription.trim() || null);
        
        toast({
          title: "Analysis Complete!",
          description: "Your resume has been analyzed locally using keyword matching.",
        });
      } else {
        // AI-powered analysis using Gemini via backend API
        const requestBody: Record<string, string | null> = {
          resumeText: finalResumeText,
          jobDescription: jobDescription.trim() || null,
          mode: "ai_analyse",
          modelName: DEFAULT_GEMINI_MODEL,
        };

        // If user has provided their own Gemini API key, use it
        if (geminiApiKey && geminiApiKey.trim()) {
          requestBody.geminiApiKey = geminiApiKey.trim();
        } else {
          throw new Error("Gemini API key is required for AI analysis.");
        }

        const response = await apiFetch("/analyze-resume", {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(requestBody),
        });

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({ detail: 'Unknown error' }));
          const errorMsg = errorData.detail || errorData.message || 'Failed to analyze resume';
          
          // Parse specific error types for better user feedback
          if (response.status === 401 || errorMsg.includes("INVALID_API_KEY")) {
            throw new Error("Invalid Gemini API key. Please check your key and try again.");
          } else if (response.status === 403 || errorMsg.includes("API_KEY_FORBIDDEN")) {
            throw new Error("API key access denied. Make sure the Generative Language API is enabled in your Google Cloud Console.");
          } else if (response.status === 429 || errorMsg.includes("RATE_LIMITED")) {
            throw new Error("Gemini API rate limit reached. Please wait a few minutes and try again.");
          }
          
          throw new Error(errorMsg);
        }

        analysisResult = await response.json() as AnalysisResult;

        toast({
          title: "Analysis Complete!",
          description: "Your resume has been analyzed with AI. Check out the personalized results below.",
        });
      }

      saveAnalysisSession({
        results: analysisResult,
        resumeText: finalResumeText,
        jobDescription: jobDescription.trim(),
      });

      // Save to database
      if (user) {
        await saveAnalysisToHistory(finalResumeText, analysisResult);
      }
      navigate("/results");

    } catch (error) {
      console.error("Analysis failed:", error);
      toast({
        title: "Analysis Failed",
        description: error instanceof Error ? error.message : "Something went wrong. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsAnalyzing(false);
    }
  };

  handleAnalyzeRef.current = handleAnalyze;

  const saveAnalysisToHistory = async (resumeTextToSave: string, analysisResult: AnalysisResult) => {
    try {
      if (!user) return;
      const storageKey = `aicruit_history_${user.id}`;
      const existing = JSON.parse(localStorage.getItem(storageKey) || "[]");
      const entry = {
        id: Date.now().toString(),
        created_at: new Date().toISOString(),
        resume_text: resumeTextToSave,
        job_description: jobDescription.trim() || null,
        ats_score: analysisResult.atsScore,
        jd_match_score: analysisResult.jdMatchScore ?? null,
        structure_score: analysisResult.structureScore,
        suggestions: analysisResult.suggestions,
        structure_analysis: analysisResult.structureAnalysis,
        candidate_context: analysisResult.candidateContext ?? null,
      };
      // Keep last 10 entries
      const updated = [entry, ...existing].slice(0, 10);
      localStorage.setItem(storageKey, JSON.stringify(updated));
    } catch (error) {
      console.error("Failed to save analysis:", error);
    }
  };

  // Show loading state while checking auth or profile
  if (authLoading || profileLoading) {
    return (
      <section id="analyzer" className="py-16 lg:py-24">
        <div className="container mx-auto px-4 flex justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
        </div>
      </section>
    );
  }

  // Show login prompt if not authenticated
  if (!user) {
    return (
      <section id="analyzer" className="py-16 lg:py-24">
        <div className="container mx-auto px-4">
          <div className="mx-auto mb-12 max-w-3xl border-b border-border pb-8">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.14em] text-primary"><Brain className="h-4 w-4" />Resume analysis</div>
            <h2 className="text-3xl font-semibold tracking-tight md:text-4xl">Resume Analyzer</h2>
            <p className="mt-3 max-w-xl text-base leading-7 text-muted-foreground">Sign in to review your resume, understand what is working, and keep a record of each version.</p>
          </div>
          <LoginPrompt />
        </div>
      </section>
    );
  }

  return (
    <section id="analyzer" className="py-16 lg:py-24">
      <div className="container mx-auto px-4">
        <div className="mx-auto mb-12 max-w-3xl border-b border-border pb-8">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.14em] text-primary"><Brain className="h-4 w-4" />Resume analysis</div>
          <h2 className="text-3xl font-semibold tracking-tight md:text-4xl">Resume Analyzer</h2>
          <p className="mt-3 max-w-2xl text-base leading-7 text-muted-foreground">Upload a PDF or paste the text. Add a job description when you want recommendations tailored to a specific role.</p>
          
        </div>

          <div className="max-w-4xl mx-auto">
            <div className="rounded-lg border border-border bg-card p-6 shadow-card md:p-8">
              
              {/* Mode Selection */}
              <div className="mb-8">
                <Label className="text-sm font-medium mb-3 block">Analysis Mode</Label>
                <div className="grid gap-3 md:grid-cols-2">
                  <button
                    onClick={() => setAnalysisMode("normal")}
                    aria-pressed={analysisMode === "normal"}
                    type="button"
                    className={`rounded-md border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      analysisMode === "normal"
                        ? "border-primary bg-primary/5"
                        : "border-border hover:border-primary/50"
                    }`}
                  >
                    <div className="flex items-center gap-3 mb-2">
                        <div className={`rounded-md p-2 ${analysisMode === "normal" ? "bg-primary/10" : "bg-muted"}`}>
                        <Cpu className={`w-5 h-5 ${analysisMode === "normal" ? "text-primary" : "text-muted-foreground"}`} />
                      </div>
                      <span className="font-semibold">Normal Review</span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Fast, local analysis using TF-IDF keyword matching. No API key required.
                    </p>
                  </button>
                  
                  <button
                    onClick={() => setAnalysisMode("ai")}
                    aria-pressed={analysisMode === "ai"}
                    type="button"
                    className={`rounded-md border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      analysisMode === "ai"
                        ? "border-primary bg-primary/5"
                        : "border-border hover:border-primary/50"
                    }`}
                  >
                    <div className="flex items-center gap-3 mb-2">
                        <div className={`rounded-md p-2 ${analysisMode === "ai" ? "bg-primary/10" : "bg-muted"}`}>
                        <Sparkles className={`w-5 h-5 ${analysisMode === "ai" ? "text-primary" : "text-muted-foreground"}`} />
                      </div>
                      <span className="font-semibold">AI Review</span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Advanced AI analysis using Google Gemini. Requires your own Gemini API key.
                    </p>
                  </button>
                </div>
              </div>

              {/* API Key Status (only shown for AI mode) */}
              {analysisMode === "ai" && (
                <div className="mb-8 p-4 rounded-xl bg-muted/50 border border-border">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Key className="w-4 h-4 text-primary" />
                      <Label className="text-sm font-medium">
                        Gemini API Key (Required)
                      </Label>
                    </div>
                    {hasApiKey ? (
                      <div className="flex items-center gap-1.5 text-sm text-green-600 dark:text-green-400">
                        <CheckCircle className="w-4 h-4" />
                        <span>Configured</span>
                      </div>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setShowApiKeyDialog(true)}
                      >
                        Add Your Key
                      </Button>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground mt-2">
                    {hasApiKey 
                      ? "Your API key is securely stored and will be used for analysis."
                      : "No API key configured. You must add your own Gemini API key to use AI analysis."
                    }
                  </p>
                </div>
              )}

              <div className="grid md:grid-cols-2 gap-6 mb-8">
                <div className="space-y-6">
                  <FileUpload
                    label="Upload Resume (PDF)"
                    onFileSelect={handleFileSelect}
                    file={resumeFile}
                    isLoading={isParsing}
                  />
                  <div className="flex items-center gap-4">
                    <div className="flex-1 h-px bg-border" />
                    <span className="text-xs text-muted-foreground font-medium">OR</span>
                    <div className="flex-1 h-px bg-border" />
                  </div>
                  <TextInput
                    label="Paste Resume Text"
                    placeholder="Paste your resume content here..."
                    value={resumeText}
                    onChange={setResumeText}
                    rows={8}
                  />
                </div>

                <div>
                  <TextInput
                    label="Job Description (Optional)"
                    placeholder="Paste the job description here for JD match analysis..."
                    value={jobDescription}
                    onChange={setJobDescription}
                    rows={16}
                  />
                  <p className="text-xs text-muted-foreground mt-2">
                    Add a job description to get JD match score and tailored suggestions.
                  </p>
                </div>
              </div>

              <div className="flex justify-center">
                <Button
                  variant="default"
                  size="xl"
                  onClick={handleAnalyze}
                  disabled={isAnalyzing}
                  className="min-w-[220px]"
                >
                  {isAnalyzing ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      <span>Analyzing…</span>
                    </>
                  ) : (
                    <>
                      {analysisMode === "ai" ? (
                        <Sparkles className="w-5 h-5" />
                      ) : (
                        <Cpu className="w-5 h-5" />
                      )}
                      {analysisMode === "ai" ? "AI Analyze" : "Analyze Resume"}
                    </>
                  )}
                </Button>
              </div>

              {/* API Key Dialog */}
              <ApiKeyDialog
                isOpen={showApiKeyDialog}
                onClose={() => {
                  setShowApiKeyDialog(false);
                  setPendingAnalysis(false);
                }}
                onSuccess={() => {
                  // Analysis will be triggered by useEffect when hasApiKey becomes true
                }}
              />
              
            </div>
          </div>
      </div>
    </section>
  );
};

export default AnalyzerSection;
