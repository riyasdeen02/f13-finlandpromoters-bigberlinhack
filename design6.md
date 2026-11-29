---
version: alpha
name: MIDI Freak
description: A playful, scrapbook-like personal site with bright pastel accents, retro web typography, and dense collage energy.
colors:
  primary: "#953aff"
  secondary: "#0000ee"
  tertiary: "#e5e7eb"
  neutral: "#ffffff"
  surface: "#ffffff"
  on-surface: "#111111"
  background: "#ffffff"
  error: "#ff4d4d"
  primary-60: "#b97dff"
  primary-70: "#cfa3ff"
  primary-80: "#e7d3ff"
  primary-90: "#f4ecff"
typography:
  headline-display:
    fontFamily: "MS Gothic"
    fontSize: "24px"
    fontWeight: 700
    lineHeight: 29px
    letterSpacing: "0px"
  headline-lg:
    fontFamily: "MS Gothic"
    fontSize: "22px"
    fontWeight: 700
    lineHeight: 26px
    letterSpacing: "0px"
  headline-md:
    fontFamily: "MS Gothic"
    fontSize: "20px"
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: "0px"
  headline-sm:
    fontFamily: "MS Gothic"
    fontSize: "18px"
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: "0px"
  body-lg:
    fontFamily: "Verdana"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: "0px"
  body-md:
    fontFamily: "Verdana"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 21px
    letterSpacing: "0px"
  body-sm:
    fontFamily: "Verdana"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: "0px"
  label-lg:
    fontFamily: "MS Gothic"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: "0px"
  label-md:
    fontFamily: "MS Gothic"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: "0px"
  label-sm:
    fontFamily: "MS Gothic"
    fontSize: "11px"
    fontWeight: 400
    lineHeight: 14px
    letterSpacing: "0px"
  link:
    fontFamily: "MS Gothic"
    fontSize: "11px"
    fontWeight: 400
    lineHeight: 14px
    letterSpacing: "0px"
rounded:
  none: 0px
  sm: 4px
  md: 6px
  lg: 8px
  xl: 12px
  full: 9999px
spacing:
  xs: 2px
  sm: 6px
  md: 16px
  lg: 22px
  xl: 40px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.neutral}"
    typography: "{typography.label-lg}"
    rounded: "{rounded.sm}"
    padding: "8px 16px"
    height: "40px"
  button-secondary:
    backgroundColor: "transparent"
    textColor: "{colors.primary}"
    typography: "{typography.label-lg}"
    rounded: "{rounded.sm}"
    padding: "8px 16px"
    height: "40px"
  button-link:
    backgroundColor: "transparent"
    textColor: "{colors.secondary}"
    typography: "{typography.label-sm}"
    rounded: "{rounded.none}"
    padding: "0px"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.primary}"
    typography: "{typography.body-md}"
    rounded: "{rounded.lg}"
    padding: "16px"
  input:
    backgroundColor: "{colors.neutral}"
    textColor: "{colors.on-surface}"
    typography: "{typography.body-md}"
    rounded: "{rounded.sm}"
    padding: "8px 12px"
  chip:
    backgroundColor: "{colors.primary-90}"
    textColor: "{colors.primary}"
    typography: "{typography.label-sm}"
    rounded: "{rounded.full}"
    padding: "4px 10px"
# MIDI Freak

## Overview
MIDI Freak feels like a handmade early-web shrine: playful, nostalgic, and intentionally dense. The visual tone is cheerful and chaotic rather than minimal, with a scrapbook-like composition that rewards browsing and discovery. It targets an audience that appreciates retro internet aesthetics, personal pages, and expressive decoration over corporate polish.

## Colors
- **Primary (#953AFF):** The main lavender-purple used for most headings, links, borders, and UI emphasis. It gives the site its signature candy-colored identity while still reading clearly on white.
- **Secondary (#0000EE):** The classic blue link color used for understated inline actions and link-like affordances. It preserves familiar web conventions inside the more decorative environment.
- **Surface (#FFFFFF):** The dominant panel and page surface color. It keeps the busy collage readable and gives content blocks room to breathe.
- **Background (#FFFFFF):** The overall page background is clean white, letting the pastel artwork and text layers carry the personality.
- **On-surface (#111111):** A near-black text color for readable body copy when strong contrast is needed, especially inside forms and utility areas.
- **Tertiary (#E5E7EB):** A soft neutral border color for subtle separation between cards, fields, and grouped content.
- **Primary-60 (#B97DFF), Primary-70 (#CFA3FF), Primary-80 (#E7D3FF), Primary-90 (#F4ECFF):** Lighter lavender tints for hover states, chips, soft panels, and gentle highlights.
- **Error (#FF4D4D):** A vivid attention color reserved for validation or urgent messaging, though the overall system rarely leans on severe alerts.

## Typography
Headings use MS Gothic, which gives the interface a pixel-era, Windows-era personality that matches the site’s retro collage style. The heading scale is compact and emphatic: `headline-display` and `headline-lg` are used for section titles and feature labels, while `headline-md` and `headline-sm` support smaller subheads without losing the blocky charm.

Body copy uses Verdana for legibility and a friendlier reading rhythm. `body-lg` is the default reading size for paragraphs, with `body-md` and `body-sm` for compact captions, notes, and form hints.

Labels, navigation, and utility text should stay in MS Gothic to preserve the site’s retro interface language. Links and microcopy are especially small and simple, with no uppercase transformation and no extra letter-spacing; the look depends on plain, direct text rather than stylized casing.

## Layout
The layout is freeform and collage-driven rather than based on a rigid centered grid. Content blocks cluster into a dense left-side composition, with generous empty space on the right side of the page to offset the visual busyness and keep the page from feeling overloaded.

Use a small spacing scale with tight rhythm: `xs` and `sm` for closely packed decorative elements, `md` as the main internal padding unit, and `lg`/`xl` for separation between major clusters. Cards and panels should feel compact and intentionally stacked, with padding around `16px` and occasional larger breathing room for feature areas.

Because the page is highly visual, section spacing should be consistent but not expansive. Favor narrow margins, closely grouped text, and modular blocks that can be arranged asymmetrically without looking broken.

## Elevation & Depth
The system is mostly flat. Instead of strong shadows, hierarchy comes from contrast, border color, and layered imagery. Subtle outlines and panel fills do the work of separation while preserving the paper-cut, scrapbook feel.

Where depth appears, it is soft and minimal, such as a faint shadow or outlined container edge. Decorative artwork and sticker-like elements create the sense of layering more than traditional elevation tokens.

## Shapes
The shape language is soft but restrained. Interactive elements use small radii, especially `rounded.sm` and `rounded.lg`, while larger containers can feel slightly rounded without becoming pill-shaped.

Overall, the geometry is approachable and handmade rather than sleek. Boxes, signboards, and form controls should keep corners modest and avoid aggressive curves unless the component is a chip or badge.

## Components
Buttons should feel simple, old-web, and functional rather than modern or glossy. Use `button-primary` for the main action with a solid lavender fill and white text, and `button-secondary` for outlined actions with transparent fill and purple text. `button-link` should look like a classic inline text link with no box styling. Button sizing should stay compact at about `40px` height with `8px 16px` padding.

Cards should use the `card` style: white background, soft neutral border, `rounded.lg`, and moderate padding. Cards are content holders rather than floating surfaces, so they should remain flat and readable with no dramatic shadow treatment.

Inputs should be simple white fields with clear boundaries and readable body text. They should inherit the site’s understated utility style: compact padding, small radius, and no ornamental chrome. Focus states should rely on color change or border emphasis, not heavy visual effects.

Chips and tags should be small, rounded, and pastel-tinted using the primary lavender family. They work best as lightweight labels or metadata pills, not as large interactive controls.

Links should remain visibly link-like: blue, underlined, and small. In dense decorative regions, keep them distinguishable from headings by using the `label-sm`/`link` style and avoiding extra weight or uppercase treatment.

## Do's and Don'ts
- Do keep the interface playful, crowded, and scrapbook-like.
- Do use MS Gothic for headings, labels, and UI chrome to preserve the retro-web identity.
- Do rely on purple as the main brand signal and blue for classic hyperlinks.
- Do use flat panels, thin borders, and light spacing instead of heavy shadows or glass effects.
- Don't introduce modern minimalism, large radii, or slick gradients that erase the nostalgic feel.
- Don't overuse uppercase, tight tracking, or heavy typographic hierarchy; the style is direct and casual.
- Don't make cards feel spacious or corporate; keep containers compact and content-rich.
- Don't replace the white background with dark themes or saturated page fills unless it is a very specific artwork area.
