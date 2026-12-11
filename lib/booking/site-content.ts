import { z } from 'zod';

export const safeImageUrlSchema = z
  .string()
  .trim()
  .min(1, 'Image path or URL is required')
  .max(500)
  .refine(
    (val) =>
      (val.startsWith('/') && !val.startsWith('//')) ||
      val.startsWith('https://'),
    'Image must be a site path (starting with /) or an https:// URL'
  );

export const slideSchema = z.object({
  cabinName: z.enum(['Bliss', 'Escape']),
  image: safeImageUrlSchema,
  caption: z.string().trim().min(1).max(160),
});

export const inclusionSchema = z.object({
  titleDay: z.string().trim().min(1).max(80),
  descDay: z.string().trim().min(1).max(200),
  titleNight: z.string().trim().min(1).max(80),
  descNight: z.string().trim().min(1).max(200),
});

export const momentSchema = z.object({
  image: safeImageUrlSchema,
  alt: z.string().trim().min(1).max(180),
});

export const siteContentSchema = z.object({
  slides: z.array(slideSchema).min(1).max(8),
  heroSubtitle: z.string().trim().min(1).max(240),
  heroCtaLabel: z.string().trim().min(1).max(80),
  heroFootLeft: z.string().trim().min(1).max(100),
  heroFootRight: z.string().trim().min(1).max(100),
  packagesHeading: z.string().trim().min(1).max(100),
  packagesSubtitle: z.string().trim().min(1).max(240),
  packagesNote: z.string().trim().min(1).max(300),
  experienceHeading: z.string().trim().min(1).max(100),
  inclusions: z.array(inclusionSchema).min(1).max(6),
  momentsHeading: z.string().trim().min(1).max(100),
  momentsSubtitle: z.string().trim().min(1).max(240),
  moments: z.array(momentSchema).min(1).max(6),
  bookingHeading: z.string().trim().min(1).max(100),
  bookingSubtitle: z.string().trim().min(1).max(240),
  bookingBackgroundImage: safeImageUrlSchema,
  footerTagline: z.string().trim().min(1).max(180),
});

export type SiteContent = z.infer<typeof siteContentSchema>;

export const DEFAULT_SITE_CONTENT: SiteContent = {
  slides: [
    { cabinName: 'Bliss', image: '/images/hero.webp', caption: 'A little closer to nowhere.' },
    { cabinName: 'Escape', image: '/images/escape.webp', caption: 'Somewhere you can just be.' },
    { cabinName: 'Bliss', image: '/images/forest.jpg', caption: 'Less rush. More green.' },
    { cabinName: 'Escape', image: '/images/coffee.jpg', caption: 'Stay for the slow mornings.' },
  ],
  heroSubtitle: 'Private A-frame cabin stays in Sri Lanka.\nTwo cabins. A slower pace.',
  heroCtaLabel: 'Find your kind of escape',
  heroFootLeft: 'Made for doing a little less.',
  heroFootRight: 'Sri Lanka · Naturally yours',
  packagesHeading: 'Choose your\ncabin stay.',
  packagesSubtitle: 'Just the day, or a night under the trees.\nChoose your cabin. Make the time yours.',
  packagesNote:
    'Rates are synchronized live with our reservation calendar. Bank deposit instructions and a WhatsApp slip link are issued on request.',
  experienceHeading: 'Included in\nyour stay.',
  inclusions: [
    {
      titleDay: 'A cabin, all to yourself',
      descDay: 'Your private space for the day.',
      titleNight: 'Your own cosy A-frame',
      descNight: 'A double bed and a slow morning.',
    },
    {
      titleDay: 'A warm welcome',
      descDay: 'Welcome drinks and freshly brewed coffee.',
      titleNight: 'A warm welcome',
      descNight: 'Welcome drinks and freshly brewed coffee.',
    },
    {
      titleDay: 'A little afternoon bite',
      descDay: 'A hot-dog snack for each guest.',
      titleNight: 'Good food, slow moments',
      descNight: 'Breakfast for two and a hot-dog snack.',
    },
    {
      titleDay: 'Room to just be',
      descDay: 'Private outdoor seating, wrapped in green.',
      titleNight: 'Room to just be',
      descNight: 'Private outdoor seating, wrapped in green.',
    },
  ],
  momentsHeading: 'Life around\nthe cabins.',
  momentsSubtitle:
    'That first sip. The sound of the trees.\nThe things you wish would last a little longer.',
  moments: [
    { image: '/images/coffee.jpg', alt: 'Coffee for a slow morning' },
    {
      image: '/images/hero.webp',
      alt: 'An illuminated cabin surrounded by trees, concept visualization',
    },
    { image: '/images/forest.jpg', alt: 'Sunlight finding its way through the forest' },
  ],
  bookingHeading: 'Plan your\ncabin stay.',
  bookingSubtitle:
    'Choose your dates and submit your request.\nReceive a booking code, bank details, and a WhatsApp slip link.',
  bookingBackgroundImage: '/images/escape.webp',
  footerTagline: 'A little closer to nature.\nA little closer to yourself.',
};
