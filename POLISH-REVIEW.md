# Caabana polish review

GATE: OPEN 25 (rounds used up)

Taste Skill 2.5.1 was applied to the existing Next.js site as a polish, preserving the owner's requested glass cards, depth headline, floating navigation, slideshow, loading intro, and expanding booking panel. The gate is not a full pass.

## Changes

- Removed the visible imagery attribution and Back to the trees link as requested; retained source attribution in ASSETS.md.
- Kept the linked Design by Binoj Charuka credit and improved the footer's desktop/mobile layout.
- Unified forest charcoal and neutral green surfaces, card radii, heading sizes, price typography and gallery alignment.
- Improved mobile hero contrast, form surfaces, control hit areas, menu Escape handling and reduced-motion support.
- Optimized two cabin PNGs to WebP: about 6.5 MB combined became 840 KB, an approximately 87% reduction.
- Replaced missing font-family names with the actual system font choices.
- Preserved the enquiry download flow; live inventory, messaging and confirmed reservations are not connected.

## Validation

Production build and TypeScript pass. Browser checks passed intro exit/skip/session/reduced-motion behavior, desktop/mobile navigation, rising hero motion, sliding duration indicator, package price changes, mobile-menu Escape, footer link/removals, and overflow at 320/390/768/1024. Desktop and mobile screenshots were visually inspected. Booking-card hover/open/close, keyboard focus/Escape, touch toggle and inert hidden fields also passed. The final Taste Skill run found no remaining contrast FAIL; its 25 open findings are listed below. No waivers were submitted.

## Scope and material

Kind: place, Sri Lankan A-frame cabins. Existing branded composition was retained rather than replacing it with a random layout. Voice: calm, direct descriptions of cabin stays. The owner's animated/sliding and glass UI requests take precedence over the skill's stricter place-page defaults. The large Bliss/Escape name remains the requested visual headline, with the category and location immediately below and in its accessible name.

Prices, times and inclusions are indicative. The two cabin images are generated concepts; forest/coffee photographs are atmosphere stand-ins credited in ASSETS.md. Actual property photography, booking integration and the production domain remain future setup. Set NEXT_PUBLIC_SITE_URL to enable absolute social-image metadata when the hosting domain is known.

## Open automated findings

These include the checker’s required wrapper/template structure, exact viewport-height sections, kit-specific motion markers, the deliberate depth-image edges and floating navigation. In particular, floating navigation can pass over content during scrolling and the transparent navigation overlaps the background photograph; those are retained visual behaviors requested by the owner, not claimed fixes. The hero action is the working expanding booking control, which the checker does not classify as its expected CTA.

1. **nav-covers** — div.site-ready > header.navbar.floating "Λ caabana . The cabins The experience Li"

   sits on top of the text "Plan your cabin stay." while the page scrolls: part of the line shows beside it

2. **cta** — section#home

   the hero has no button (the nav's does not count)

3. **copy-headline** — section#home > div.hero-title > h1 "BLISS"

   "BLISS" does not name what is sold (a frame cabins in sri lanka, frame, cabins, sri, from flags)

4. **hero-enter** — section#home

   the hero does not enter on load: no data-enter on the hero and no head line setting html.m-enter (motion.md, The hero's entrance)

5. **moment-none** — (the page)

   a place page (--type) deals no moment: every kind carries one, two on a long page (moments.md)

6. **hero-screen** — section#home "BLISSA little closer to nowhere.Private "

   the hero's content is 80px taller than the hero (scrollHeight 980, clientHeight 900): it spills out or scrolls inside it (SR-1)

7. **hero-screen** — section#home > div.depth-layer

   the <div> ends at 900px, below the hero's content line at 876px (the 900px screen less 24px) (SR-1)

8. **section-height** — div.site-ready > footer "Λ caabana.A little closer to nature.A li"

   the section is 567px tall (0.6 screens), 333px short of one screen (900px): every section after the hero is one screen or two, 2px either way (SR-2)

9. **section-height** — section#moments "Life aroundthe cabins.That first sip. Th"

   the section is 796px tall (0.9 screens), 104px short of one screen (900px): every section after the hero is one screen or two, 2px either way (SR-2)

10. **section-height** — section#packages "Choose yourcabin stay.Just the day, or a"

   the section is 980px tall (1.1 screens), 80px over one screen (900px): every section after the hero is one screen or two, 2px either way (and 2 more like it: "Plan yourcabin stay.Choo", "BlissStay a little longe") (SR-2)

11. **section-height** — section#experience "BlissStay a little longer.Included inyou"

   the section starts at 1880px, 80px below the screen grid (2 x 900px): sections start on whole screens (SR-2)

12. **one-section** — section#booking "Plan yourcabin stay.Choose your dates an"

   the screen at scroll 4087px (the top of section 6) shows 265px of section 5 and the content of 2 sections, over 24px each beside section 6: a screen shows one section (another may peek 8px, 24px WARN) (SR-4)

13. **one-section** — div.site-ready > footer "Λ caabana.A little closer to nature.A li"

   the screen at scroll 3600px (stride 4) shows 80px of section 6 beside section 5: a screen shows one section (another may peek 8px, 24px WARN) (and 3 more like it: scroll 3571px, scroll 2700px, scroll 1800px) (SR-4)

14. **one-heading** — section#packages > div.section-head.reveal > h2 "Choose yourcabin stay."

   headings of two sections show whole on one screen at 16 of 82 scroll positions (19.5%; at scroll 250, 300, 350, 400px), here with "A little closer to nowhere.": at most 3% on a desktop (SR-5)

15. **container-edges** — div.site-ready "Skip to packagesΛ caabana.The cabinsThe "

   a <div> at the top of the page, outside header.nav, main, footer.closing and nav.actionbar (SR-6)

16. **container-edges** — section#home "BLISSA little closer to nowhere.Private "

   the section needs exactly one in-flow child .wrap (it has 0 in-flow children, 0 .wrap) (and 12 more like it: section#home > div.hero-images, section#home > div.hero-shade, "BLISS") (SR-6)

17. **container-edges** — section#home > div.depth-layer

   the <div> runs 0-1440px, outside the container lines of section 1 at 72-1368px: full width is for background layers and grounds only (SR-6)

18. **container-edges** — section#home > div.hero-shade

   a box runs 0-1440px, outside the container lines of section 1 at 72-1368px: full width is for background layers and grounds only (and 2 more like it: section#home > div.depth-layer, "© 2026 Caabana · Sri Lan") (SR-6)

19. **container-edges** — section#experience > div.experience-copy.reveal > h2 "Included inyour stay."

   the h2 starts 728px right of the container's left: every h1 and h2 starts on it, 2px either way (SR-6)

20. **container-edges** — div.site-ready > footer > div.footer-wordmark "caabana."

   1 text block starts on a left line at x 171, 99px from the container's left: text starts on the container's left, or on one split line (x 622, 732, 842) (and 1 more like it: x 104) (SR-6)

21. **row-lines** — section#home > div.depth-layer

   the <div> ends at 1440px, past the container's right line at 1368px (SR-7)

22. **split-pair** — section#home > div.hero-bottom "A little closer to nowhere.Private A-fra"

   the two columns of the split start 183px apart at the top: a split's columns are top-aligned, 8px either way (SR-8)

23. **collide** — div.site-ready > header.navbar "Λ caabana . Plan your escape"

   at the top of the page the fixed bar covers the picture "img: hero.webp": nothing scrolls it out from under the bar

24. **heading-scale** — section#booking > form.booking-form.reveal > h3 "Plan your escape"

   h3 headings in 3 sizes, 16px ("Your own cosy A-frame") to 25px (x1.56)

25. **container** — page

   no .wrap

## Warnings

The gate reported 28 warnings. Full gate output is saved in .taste-skill/polish/gate-final.txt. No broader redesign was performed to satisfy template-only constraints.
