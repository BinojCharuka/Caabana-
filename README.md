# Caabana

A responsive Next.js / React / TypeScript cabin website.

## Run

```sh
npm install
npm run dev
```

Open http://localhost:3000. Production build: `npm run build` (static output in `out/`).

## Included

- Full-screen desktop hero, automatic shuffled crossfades, numbered controls and pause
- Layered A-frame roof / headline depth effect
- Sticky navigation that detaches into a floating rounded bar; mobile menu
- Bliss / Escape and day / overnight package selection with synchronized pricing and inclusions
- Date validation, availability enquiry state and downloadable booking enquiry
- Mobile layouts, keyboard focus, reduced motion and semantic form labels

## Before accepting reservations

Edit sample prices, times, inclusions and the image list in `app/page.tsx`. Replace generated property concepts with actual photographs. Supply licensed Victory Striker / After webfonts if required; currently their prescribed fallback families are used. Connect a real availability provider and booking/contact destination. The preview deliberately does not confirm inventory or send personal details to an unconfigured service.

`public/images/hero.png` and Escape imagery are AI-generated concepts. Forest and coffee atmosphere images are from Unsplash, referenced in `ASSETS.md`. The gallery and slideshow use four preview photographs; expand `slides` with actual property imagery when supplied.
