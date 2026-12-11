import type { Config } from "tailwindcss";

export default {
  darkMode: ["class"],
  content: ["./client/index.html", "./client/src/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      borderRadius: {
        // Square chrome, everywhere. The instrument surface has no rounded
        // corners: panels, chips, buttons and inputs are all cut square, and
        // the hairline is what separates them. The scale is kept (rather than
        // deleted) so existing `rounded-md` / `rounded-lg` call sites stay
        // valid and simply resolve to square. `rounded-full` still comes from
        // Tailwind's base scale, for status dots and avatars.
        none: "0",
        xs: "0",
        sm: "0",
        md: "0",
        lg: "0",
        xl: "0",
      },
      colors: {
        // ---- shadcn HSL role colors (KEEP EXACTLY — read from index.css vars) ----
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        chart: {
          "1": "hsl(var(--chart-1))",
          "2": "hsl(var(--chart-2))",
          "3": "hsl(var(--chart-3))",
          "4": "hsl(var(--chart-4))",
          "5": "hsl(var(--chart-5))",
        },
        sidebar: {
          DEFAULT: "hsl(var(--sidebar-background))",
          foreground: "hsl(var(--sidebar-foreground))",
          primary: "hsl(var(--sidebar-primary))",
          "primary-foreground": "hsl(var(--sidebar-primary-foreground))",
          accent: "hsl(var(--sidebar-accent))",
          "accent-foreground": "hsl(var(--sidebar-accent-foreground))",
          border: "hsl(var(--sidebar-border))",
          ring: "hsl(var(--sidebar-ring))",
        },

        // ---- What is left of the dark "runway" palette: only the keys
        // ErrorBoundary.tsx still names (that file is not part of the staff
        // console's work). The rest of the dark palette and its colour roles
        // were removed with the dark look on 2026-12-11.
        runway: {
          line: "#2a302d",
          "line-soft": "#232926",
          text: "#e8e6dd",
          body: "#c9cdc4",
          mute: "#9ba19a",
          faint: "#828981",
        },
        paper: { 0: "#141816" },
      },

      fontFamily: {
        // The site's face (declared in client/index.html), then its sized
        // stand-ins; see --site-font in index.css.
        sans: ['"Schibsted Grotesk"', '"Schibsted Grotesk Fallback"', '"Schibsted Grotesk Fallback Roboto"', '"Helvetica Neue"', "sans-serif"],
        mono: ["ui-monospace", '"SF Mono"', "Menlo", "Consolas", "monospace"],
      },

      fontSize: {
        "display-xl": ["6rem", { lineHeight: "0.94", letterSpacing: "0.005em" }],
        "display-l": ["4rem", { lineHeight: "0.96", letterSpacing: "0.005em" }],
        "display-m": ["2.875rem", { lineHeight: "1.02", letterSpacing: "0.005em" }],
        "title-xl": ["2rem", { lineHeight: "1.12", letterSpacing: "-0.03em" }],
        "title-l": ["1.5rem", { lineHeight: "1.12", letterSpacing: "-0.02em" }],
        "title-m": ["1.25rem", { lineHeight: "1.2", letterSpacing: "-0.02em" }],
        // `title-s` and `body-xs` were in use across the product surfaces
        // without ever being defined, so both silently rendered at whatever
        // size they inherited. They complete the two scales rather than
        // introducing a new step: title-s sits under title-m, body-xs under
        // caption and above micro.
        "title-s": ["1.0625rem", { lineHeight: "1.25", letterSpacing: "-0.01em" }],
        "body-l": ["1.125rem", { lineHeight: "1.6" }],
        body: ["1rem", { lineHeight: "1.5" }],
        "body-s": ["0.875rem", { lineHeight: "1.5" }],
        caption: ["0.8125rem", { lineHeight: "1.45" }],
        "body-xs": ["0.75rem", { lineHeight: "1.5" }],
        micro: ["0.6875rem", { lineHeight: "1.1", letterSpacing: "0.2em" }],
      },

      letterSpacing: {
        display: "-0.035em",
        tight: "-0.02em",
        eyebrow: "0.2em",
        "eyebrow-wide": "0.3em",
      },

      boxShadow: {
        xs: "0 1px 2px rgba(13,13,11,0.05)",
        sm: "0 1px 3px rgba(13,13,11,0.07), 0 1px 1px rgba(13,13,11,0.04)",
        md: "0 8px 24px -16px rgba(13,13,11,0.30)",
        lg: "0 24px 80px -52px rgba(13,13,11,0.55)",
        ink: "0 22px 60px -44px rgba(13,13,11,0.85)",
      },

      maxWidth: { container: "88rem", prose: "44rem" },

      transitionTimingFunction: {
        standard: "cubic-bezier(0.2,0,0,1)",
        "ease-out-bp": "cubic-bezier(0.16,1,0.3,1)",
      },

      keyframes: {
        "accordion-down": {
          from: {
            height: "0",
          },
          to: {
            height: "var(--radix-accordion-content-height)",
          },
        },
        "accordion-up": {
          from: {
            height: "var(--radix-accordion-content-height)",
          },
          to: {
            height: "0",
          },
        },
        "fade-up": {
          from: { opacity: "0", transform: "translateY(16px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "fade-up": "fade-up 600ms cubic-bezier(0.16,1,0.3,1) forwards",
      },
    },
  },
  plugins: [],
} satisfies Config;
