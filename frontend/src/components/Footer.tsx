import { ArrowUpRight, FileText, Github, Linkedin, Twitter } from "lucide-react";
import { Link } from "react-router-dom";

const Footer = () => {
  return (
    <footer className="relative overflow-hidden border-t border-border bg-secondary py-14 text-secondary-foreground">
      {/* Background decoration */}
      <div className="absolute inset-0 -z-10">
        <div className="absolute bottom-0 left-1/4 w-64 h-64 bg-primary/5 rounded-full blur-3xl" />
        <div className="absolute top-0 right-1/4 w-48 h-48 bg-accent/5 rounded-full blur-3xl" />
      </div>

      <div className="container mx-auto px-4 sm:px-6">
        <div className="grid gap-10 md:grid-cols-[1.4fr_1fr_1fr] md:gap-12">
          <div>
            <Link to="/" className="group flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-primary-foreground transition-all duration-300 group-hover:scale-105 group-hover:shadow-elevated">
                <FileText className="h-5 w-5 transition-transform group-hover:rotate-6" />
              </div>
              <div>
                <p className="font-display text-lg font-bold transition-colors group-hover:text-primary">AIcruit</p>
                <p className="text-xs uppercase tracking-[0.14em] text-secondary-foreground/55">Resume intelligence</p>
              </div>
            </Link>
            <p className="mt-5 max-w-sm text-sm leading-6 text-secondary-foreground/65">
              Practical resume feedback for people who want to make their next application count.
            </p>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-secondary-foreground/50">Product</p>
            <div className="mt-4 flex flex-col items-start gap-3 text-sm text-secondary-foreground/75">
              <Link to="/analyze" className="transition-colors hover:text-secondary-foreground">Resume analyzer</Link>
              <Link to="/history" className="transition-colors hover:text-secondary-foreground">Analysis history</Link>
              <Link to="/guide" className="transition-colors hover:text-secondary-foreground">Resume guide</Link>
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-secondary-foreground/50">Keep exploring</p>
            <div className="mt-4 flex flex-col items-start gap-3 text-sm text-secondary-foreground/75">
              <Link to="/assistant" className="inline-flex items-center gap-1 transition-colors hover:text-secondary-foreground">Resume assistant <ArrowUpRight className="h-3.5 w-3.5" /></Link>
              <Link to="/audit" className="transition-colors hover:text-secondary-foreground">Bias audit</Link>
              <a href="mailto:hello@aicruit.app" className="transition-colors hover:text-secondary-foreground">Contact the team</a>
            </div>
          </div>
        </div>

        <div className="mt-12 flex flex-col items-start justify-between gap-6 border-t border-secondary-foreground/10 pt-6 md:flex-row md:items-center">
          <p className="text-sm text-secondary-foreground/50">© {new Date().getFullYear()} AIcruit. Make your next move clearer.</p>

          <div className="flex items-center gap-2">
            {[
              { icon: Github, href: "#", label: "GitHub" },
              { icon: Twitter, href: "#", label: "Twitter" },
              { icon: Linkedin, href: "#", label: "LinkedIn" },
            ].map((social) => (
              <a
                key={social.label}
                href={social.href}
                aria-label={social.label}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-secondary-foreground/10 text-secondary-foreground/60 transition-all hover:border-primary/40 hover:bg-primary/10 hover:text-primary"
              >
                <social.icon className="h-4 w-4" />
              </a>
            ))}
          </div>
        </div>

        {/* Keep the legal links visually quiet so the footer stays product-led. */}
        <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-xs text-secondary-foreground/40">
          {[
            "Privacy Policy",
            "Terms of Service",
          ].map((link) => (
            <a key={link} href="#" className="transition-colors hover:text-secondary-foreground/70">{link}</a>
          ))}
        </div>
      </div>
    </footer>
  );
};

export default Footer;
