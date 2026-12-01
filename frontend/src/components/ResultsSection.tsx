import { useState } from "react";
import { AlertTriangle, CheckCircle, Download, FileDown, FileText, Lightbulb, Loader2, Minus, Plus, RotateCcw, XCircle } from "lucide-react";
import { Button } from "./ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import ScoreCard from "./ScoreCard";
import { AnalysisResult, ScoreBreakdownItem } from "./AnalyzerSection";
import { generateAnalysisReport } from "@/lib/pdfGenerator";
import { generateResumePdf } from "@/lib/resumePdfGenerator";
import { toast } from "@/hooks/use-toast";

interface ResultsSectionProps { results: AnalysisResult; resumeText: string; jobDescription: string; onReset: () => void; }

const getATSTips = (score: number) => [
  ...(score < 80 ? ["Use standard section headings such as Work Experience and Education."] : []),
  ...(score < 70 ? ["Avoid tables, graphics, and complex formatting."] : []),
  ...(score < 60 ? ["Keep the document to a single-column layout."] : []),
  "Use a readable standard font and save as a PDF or DOCX.",
].slice(0, 4);

const displaySuggestion = (item: unknown) => typeof item === "string" ? item : (item as { change?: string; improved?: string })?.improved || (item as { change?: string })?.change || JSON.stringify(item);

const ResultsSection = ({ results, resumeText, onReset }: ResultsSectionProps) => {
  const [isGenerating, setIsGenerating] = useState(false);
  const hasJD = results.hasJobDescription && results.jdMatchScore !== undefined;

  const downloadReport = async () => { try { await generateAnalysisReport(results); toast({ title: "Report downloaded", description: "Your analysis report has been saved as a PDF." }); } catch { toast({ title: "Download failed", description: "There was an error generating your report.", variant: "destructive" }); } };
  const exportResume = async () => { setIsGenerating(true); try { await generateResumePdf(resumeText); toast({ title: "Resume exported", description: "Your ATS-friendly resume PDF has been saved." }); } catch { toast({ title: "Export failed", description: "Please try again.", variant: "destructive" }); } finally { setIsGenerating(false); } };

  const statusIcon = (status: "good" | "needs-improvement" | "missing") => status === "good" ? <CheckCircle className="h-4 w-4 text-accent" /> : status === "needs-improvement" ? <AlertTriangle className="h-4 w-4 text-score-average" /> : <XCircle className="h-4 w-4 text-destructive" />;

  const renderEvidence = (items?: ScoreBreakdownItem[]) => items?.length ? <div className="overflow-x-auto rounded-md border border-border"><table className="w-full min-w-[520px] text-sm"><thead className="bg-muted/60 text-left text-xs uppercase tracking-wide text-muted-foreground"><tr><th className="px-3 py-2 font-semibold">Criterion</th><th className="px-3 py-2 font-semibold">Score</th><th className="px-3 py-2 font-semibold">Evidence</th></tr></thead><tbody>{items.map((item) => <tr key={item.criterionName} className="border-t border-border"><td className="px-3 py-3 font-medium">{item.criterionName.replace(/([A-Z])/g, " $1").trim()}</td><td className="px-3 py-3 tabular-nums">{item.scoreAwarded}/{item.maxPossible}</td><td className="px-3 py-3 text-muted-foreground">{item.evidence}</td></tr>)}</tbody></table></div> : null;

  const recommendationGroups = [
    { title: "Add", icon: Plus, tone: "text-accent", items: results.suggestions.additions, empty: "No additions identified." },
    { title: "Remove", icon: Minus, tone: "text-destructive", items: results.suggestions.removals, empty: "No removals identified." },
    { title: "Improve", icon: Lightbulb, tone: "text-primary", items: results.suggestions.improvements, empty: "No further improvements identified." },
  ];

  return <div className="mx-auto max-w-5xl space-y-8">
    <div className="flex flex-col gap-4 border-b border-border pb-6 sm:flex-row sm:items-end sm:justify-between">
      <div><p className="text-sm font-semibold uppercase tracking-[0.14em] text-primary">Analysis complete</p><h2 className="mt-2 text-3xl font-semibold tracking-tight">Your resume review</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">One clear signal, followed by the evidence and edits that will move it forward.</p></div>
      <Button variant="outline" onClick={onReset} className="w-full gap-2 sm:w-auto"><RotateCcw className="h-4 w-4" />Analyze another</Button>
    </div>
    {results.biasFlag && <div className="flex gap-3 rounded-md border border-amber-500/30 bg-amber-500/5 p-4 text-sm"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" /><div><p className="font-semibold">Review note</p><p className="mt-1 text-muted-foreground">{results.biasFlag}</p></div></div>}
    <div className={hasJD ? "grid gap-6 md:grid-cols-3" : "grid gap-6 md:grid-cols-2"}>
      <ScoreCard score={results.atsScore} label="ATS Score" description="How reliably your resume can be parsed by applicant tracking systems." tips={getATSTips(results.atsScore)} />
      {hasJD && results.jdMatchScore !== undefined && (
        <ScoreCard
          score={results.jdMatchScore}
          label="JD Match"
          description={results.semanticMatchScore !== undefined ? `Role alignment (Hybrid similarity: ${results.semanticMatchScore}%).` : "How closely your resume aligns with the target job description."}
          tips={[]}
        />
      )}
      <ScoreCard score={results.structureScore} label="Structure" description="Clarity of headings, bullet formatting, and quantified impact." tips={[]} />
    </div>
    {results.scoreBreakdown?.ats && <Card><CardHeader><CardTitle className="text-lg">Why this score</CardTitle><p className="text-sm text-muted-foreground">The checks behind your ATS score, with evidence from the review.</p></CardHeader><CardContent>{renderEvidence(results.scoreBreakdown.ats)}</CardContent></Card>}
    <section aria-labelledby="recommendations-heading"><div className="mb-4"><h3 id="recommendations-heading" className="text-xl font-semibold">Recommendations</h3><p className="mt-1 text-sm text-muted-foreground">Practical changes, grouped by the kind of edit they require.</p></div><div className="grid gap-4 lg:grid-cols-3">{recommendationGroups.map(({ title, icon: Icon, tone, items, empty }) => <Card key={title} className="shadow-card"><CardHeader className="pb-3"><CardTitle className="flex items-center gap-2 text-base"><Icon className={`h-4 w-4 ${tone}`} />{title}</CardTitle></CardHeader><CardContent><ul className="space-y-3 text-sm leading-6">{items.length ? items.map((item, index) => <li key={index} className="flex gap-2"><span className={`${tone} font-semibold`}>•</span><span>{displaySuggestion(item)}</span></li>) : <li className="text-muted-foreground">{empty}</li>}</ul></CardContent></Card>)}</div></section>
    <Card><CardHeader><CardTitle className="flex items-center gap-2 text-lg"><FileText className="h-5 w-5 text-primary" />Resume evidence</CardTitle><p className="text-sm text-muted-foreground">Structure checks remain available as supporting detail rather than competing scores.</p></CardHeader><CardContent><div className="grid gap-6 md:grid-cols-2"><div><h4 className="mb-3 text-sm font-semibold">Section checklist</h4><div className="space-y-2">{results.structureAnalysis.sections.map((section) => <div key={section.name} className="flex items-center justify-between gap-3 border-b border-border py-2 text-sm"><span>{section.name}</span><span className="flex items-center gap-2 text-xs capitalize text-muted-foreground">{section.status.replace("-", " ")}{statusIcon(section.status)}</span></div>)}</div></div><div><h4 className="mb-3 text-sm font-semibold">Formatting notes</h4><ul className="space-y-2 text-sm leading-6 text-muted-foreground">{results.structureAnalysis.formatting.map((tip) => <li key={tip} className="flex gap-2"><span className="text-primary">—</span>{tip}</li>)}</ul></div></div></CardContent></Card>
    <div className="flex flex-col gap-3 border-t border-border pt-6 sm:flex-row sm:flex-wrap"><Button onClick={exportResume} disabled={isGenerating} className="gap-2">{isGenerating ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4" />}{isGenerating ? "Exporting…" : "Export improved resume"}</Button><Button variant="outline" onClick={downloadReport} className="gap-2"><Download className="h-4 w-4" />Download report</Button></div>
    {hasJD && <p className="text-xs text-muted-foreground">Job description match is used in recommendations and tailoring, while ATS Score remains the primary headline metric.</p>}
  </div>;
};

export default ResultsSection;
