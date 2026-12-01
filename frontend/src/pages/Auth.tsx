import { FormEvent, useEffect, useMemo, useState } from "react";
import { ArrowRight, CheckCircle2, Loader2, LockKeyhole, Mail } from "lucide-react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

type AuthMode = "signin" | "signup";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function safeNext(value: string | null): string {
  return value && value.startsWith("/") && !value.startsWith("//") && !value.includes("\\") ? value : "/";
}

const Auth = () => {
  const { user, isLoading: authLoading, signIn, signUp } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const [mode, setMode] = useState<AuthMode>(location.hash === "#signup" ? "signup" : "signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const nextPath = useMemo(() => safeNext(searchParams.get("next")), [searchParams]);

  useEffect(() => {
    if (!authLoading && user) navigate(nextPath, { replace: true });
  }, [authLoading, navigate, nextPath, user]);

  const changeMode = (value: string) => {
    const nextMode = value as AuthMode;
    setMode(nextMode);
    setFieldErrors({});
    setServerError("");
    setPassword("");
    setConfirmPassword("");
  };

  const validate = () => {
    const errors: Record<string, string> = {};
    if (mode === "signup" && !name.trim()) errors.name = "Name is required.";
    else if (mode === "signup" && name.trim().length > 120) errors.name = "Name must be 120 characters or fewer.";
    const normalizedEmail = email.trim();
    if (!normalizedEmail) errors.email = "Email is required.";
    else if (!emailPattern.test(normalizedEmail)) errors.email = "Enter a valid email address.";
    if (!password) errors.password = "Password is required.";
    else if (mode === "signup" && password.length < 8) errors.password = "Password must be at least 8 characters.";
    else if (mode === "signup" && new TextEncoder().encode(password).length > 72) errors.password = "Password must be 72 bytes or fewer.";
    if (mode === "signup" && password !== confirmPassword) errors.confirmPassword = "Passwords do not match.";
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setServerError("");
    if (!validate()) return;

    setIsSubmitting(true);
    const result = mode === "signin"
      ? await signIn(email.trim(), password)
      : await signUp(name.trim(), email.trim(), password);
    setIsSubmitting(false);
    if (result.error) {
      setServerError(result.error.message);
      return;
    }
    navigate(nextPath, { replace: true });
  };

  return (
    <main className="dark min-h-screen bg-slate-950 text-slate-50">
      <div className="mx-auto flex min-h-screen w-full max-w-6xl items-center justify-center px-4 py-12 sm:px-6">
        <div className="grid w-full max-w-5xl overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl lg:grid-cols-[1fr_0.9fr]">
          <section className="hidden flex-col justify-between bg-gradient-to-br from-indigo-950 via-slate-900 to-slate-950 p-10 lg:flex">
            <div>
              <Link to="/" className="text-xl font-bold tracking-tight text-white">AIcruit</Link>
              <p className="mt-20 max-w-md text-4xl font-semibold leading-tight tracking-tight">
                Make your next application impossible to overlook.
              </p>
              <p className="mt-5 max-w-md text-base leading-7 text-slate-400">
                Save your resume workspace, review your results, and turn focused feedback into your next opportunity.
              </p>
            </div>
            <div className="space-y-3 text-sm text-slate-300">
              {["Private account session", "Resume insights in one workspace", "No tokens stored in your browser"].map((item) => (
                <p key={item} className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-indigo-400" />{item}</p>
              ))}
            </div>
          </section>

          <Card className="rounded-none border-0 bg-slate-900 text-slate-50 shadow-none">
            <CardHeader className="px-6 pb-2 pt-8 sm:px-10 sm:pt-12">
              <CardTitle className="text-2xl text-white">Welcome to AIcruit</CardTitle>
              <CardDescription className="text-slate-400">Sign in to your workspace or create a free account.</CardDescription>
            </CardHeader>
            <CardContent className="px-6 pb-8 sm:px-10 sm:pb-12">
              <Tabs value={mode} onValueChange={changeMode} className="mt-5">
                <TabsList className="grid w-full grid-cols-2 bg-slate-800 text-slate-400">
                  <TabsTrigger value="signin" className="data-[state=active]:bg-slate-700 data-[state=active]:text-white">Sign in</TabsTrigger>
                  <TabsTrigger value="signup" className="data-[state=active]:bg-slate-700 data-[state=active]:text-white">Create account</TabsTrigger>
                </TabsList>
                <TabsContent value={mode} className="mt-6">
                  <form onSubmit={submit} noValidate className="space-y-5">
                    {mode === "signup" && (
                      <div className="space-y-2">
                        <Label htmlFor="auth-name" className="text-slate-200">Name</Label>
                        <Input id="auth-name" type="text" autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} className="border-slate-700 bg-slate-950 text-white placeholder:text-slate-600" aria-invalid={Boolean(fieldErrors.name)} />
                        {fieldErrors.name && <p className="text-sm text-rose-400">{fieldErrors.name}</p>}
                      </div>
                    )}
                    <div className="space-y-2">
                      <Label htmlFor="auth-email" className="text-slate-200">Email</Label>
                      <div className="relative">
                        <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                        <Input id="auth-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className="border-slate-700 bg-slate-950 pl-10 text-white placeholder:text-slate-600" aria-invalid={Boolean(fieldErrors.email)} />
                      </div>
                      {fieldErrors.email && <p className="text-sm text-rose-400">{fieldErrors.email}</p>}
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="auth-password" className="text-slate-200">Password</Label>
                      <div className="relative">
                        <LockKeyhole className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                        <Input id="auth-password" type="password" autoComplete={mode === "signin" ? "current-password" : "new-password"} value={password} onChange={(event) => setPassword(event.target.value)} className="border-slate-700 bg-slate-950 pl-10 text-white placeholder:text-slate-600" aria-invalid={Boolean(fieldErrors.password)} />
                      </div>
                      {fieldErrors.password && <p className="text-sm text-rose-400">{fieldErrors.password}</p>}
                    </div>
                    {mode === "signup" && (
                      <div className="space-y-2">
                        <Label htmlFor="auth-confirm-password" className="text-slate-200">Confirm password</Label>
                        <Input id="auth-confirm-password" type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} className="border-slate-700 bg-slate-950 text-white placeholder:text-slate-600" aria-invalid={Boolean(fieldErrors.confirmPassword)} />
                        {fieldErrors.confirmPassword && <p className="text-sm text-rose-400">{fieldErrors.confirmPassword}</p>}
                      </div>
                    )}
                    {serverError && <p role="alert" className="rounded-md border border-rose-900 bg-rose-950/50 px-3 py-2 text-sm text-rose-300">{serverError}</p>}
                    <Button type="submit" disabled={isSubmitting} className="w-full bg-indigo-500 text-white hover:bg-indigo-400">
                      {isSubmitting ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />{mode === "signin" ? "Signing in..." : "Creating account..."}</> : <>{mode === "signin" ? "Sign in" : "Create account"}<ArrowRight className="ml-2 h-4 w-4" /></>}
                    </Button>
                  </form>
                </TabsContent>
              </Tabs>
              <p className="mt-7 text-center text-xs text-slate-500">By continuing, you agree to use AIcruit responsibly.</p>
            </CardContent>
          </Card>
        </div>
      </div>
    </main>
  );
};

export default Auth;
