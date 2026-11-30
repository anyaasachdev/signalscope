# Travelling radio and neighbourhood scenes

The existing homepage artwork is preserved as `site/assets/radio-hill-town.png`. New destinations use `site/assets/neighborhood-atlas.png`, a 1536×1024 atlas of six scenes. It was made with the built-in image generation tool using the original home illustration as its style reference. No original reference-site artwork is shipped.

The reusable transceiver is `site/assets/radio-mascot.svg`: frequency display (14.074), large tuning dial, speaker grille, smaller controls, feet, handle and a wired hand microphone. Its current version has expressive eyes, blush, a smile and a waving hand. It also appears in the header/favicon, guide, notebook, About and POTA explorer. The parachute is a separate inline SVG, so it can disappear after landing without changing the radio itself.

## Navigation and motion

`neighborhoodPlace()` maps each real app route to a distinct atlas cell and named location. The main tabs retain their ordinary keyboard/ARIA/hash behavior. Two square atlas layers crossfade to the selected area, preserving the illustration proportions. The radio remains the same DOM button: its old and new image rectangles provide the delta for a Web Animations travel animation when its destination changes. This also handles fast navigation by measuring its current visual position. It stays a working button for the live POTA trip explorer.

The radio parachutes in on the first home visit per document load. Returning home uses normal travel. Deep-linking to another tab does not show a home entrance first. Paused and system-reduced motion disable the parachute and movement; the radio and destinations remain immediately available.

On phones the neighbourhood becomes a small landmark strip above the tool panel, so the content can stay opaque and readable. The same radio lands in that strip. The source atlas is not shown as a squashed full-width strip. Desktop scene artwork sits beside the tools; the live map keeps a wider panel than the other pages.

Route labels are announced through a polite status region. Art remains decorative, radio controls have accessible names, and keyboard focus stays on the chosen tab during travel. POTA activity and recording features remain independent from the decorative world.
