# Brand & Logo Guide

## 1. Brand

| Item | Value |
| --- | --- |
| Name | **PipeDraw** |
| GitHub repository | `pipedraw` (e.g. `github.com/leoyim/pipedraw`) |
| npm scope | `@pipedraw/*` |
| Tagline (EN) | **Draw pipelines, sync scripts.** / **Canvas and Jenkinsfile, always in sync.** |
| Tagline (ZH) | **画布与脚本，实时同步。** |
| Positioning keywords | Open-source visual IDE for Jenkins Declarative Pipelines — bidirectional canvas ⇄ IR ⇄ Jenkinsfile |

## 2. Logo Design

### 2.1 Graphic Concept

The logo combines an **app-icon rounded square**, **code brackets**, and **three pipeline nodes**:

1. **A pair of code brackets `< >`**: the white strokes stand for Jenkinsfile / Groovy scripts and code, framing the pipeline being drawn in the middle like a canvas viewfinder.
2. **Three amber nodes on the center axis**: the dots represent the `Pipeline → Stage → Step` hierarchy and connected stages — a pipeline drawn step by step on the canvas; the slightly larger middle node adds focus and rhythm.
3. **Rounded square base (Indigo → Teal gradient)**: fits modern OS app icons, GitHub avatars, and favicons; the gradient from indigo to teal expresses the flow from code (blue) to visualization/runtime (green) becoming one.
4. **Restrained geometry**: just two bracket strokes and three dots — crisp from a 24px favicon up to a 512px avatar; the monochrome version keeps the brackets and nodes.

### 2.2 Typography & Lockups

- **Typeface**: `Inter` preferred, fallback `Segoe UI / -apple-system / Helvetica / Arial, sans-serif`.
- **Wordmark**: `PipeDraw` in Bold (700) with slight negative tracking (-0.5px), preserving the capital P and D shapes.
- **Descriptor**: `JENKINS PIPELINE VISUAL IDE`, 11.5px uppercase with 1.1px tracking, used only in the horizontal lockup.
- **Lockups**:
  - Horizontal (default): `assets/logo.svg` (mark + wordmark + descriptor)
  - Mark only: `assets/logo-mark.svg` (also served as `web/public/logo.svg` favicon)
  - Avatar / social card: mark only, exported at 512×512 with transparent or rounded background
  - Monochrome: white or Ink brackets + nodes for dark/light backgrounds, stickers, and merch

### 2.3 Color Palette

| Role | Name | Hex | RGB | Usage |
| --- | --- | --- | --- | --- |
| Primary | Pipeline Indigo | `#4338CA` | 67, 56, 202 | Icon gradient start, primary buttons/links, keynote visuals |
| Secondary | Draw Teal | `#0D9488` | 13, 148, 136 | Icon gradient end, highlights, success/sync accents |
| Accent | Spark Amber | `#F59E0B` | 245, 158, 11 | The three pipeline nodes, focal accents |
| Ink | Ink | `#0F172A` | 15, 23, 42 | Wordmark, headings, dark backgrounds |
| Muted text | Slate | `#64748B` | 100, 116, 139 | Descriptor, captions, secondary info |
| Surface | Cloud | `#F8FAFC` | 248, 250, 252 | Light page/card backgrounds |

- **Primary gradient**: `linear-gradient(135°, #4338CA 0%, #0D9488 100%)` (SVG: top-left `(6,6)` to bottom-right `(58,58)`).
- **Contrast**: white brackets on `#4338CA` and `#0D9488` meet the 3:1 large-graphics threshold; Ink text on Cloud exceeds 15:1; amber nodes are decorative and never carry essential text alone.
- **Relationship to the UI**: the in-app accent theme is switchable (blue/red/orange/purple/green, default blue `#155eef`), while the logo keeps its fixed brand colors regardless of theme.

### 2.4 Applications

| Scenario | Recommended asset / usage |
| --- | --- |
| GitHub org avatar / social preview | `assets/logo-mark.svg` exported at 512×512 PNG, transparent or rounded background |
| README / docs header | `assets/logo.svg` horizontal lockup, 280–360px wide |
| Favicon / app icon | `web/public/logo.svg`; use mark-only at small sizes, legible at 24px |
| Slides / covers | White wordmark + gradient mark on Ink background; standard full-color mark on light background |
| Swag (stickers / tees / badges) | Monochrome white or Ink mark-only version, keeping brackets and three dots |
| Co-branding with Jenkins | Use the text “for Jenkins Declarative Pipelines” for compatibility; do not merge the Jenkins trademark into the mark |

### 2.5 Usage Guidelines

- **Clear space**: keep at least 25% of the mark height around it (≈16px on the 64px grid).
- **Minimum sizes**: mark ≥ 20×20px (24px+ recommended); horizontal lockup ≥ 120px wide — below that, use the mark only.
- **Do not**: stretch, rotate, flip the bracket direction, change the number of nodes, alter the brand gradient, add shadows/strokes/glows, or place on low-contrast busy backgrounds.
- **Light/dark backgrounds**: standard full-color mark + Ink wordmark on light surfaces; full-color mark + white wordmark (or all-white monochrome) on dark surfaces.

### 2.6 Asset Files

| File | Description |
| --- | --- |
| `assets/logo.svg` | Horizontal lockup (mark + wordmark + descriptor, 360×88) |
| `assets/logo-mark.svg` | Mark only (64×64, scalable) |
| `web/public/logo.svg` | Copy of the mark used as the site favicon |
