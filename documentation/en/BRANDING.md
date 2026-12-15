# Brand & Logo Guide

## 1. Brand

| Item | Value |
| --- | --- |
| Name | **PipeDraw** |
| GitHub repository | `pipedraw` (`github.com/leoyim/pipedraw`) |
| npm scope | `@pipedraw/*` |
| Tagline (EN) | **Draw pipelines, sync scripts.** / **Canvas and Jenkinsfile, always in sync.** |
| Tagline (ZH) | **画布与脚本，实时同步。** |
| Positioning keywords | Open-source visual IDE for Jenkins Declarative Pipelines — bidirectional canvas ⇄ IR ⇄ Jenkinsfile |

## 2. Logo

### 2.1 Official Asset

The project uses the supplied square artwork as its single official logo:

- Source: `assets/logo.png` (1080×1080, transparent PNG)
- Web copy: `web/public/logo.png`
- Used by the README header, app top bar, and browser favicon

No legacy SVG wordmark, mark, or derived lockups are kept. Every location references the same image to keep the brand consistent.

### 2.2 Graphic Concept

The logo is a teal-to-blue gradient bidirectional loop on a transparent background:

1. **Two opposing arrows**: one pointing right on the upper path and one pointing left on the lower path, forming a closed loop that expresses real-time synchronization between the graphical canvas and the Jenkinsfile, with Pipeline IR as the shared source of truth.
2. **Four white-centered nodes**: placed around the loop, representing `Pipeline → Stage → Step` nodes and connection points, echoing the nodes users arrange on the canvas.
3. **Teal → blue gradient**: blue maps to the code/script side, teal to the visual/runtime side; the continuous gradient expresses one unified workflow from authoring to rendering.
4. **Transparent background**: the artwork has no built-in backdrop, so it sits naturally in READMEs, docs, the app top bar, and both light and dark UIs. It reads cleanly on white pages and stays legible on dark surfaces thanks to the white node centers.

### 2.3 Colors

| Role | Name | Hex | Usage |
| --- | --- | --- | --- |
| Primary | Flow Blue | `#0B63F6` | Upper loop, right nodes, primary emphasis |
| Secondary | Flow Teal | `#10D9A0` | Lower loop, left nodes, sync/flow accents |
| Node center | White | `#FFFFFF` | Four node centers, high contrast against colored rings |
| Background | Transparent | — | PNG background; no baked-in backdrop |
| Doc text | Ink / Slate | `#0F172A` / `#64748B` | Headings and captions (not part of the logo artwork) |

- Logo colors are fixed and do not follow the in-app accent theme (blue/red/orange/purple/green).
- The transparent background lets the logo sit on light or dark surfaces; avoid busy or low-contrast backgrounds.

### 2.4 Typography & Lockups

- README header: logo image (recommended width 220px) centered above the `PipeDraw` heading.
- App top bar: 30×30px logo next to the `PipeDraw` wordmark and descriptor.
- Favicon: use `web/public/logo.png` directly; the arrows and nodes stay recognizable at small sizes.
- Typeface: `Inter` preferred, fallback `Segoe UI / -apple-system / Helvetica / Arial, sans-serif`; wordmark in Bold (700).

### 2.5 Applications

| Scenario | Usage |
| --- | --- |
| GitHub avatar / social preview | Use `assets/logo.png`, 512×512 or larger; add a light or dark backdrop if needed |
| README / docs header | Use `assets/logo.png`, 180–260px display width |
| Favicon / app icon | Use `web/public/logo.png`, legible at 24px |
| Slides / covers | Works on both light and dark backgrounds; place the title below or beside it |
| Co-branding with Jenkins | Use the text “for Jenkins Declarative Pipelines”; do not merge the Jenkins trademark into the logo |

### 2.6 Usage Guidelines

- **Clear space**: keep at least 10% of the image width around the logo.
- **Minimum size**: ≥ 24×24px; below that, arrows and nodes may become hard to distinguish.
- **Do not**: stretch, rotate, crop nodes, replace colors, add shadows/strokes/glows, or place on low-contrast busy backgrounds.
- **Consistency**: reference the same `logo.png` everywhere; do not create or store separate variants.

### 2.7 Asset Files

| File | Description |
| --- | --- |
| `assets/logo.png` | Single official logo source (1080×1080 transparent PNG) |
| `web/public/logo.png` | Copy used by the site favicon and app top bar |
