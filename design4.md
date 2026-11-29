---
version: alpha
name: Win99 Neon Classic
description: A nostalgic Windows 9x-inspired interface with flat controls, low-contrast gray text, and a vivid teal desktop background.
colors:
  primary: "#008080"
  secondary: "#808080"
  tertiary: "#000000"
  neutral: "#D9D9D9"
  surface: "#C0C0C0"
  on-surface: "#000000"
  error: "#A00000"
  border: "#374151"
  muted: "#808080"
typography:
  headline-display:
    fontFamily: MsSansSerif13px
    fontSize: 32px
    fontWeight: 700
    lineHeight: 38px
    letterSpacing: 0px
  headline-lg:
    fontFamily: MsSansSerif13px
    fontSize: 24px
    fontWeight: 700
    lineHeight: 29px
    letterSpacing: 0px
  headline-md:
    fontFamily: MsSansSerif13px
    fontSize: 20px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  headline-sm:
    fontFamily: MsSansSerif13px
    fontSize: 18px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  body-lg:
    fontFamily: MsSansSerif16px
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: 0px
  body-md:
    fontFamily: MsSansSerif13px
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: 0px
  body-sm:
    fontFamily: MsSansSerif13px
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.3
    letterSpacing: 0px
  label-lg:
    fontFamily: MsSansSerif13px
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.2
    letterSpacing: 0px
  label-md:
    fontFamily: MsSansSerif13px
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.2
    letterSpacing: 0px
  label-sm:
    fontFamily: MsSansSerif13px
    fontSize: 12px
    fontWeight: 400
    lineHeight: 1.2
    letterSpacing: 0px
  button-md:
    fontFamily: MsSansSerif13px
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.2
    letterSpacing: 0px
  caption:
    fontFamily: MsSansSerif13px
    fontSize: 12px
    fontWeight: 400
    lineHeight: 1.2
    letterSpacing: 0px
rounded:
  none: 0px
  sm: 2px
  md: 4px
  lg: 8px
  xl: 12px
  full: 9999px
spacing:
  xs: 2px
  sm: 6px
  md: 10px
  lg: 20px
  xl: 24px
components:
  button-primary:
    backgroundColor: "{colors.secondary}"
    textColor: "{colors.on-surface}"
    typography: "{typography.button-md}"
    rounded: "{rounded.md}"
    padding: 8px 16px
    height: 40px
  button-secondary:
    backgroundColor: "transparent"
    textColor: "{colors.secondary}"
    typography: "{typography.button-md}"
    rounded: "{rounded.md}"
    padding: 8px 16px
    height: 40px
  button-tertiary:
    backgroundColor: "transparent"
    textColor: "{colors.secondary}"
    typography: "{typography.label-md}"
    rounded: "{rounded.none}"
    padding: 0px
  card:
    backgroundColor: "{colors.tertiary}"
    textColor: "{colors.secondary}"
    rounded: "{rounded.lg}"
    padding: 16px
  input:
    backgroundColor: "{colors.neutral}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.sm}"
    padding: 6px 8px
    height: 24px
  chip:
    backgroundColor: "{colors.secondary}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.full}"
    padding: 2px 8px
---
# Win99 Neon Classic

## Overview
This interface feels like a faithful retro desktop system: utilitarian, compact, and unmistakably Windows 9x. The emotional tone is nostalgic rather than playful, with a strict hierarchy, restrained spacing, and a utilitarian form factor that prioritizes function over softness. The overall layout is sparse and centered, using the teal desktop as a high-contrast stage for small, dense system windows.

## Colors
- **Primary (#008080):** A vivid teal desktop color that defines the brand atmosphere and acts as the dominant environment tone rather than an action accent.
- **Secondary (#808080):** The classic system gray used for buttons, labels, and chrome details. It provides the main interactive neutral and reinforces the old OS feel.
- **Tertiary (#000000):** Pure black for the deepest contrast, used for text, window edges, and strong emphasis.
- **Neutral (#D9D9D9):** A light gray support tone for content surfaces and inset areas where readability needs to remain high without introducing modern brightness.
- **Surface (#C0C0C0):** The primary window surface color, evoking the familiar raised-panel look of vintage system dialogs.
- **On-surface (#000000):** The default text color on controls and panels where maximum legibility is needed.
- **Error (#A00000):** A subdued red reserved for warnings or destructive messaging; it should feel system-like rather than saturated or playful.
- **Border (#374151):** A cool dark border tone used sparingly for subtle frame definition when a hard black edge would feel too severe.
- **Muted (#808080):** The same system gray, reused as the quiet text and secondary UI color to keep the palette tightly constrained.

## Typography
Typography is built around the Ms Sans Serif family, with pixel-era fallbacks that preserve the exact retro texture. Headlines use heavier weights for compact emphasis, while body and label styles remain plain and functional, with no decorative contrast or modern typographic flourish. Letter spacing stays at 0px across the system, and text is generally sentence case rather than all caps; any emphasis should come from weight and placement, not tracking.

Use `headline-display`, `headline-lg`, `headline-md`, and `headline-sm` for large UI titles and window headers. Use `body-lg` and `body-md` for dialog copy and form text, with `body-sm` and `caption` for helper text, status text, and low-priority labels. `label-md` and `label-sm` should drive control labels and compact interface metadata, while `button-md` keeps button text consistent with the rest of the system.

## Layout
The layout is intentionally compact and centered, with dialogs and panels floating in large empty space rather than filling the viewport. Spacing follows a small-step rhythm: 2px, 6px, 10px, 20px, and 24px, which keeps the interface tight and mechanical. Padding should be modest and rectangular, with dialog interiors using 16px as a typical content inset and controls using 8px 16px or similarly restrained values.

Containers should feel fixed-width and system-managed rather than fluid and expansive. Use narrow columns, stacked form rows, and clear vertical separation between label, field, and actions. Avoid large hero sections or generous editorial whitespace inside components; the only expansive whitespace should be the desktop backdrop itself.

## Elevation & Depth
Depth is achieved with borders, inset highlights, and tonal separation rather than shadows. The system is essentially flat, but it simulates relief through hard-edged outlines and the classic inset treatment seen in old OS controls. `shadow.inner` behavior should be reserved for recessed fields or pressed surfaces; otherwise, controls should remain visually simple and border-driven.

Raised elements should rely on light top-left highlights and darker bottom-right edges instead of blurred elevation. Cards and dialogs should feel like framed windows, not floating material surfaces. Keep contrast high and avoid modern shadow softness.

## Shapes
The shape language is minimal and squared-off, with only a small 4px radius on primary controls and 8px on larger containers. Most elements should read as rigid system boxes with crisp corners and little visual softness. `rounded.none`, `rounded.sm`, and `rounded.md` are sufficient for almost all UI needs.

Use `rounded.full` only for chips or badge-like pills when the interface needs a small semantic token, not a modern rounded aesthetic. Avoid large, expressive radii on dialogs, cards, or fields because they would weaken the Windows-era authenticity.

## Components
Buttons are compact and rectangular, with `button-primary` using solid gray fill, black text, and 8px 16px padding. `button-secondary` should remain transparent with a gray outline and gray text, while `button-tertiary` is a minimal text-style action with no visible container. Button height should stay around 40px, with a minimum width that keeps labels from feeling cramped. Hover and active states should be subtle and system-like: small contrast shifts, not glow, gradient, or motion-heavy feedback.

Cards use the `card` treatment: black or near-black framing, a 1px border, and 16px padding. They should feel like fixed dialog shells or content panes rather than soft containers. Keep card contents aligned to a simple grid and avoid decorative backgrounds inside the card itself.

Inputs should be compact, shallow, and highly legible, with a pale surface, dark text, and a 1px border. The field should appear inset through border treatment rather than shadow-heavy depth. Labels sit close to their fields and should use `label-md` or `body-sm`, while helper text should remain understated.

Chips should be small, functional pills with `rounded.full`, tight horizontal padding, and high-contrast text. Use them for status or selected values only, not as decorative tags. Tooltips, if needed, should follow the same gray-and-black system palette and avoid translucency.

Checkboxes and similar binary controls should look native to the era: small boxes, crisp borders, and minimal animation. Selected states should use the same limited palette, with black or gray fills and no modern gradients. Lists and menu rows should remain dense, with uniform row height and clear selection contrast.

## Do's and Don'ts
- Do keep spacing tight and systematic, using the small step scale rather than large gaps.
- Do use flat gray controls with hard borders and only minimal inset treatment.
- Do rely on the Ms Sans Serif family and its pixelated fallbacks for all core text.
- Do preserve the teal desktop background as the dominant environmental color.
- Don't introduce soft shadows, blur, glassmorphism, or modern elevation effects.
- Don't round corners heavily or use pill shapes for primary containers.
- Don't use bright accent colors beyond the established teal, gray, and black system.
- Don't stretch dialogs and controls into airy, modern layouts; keep them compact and utilitarian.