---
name: "Mind's Nest SMS — Design System"
description: "Unified editorial minimalism design system for Mind's Nest Review Center Davao (Landing, Mind's Nest SMS, and Synapse)."
---

## Overview

Mind's Nest SMS is the Student Management System and Pre-Registration Portal for **Mind's Nest Review Center Davao** (Nursing PNLE & Respiratory Therapy RTLE Face-to-Face board exam review, Est. 2009).

The visual language is **crisp, modern editorial minimalism**—high-trust institutional clarity with generous Cool Mist whitespace, Deep Maritime Navy ink, and Burnished Gold accents. It avoids generic dark-mode SaaS patterns, neon gradients, and heavy drop shadows, feeling calm, authoritative, and Apple-inspired.

## Colors

The palette pairs **Deep Maritime Navy** (`#0B1F33`) for primary ink, primary actions, and high-contrast feature cards with **Cool Mist** (`#F6F8FB`) surfaces and **Burnished Gold** (`#B88E32` / `#C9A148`) for institutional accents, active navigation pills, and Synapse CTAs. Semantic ledger states use **Emerald** (`#15734E` on `#ECFDF5`) for verified/unlocked states, **Gold** (`#997422` on `#F9F2E1`) for pending verification, and **Crimson** (`#B42318` on `#FEF3F2`) for voided, flagged, or suspended states.

```yaml
colors:
  white: "#FFFFFF"
  mist-50: "#F6F8FB"
  mist-100: "#EDF1F7"
  mist-200: "#DDE4EE"
  navy-950: "#071525"
  navy-900: "#0B1F33"
  navy-800: "#14314F"
  navy-700: "#22466C"
  navy-500: "#455C74"
  gold-600: "#8A691F"
  gold-500: "#B88E32"
  gold-400: "#C9A148"
  gold-300: "#E0C178"
  gold-100: "#F9F2E1"
  emerald-600: "#15734E"
  emerald-100: "#ECFDF5"
  crimson-600: "#B42318"
  crimson-100: "#FEF3F2"
  light:
    primary: "#0B1F33"
    on-primary: "#FFFFFF"
    surface: "#FFFFFF"
    on-surface: "#0B1F33"
    background: "#F6F8FB"
    on-background: "#0B1F33"
    surface-variant: "#EDF1F7"
    on-surface-variant: "#455C74"
    outline: "#DDE4EE"
```

## Typography

**Newsreader** (editorial serif) is paired with **Work Sans** (geometric humanist sans-serif) to balance academic authority with modern dashboard clarity. **Newsreader** is used for display titles, section headlines, and card titles (`font-display`, `font-headline`, `font-title`), with italic *Newsreader* for institutional wordmarks (`Est. 2009 · Davao`) and editorial emphasis. **Work Sans** is used for all body copy, UI controls, uppercase kickers (`12px` with `0.08em` tracking), and tabular numeric figures (`font-variant-numeric: tabular-nums`) on Philippine Peso (`₱`) amounts, Reference IDs (`MNRC-YYYY-XXXX`), slot counts, and timestamps.

```yaml
typography:
  display-lg:
    fontFamily: "Newsreader"
    fontSize: 36px
    fontWeight: 600
    lineHeight: 42px
    letterSpacing: -0.025em
  display-lg-mobile:
    fontFamily: "Newsreader"
    fontSize: 28px
    fontWeight: 600
    lineHeight: 34px
    letterSpacing: -0.02em
  headline-lg:
    fontFamily: "Newsreader"
    fontSize: 28px
    fontWeight: 600
    lineHeight: 34px
    letterSpacing: -0.02em
  headline-md:
    fontFamily: "Newsreader"
    fontSize: 22px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: -0.015em
  title-lg:
    fontFamily: "Newsreader"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: -0.01em
  title-md:
    fontFamily: "Newsreader"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: -0.005em
  body-md:
    fontFamily: "Work Sans"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 22px
    letterSpacing: 0em
  body-sm:
    fontFamily: "Work Sans"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 19px
    letterSpacing: 0em
  label-lg:
    fontFamily: "Work Sans"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: -0.005em
  label-md:
    fontFamily: "Work Sans"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0em
  kicker:
    fontFamily: "Work Sans"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.08em
  metric-lg:
    fontFamily: "Work Sans"
    fontSize: 26px
    fontWeight: 600
    lineHeight: 32px
    letterSpacing: -0.025em
    fontFeature: "tnum"
```

## Layout & Spacing

Desktop views target `1440px` max-width containers (`1280px` content grid) with generous breathing room on Cool Mist `#F6F8FB` backgrounds, collapsing cleanly to single-column stacks on mobile viewports (`390px`). An 8px base rhythm (with 4px micro-steps) governs all padding, gaps, and table cell spacing.

```yaml
spacing:
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 24px
  2xl: 32px
  3xl: 48px
```

## Elevation & Depth

Cards sit as pure `#FFFFFF` surfaces on `#F6F8FB` backdrops with hairline `1px solid rgba(11, 31, 51, 0.10)` borders and soft ambient elevation (`0 14px 36px rgba(11, 31, 51, 0.06)`). Top navigation bars use frosted white (`rgba(255, 255, 255, 0.90)` with `backdrop-blur-md`). Never use heavy dark-mode drop shadows or neon glows.

## Shapes

Primary and secondary CTAs and status badges use full pill radii (`9999px`). Dense table action buttons use compact `10px` corners. Standard cards use `16px`–`20px` radii, and form inputs use `12px` radii.

```yaml
rounded:
  sm: 8px
  compact: 10px
  md: 12px
  lg: 16px
  xl: 20px
  full: 9999px
```

## Motion & Micro-interaction

Transitions use `--ease-out` (`cubic-bezier(0.23, 1, 0.32, 1)`) for crisp, confident feedback. Only `transform`, `opacity`, and `color`/`background-color` are animated.

```yaml
motion:
  state-change:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.23, 1, 0.32, 1)
  surface-enter:
    duration: 240ms
    delay: 0ms
    timingFunction: cubic-bezier(0.23, 1, 0.32, 1)
```

## Voice & Content Strategy

Copy is institutional, calm, and transparent—never salesy or generic. Use Philippine Peso (`₱`) with two decimal places (`₱18,000.00`), uppercase Reference IDs (`MNRC-2026-0042`), and explicit Face-to-Face (F2F) Davao terminology. Action buttons use clear verbs (`Save & Unlock Synapse`, `Record F2F Payment`, `Open Synapse Adaptive Review`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Table** → `@components/table.html` — `table-standard`, `table-interactive`, `table-selectable`
