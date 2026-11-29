---
version: alpha
name: CodeCreature Neon Pop
description: A loud, playful warning screen system with neon contrast, comic lettering, and sticker-like UI.
colors:
  primary: "#e7ff43"
  secondary: "#0f87ff"
  tertiary: "#4f3dfc"
  neutral: "#24004d"
  surface: "#3e006f"
  on-surface: "#e7ff43"
  accent: "#ff6bd6"
  warning: "#ffcc00"
  success: "#5cff2e"
  error: "#ff2a5e"
  border: "#24004d"
typography:
  headline-display:
    fontFamily: "Super Comic"
    fontSize: 64px
    fontWeight: 700
    lineHeight: 64px
    letterSpacing: 6.4px
  headline-lg:
    fontFamily: "Janda Closer To Free"
    fontSize: 31.2px
    fontWeight: 700
    lineHeight: 37px
    letterSpacing: 0px
  headline-md:
    fontFamily: "Janda Closer To Free"
    fontSize: 24.336px
    fontWeight: 700
    lineHeight: 29px
    letterSpacing: 0px
  headline-sm:
    fontFamily: "Janda Closer To Free"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Janda Closer To Free"
    fontSize: 18px
    fontWeight: 400
    lineHeight: normal
    letterSpacing: 0px
  body-md:
    fontFamily: "Janda Closer To Free"
    fontSize: 16px
    fontWeight: 400
    lineHeight: normal
    letterSpacing: 0px
  body-sm:
    fontFamily: "Janda Closer To Free"
    fontSize: 14px
    fontWeight: 400
    lineHeight: normal
    letterSpacing: 0px
  label-lg:
    fontFamily: "Courier New"
    fontSize: 32px
    fontWeight: 700
    lineHeight: 1
    letterSpacing: 0px
  label-md:
    fontFamily: "Janda Closer To Free"
    fontSize: 18px
    fontWeight: 700
    lineHeight: 1
    letterSpacing: 0px
  label-sm:
    fontFamily: "Janda Closer To Free"
    fontSize: 12px
    fontWeight: 700
    lineHeight: 1
    letterSpacing: 0px
rounded:
  none: 0px
  sm: 4px
  md: 12px
  lg: 20.8px
  xl: 24px
  full: 9999px
spacing:
  xs: 4px
  sm: 12px
  md: 20px
  lg: 38px
  xl: 192px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.tertiary}"
    typography: "{typography.label-lg}"
    rounded: "{rounded.xl}"
    padding: "9.6px"
    size: "52px"
  button-secondary:
    backgroundColor: "transparent"
    textColor: "{colors.secondary}"
    typography: "{typography.label-lg}"
    rounded: "{rounded.xl}"
    padding: "9.6px"
    size: "52px"
  button-link:
    backgroundColor: "transparent"
    textColor: "{colors.secondary}"
    typography: "{typography.headline-sm}"
    rounded: "{rounded.none}"
    padding: "0px"
  card:
    backgroundColor: "{colors.secondary}"
    textColor: "{colors.secondary}"
    rounded: "{rounded.lg}"
    padding: "41.6px 20.8px 20.8px"
  input:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.tertiary}"
    rounded: "{rounded.sm}"
    padding: "9.6px"
  chip:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.tertiary}"
    rounded: "{rounded.full}"
    padding: "4px 12px"
---

# CodeCreature Neon Pop

## Overview
CodeCreature is maximalist, mischievous, and intentionally over-the-top. It feels like a retro internet safety screen crossed with a sticker book: loud, playful, and a little chaotic, but still structured enough to guide users through warnings and choices. The audience is clearly digital-native and comfortable with expressive visual noise, bright contrast, and comic-style humor.

## Colors
- **Primary (#e7ff43):** Electric yellow-green used for the most attention-grabbing surfaces, buttons, and highlight fills. It reads like a neon marker and creates instant contrast against the dark background.
- **Secondary (#0f87ff):** Bright cyan-blue used for text, panel fill accents, and interactive outlines. It functions as the main readable color on the dark purple field.
- **Tertiary (#4f3dfc):** Vivid blue-violet used for shadows, outlines, and the strongest contrast accents. It gives the UI its punchy, arcade-like edge.
- **Neutral (#24004d):** Deep plum used for borders and dark outlines. This color anchors the palette and keeps the composition from becoming visually unbounded.
- **Surface (#3e006f):** Saturated purple background used as the page canvas. It supports the neon sticker palette and makes every accent pop.
- **On-surface (#e7ff43):** The preferred foreground color on the purple surface when emphasis is needed, especially for warning copy and interactive emphasis.
- **Accent (#ff6bd6):** Hot pink accent used sparingly for decorative energy, trim, and playful contrast details.
- **Warning (#ffcc00):** Yellow warning tone for alerts and cautionary motifs; it reinforces the “proceed at your own risk” theme without relying only on red.
- **Success (#5cff2e):** Neon green used for positive accents and lively UI decoration, especially in the creature illustration and iconography.
- **Error (#ff2a5e):** Punchy pink-red used for danger states or destructive emphasis. It should stay rare and high-impact.
- **Border (#24004d):** The default outline color for panels and buttons, preserving the bold sticker cutout feel.

## Typography
The system uses two expressive display families: **Super Comic** for the largest headline treatment and **Janda Closer To Free** for most other content. Headlines are intentionally bouncy and theatrical, with the H1 using exaggerated letter spacing and a bold, poster-like scale. Body copy stays readable but whimsical, while labels and buttons lean into strong weight and large sizing for an arcade UI feel.

Use **headline-display** for the banner-style warning headline, **headline-lg** and **headline-md** for section titles and modal copy, and **headline-sm** for smaller emphatic phrases. **body-md** is the default reading size, with **body-lg** reserved for larger instruction text and **body-sm** for auxiliary notes. Uppercase emphasis is not a core convention; the style instead relies on size, weight, and color contrast rather than caps-lock density. Button labels may use the more mechanical **label-lg** treatment to evoke a playful machine interface.

## Layout
The layout is centered and modal-like, with a large main panel floating over a full-screen decorative background. It behaves like a fixed composition rather than a fluid editorial grid, and the surrounding empty space is intentionally filled with repeating pattern noise to keep the page feeling alive. Spacing follows a small-but-bold rhythm: tight internal padding for copy, larger breathing room around the main panel, and extra separation for the lower icon dock.

Section padding is chunky and cartoonish rather than minimal. The card token uses a tall top inset to allow for overlapping banners or headers, while controls and chips should keep generous but compact padding so they feel tactile without looking oversized. Use the provided spacing scale as a guide: **xs** for tiny visual offsets, **sm** for compact gaps, **md** for standard spacing, **lg** for major separations, and **xl** only for very large structural offsets.

## Elevation & Depth
Depth is created mostly through thick outlines, color stacking, and offset shadows rather than soft blur. The UI uses a crisp, sticker-cutout look: borders are bold, shadows are flat and graphic, and panels feel pasted on top of the background. The default shadow language is minimal, with **sm** used for a hard-edged offset shadow and other shadow tiers effectively remaining flat.

Inner highlights are used to simulate a glossy, toy-like inset effect. Because the system is intentionally loud, elevation should come from contrast and layering instead of realism. Avoid subtle gradients and soft material depth; the design works best when elements read as bright, printed objects.

## Shapes
The shape language is rounded but not soft. Corners are visibly curved, especially on buttons and cards, yet still feel blocky and playful rather than pillowy. The typical radius sits between **lg** and **xl**, giving elements a chunky arcade aesthetic with enough curve to feel friendly.

Use **rounded.full** only for tiny stickers or capsule-like decorations. Prefer stronger rounded rectangles for panels and controls so the interface retains its cutout, toy-box personality.

## Components
Buttons are highly stylized and should always feel like physical stickers or arcade controls. **button-primary** uses the neon yellow primary fill with deep violet text and a strong border; it is the default call to action. **button-secondary** is transparent with a colored outline and is best for less dominant actions. **button-link** is plain text with underline treatment for subordinate navigation or help content. Buttons should remain compact, bold, and squarely centered, with generous minimum sizing so they feel tappable.

Cards should use the **card** treatment: vivid surface fill, heavy border, and rounded corners. They are not neutral containers; they are loud stages for content and may host overlapping headers, badges, or decorative figures. Keep internal spacing roomy at the top and tighter toward the bottom when the card is used as a warning modal or selection panel.

Inputs should follow the same high-contrast logic as buttons: bright fill, clear outline, and strong readability. They should look like part of the same cartoon system rather than default form fields. Use prominent borders and avoid subtle greys, low-contrast placeholders, or thin focus rings.

Chips and small tags should use rounded capsule shapes with bright fills and bold text. They can act as compact status markers or playful labels. Tooltips and micro-badges should remain simple, high-contrast, and icon-friendly, matching the UI’s sticker aesthetic. Lists should be visually chunked with generous spacing and strong alignment cues, not dense or table-like. Any checkbox or toggle treatment should be visibly oversized and playful, with obvious on/off contrast.

## Do's and Don'ts
- Do keep every major element high-contrast against the dark purple surface.
- Do use thick borders and offset shadows to simulate sticker-like depth.
- Do prefer expressive display typography for warnings, headings, and calls to action.
- Do keep spacing bold and slightly exaggerated so the interface feels confident and readable.
- Don't introduce muted neutrals or soft pastel UI chrome that would dull the neon energy.
- Don't replace the comic fonts with generic system sans-serifs for visible content.
- Don't use subtle elevation, glassmorphism, or minimalist thin-line component styles.
- Don't overcrowd content without preserving the large, playful breathing room that defines the layout.