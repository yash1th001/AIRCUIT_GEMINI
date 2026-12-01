import { useState, useRef, useEffect } from "react";
import { Send, Bot, User, Loader2, MessageCircle, X, Sparkles } from "lucide-react";
import { Button } from "./ui/button";
import { Textarea } from "./ui/textarea";
import { Card } from "./ui/card";
import { ScrollArea } from "./ui/scroll-area";
import { cn } from "@/lib/utils";
import { AnalysisResult } from "./AnalyzerSection";
import { apiResumeChat } from "@/lib/api";

interface Message {
  role: "user" | "assistant";
  content: string;
}

interface ResumeChatProps {
  resumeText: string;
  jobDescription: string;
  analysisResults: AnalysisResult;
  geminiApiKey?: string | null;
  pageMode?: boolean;
}

const ResumeChat = ({ resumeText, jobDescription, analysisResults, geminiApiKey, pageMode = false }: ResumeChatProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  useEffect(() => {
    setMessages([]);
    setInput("");
  }, [resumeText, jobDescription, analysisResults]);

  const sendMessage = async (messageOverride?: string) => {
    const userMessage = (messageOverride ?? input).trim();
    if (!userMessage || isLoading) return;

    setInput("");
    const history = messages;
    setMessages(prev => [...prev, { role: "user", content: userMessage }]);
    setIsLoading(true);

    try {
      if (!geminiApiKey?.trim()) throw new Error("Add your Gemini API key in Profile Settings to use Resume Assistant.");
      const data = await apiResumeChat({
        message: userMessage,
        resumeText,
        jobDescription,
        analysisResults,
        conversationHistory: history,
        geminiApiKey: geminiApiKey.trim(),
      });
      const reply = data.reply || "I couldn't generate a response. Please try again.";
      setMessages(prev => [...prev, { role: "assistant", content: reply }]);
    } catch (error) {
      setMessages(prev => [...prev, { role: "assistant", content: error instanceof Error ? error.message : "Chat is temporarily unavailable." }]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const suggestedQuestions = [
    "Why is my ATS score low?",
    "What's the most important change to make?",
    "How do I add the missing keywords?",
    "Explain the structure suggestions",
  ];

  if (!isOpen && !pageMode) {
    return (
      <Button
        onClick={() => setIsOpen(true)}
        className="fixed bottom-6 right-6 h-14 w-14 rounded-full shadow-elevated hover:shadow-lg transition-all duration-300 gradient-hero z-50 group"
        size="icon"
      >
        <MessageCircle className="h-6 w-6 text-primary-foreground transition-transform group-hover:scale-110" />
      </Button>
    );
  }

  return (
    <Card className={pageMode
      ? "flex min-h-[560px] w-full flex-col overflow-hidden border-border bg-card shadow-sm"
      : "fixed bottom-4 right-4 left-4 z-50 flex h-[520px] flex-col overflow-hidden border-border bg-card shadow-elevated sm:bottom-6 sm:left-auto sm:right-6 sm:w-[380px]"}>
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b border-border bg-gradient-to-r from-primary/5 to-accent/5">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl gradient-hero flex items-center justify-center">
            <Sparkles className="w-4 h-4 text-primary-foreground" />
          </div>
          <div>
            <h3 className="font-semibold text-foreground text-sm">Resume Assistant</h3>
            <p className="text-xs text-muted-foreground">Ask about your analysis</p>
          </div>
        </div>
        {!pageMode && <Button 
          variant="ghost" 
          size="icon" 
          onClick={() => setIsOpen(false)}
          className="h-8 w-8 rounded-lg hover:bg-muted"
        >
          <X className="h-4 w-4" />
        </Button>}
      </div>

      {/* Messages */}
      <ScrollArea className="flex-1 p-4" ref={scrollRef}>
        {messages.length === 0 ? (
          <div className="space-y-4">
            <div className="flex gap-3">
              <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
                <Bot className="w-4 h-4 text-primary" />
              </div>
              <div className="bg-muted/50 rounded-2xl rounded-tl-md p-3 text-sm text-foreground">
                Hi! I'm here to help you understand your analysis results and improve your resume. What would you like to know?
              </div>
            </div>
            
            <div className="space-y-2 mt-4">
              <p className="text-xs text-muted-foreground font-medium px-1">Suggested questions:</p>
              {suggestedQuestions.map((q, i) => (
                <button
                  key={i}
                  onClick={() => {
                    sendMessage(q);
                  }}
                  className="block w-full text-left text-sm px-3 py-2 rounded-lg bg-muted/30 hover:bg-muted/50 text-foreground transition-colors"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {messages.map((msg, i) => (
              <div key={i} className={cn("flex gap-3", msg.role === "user" && "flex-row-reverse")}>
                <div className={cn(
                  "w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0",
                  msg.role === "user" ? "bg-secondary" : "bg-primary/10"
                )}>
                  {msg.role === "user" ? (
                    <User className="w-4 h-4 text-primary" />
                  ) : (
                    <Bot className="w-4 h-4 text-primary" />
                  )}
                </div>
                <div className={cn(
                  "rounded-2xl p-3 text-sm max-w-[85%]",
                  msg.role === "user" 
                    ? "bg-primary text-primary-foreground rounded-tr-md" 
                    : "bg-muted/50 text-foreground rounded-tl-md"
                )}>
                  <p className="whitespace-pre-wrap">{msg.content}</p>
                </div>
              </div>
            ))}
            
            {isLoading && (
              <div className="flex gap-3">
                <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
                  <Bot className="w-4 h-4 text-primary" />
                </div>
                <div className="bg-muted/50 rounded-2xl rounded-tl-md p-3">
                  <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
                </div>
              </div>
            )}
          </div>
        )}
      </ScrollArea>

      {/* Input */}
      <div className="p-4 border-t border-border bg-card">
        <div className="flex gap-2">
          <Textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask about your resume..."
            className="min-h-[44px] max-h-[120px] resize-none text-sm"
            rows={1}
          />
          <Button 
            onClick={() => void sendMessage()} 
            disabled={!input.trim() || isLoading}
            size="icon"
            className="h-[44px] w-[44px] flex-shrink-0"
          >
            <Send className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </Card>
  );
};

export default ResumeChat;
