import { useState } from "react";
import { ChevronDown, ChevronUp, Lightbulb, Target } from "lucide-react";
import { Card, CardContent } from "./ui/card";
import { cn } from "@/lib/utils";

interface ScoreCardProps {
  score: number;
  label: string;
  description: string;
  tips: string[];
}

const ScoreCard = ({ score, label, description, tips }: ScoreCardProps) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const scoreTone = score >= 80 ? "text-accent" : score >= 60 ? "text-primary" : score >= 40 ? "text-score-average" : "text-destructive";
  const barTone = score >= 80 ? "bg-accent" : score >= 60 ? "bg-primary" : score >= 40 ? "bg-score-average" : "bg-destructive";

  return (
    <Card className="border-border bg-card shadow-card">
      <CardContent className="p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-muted text-primary">
              <Target className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">{label}</p>
              <p className={cn("mt-1 text-4xl font-semibold tracking-tight tabular-nums", scoreTone)}>{score}<span className="ml-1 text-base font-normal text-muted-foreground">/100</span></p>
            </div>
          </div>
          <button
            type="button"
            aria-expanded={isExpanded}
            onClick={() => setIsExpanded((expanded) => !expanded)}
            className="inline-flex min-h-9 items-center gap-1 rounded-md px-2 text-xs font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {isExpanded ? "Hide tips" : "View tips"}
            {isExpanded ? <ChevronUp className="h-4 w-4" aria-hidden="true" /> : <ChevronDown className="h-4 w-4" aria-hidden="true" />}
          </button>
        </div>
        <p className="mt-4 max-w-xl text-sm leading-6 text-muted-foreground">{description}</p>
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={`${label}: ${score} out of 100`} aria-valuenow={score} aria-valuemin={0} aria-valuemax={100}>
          <div className={cn("h-full rounded-full", barTone)} style={{ width: `${score}%` }} />
        </div>
        {isExpanded && (
          <div className="mt-5 border-t border-border pt-4">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold"><Lightbulb className="h-4 w-4 text-primary" aria-hidden="true" />What to improve</div>
            <ul className="space-y-2 text-sm leading-6 text-muted-foreground">
              {tips.map((tip, index) => <li key={index} className="flex gap-2"><span className="font-mono text-xs text-primary">{String(index + 1).padStart(2, "0")}</span><span>{tip}</span></li>)}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default ScoreCard;
