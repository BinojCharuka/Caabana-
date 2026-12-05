# Caabana

A responsive Next.js / React / TypeScript cabin website.

## Run

```sh
npm install
npm run dev
```

Open http://localhost:3000. Production build: `npm run build` (static output in `out/`).

## Included

- Full-screen desktop hero, automatic shuffled rise transitions, numbered controls and pause
- Layered A-frame roof / headline depth effect
- Sticky navigation that detaches into a floating rounded bar; mobile menu
- Bliss / Escape and day / overnight package selection with synchronized pricing and inclusions
- Date validation, availability enquiry state and downloadable booking enquiry
- Mobile layouts, keyboard focus, reduced motion and semantic form labels

## Before accepting reservations

Edit sample prices, times, inclusions and the image list in `app/page.tsx`. Replace generated property concepts with actual photographs. Typography uses system Arial and Impact; licensed custom brand webfonts can be added later. Connect a real availability provider and booking/contact destination. The preview deliberately does not confirm inventory or send personal details to an unconfigured service.

`public/images/hero.webp` and Escape imagery are AI-generated concepts. Forest and coffee atmosphere images are from Unsplash, referenced in `ASSETS.md`. The gallery and slideshow use four preview photographs; expand `slides` with actual property imagery when supplied.

## Design and motion

A short, skippable intro appears once per browser session. The booking card expands on hover, focus, or tap. The Day/Overnight control uses a shared sliding indicator; package pricing and inclusions update together. Reduced-motion preferences bypass the intro and movement. The footer links to Binoj Charuka’s design studio.

Optimized WebP images keep the original concepts while reducing transfer size. Source attribution lives in ASSETS.md. Set the final production domain and social share metadata when hosting is chosen.
