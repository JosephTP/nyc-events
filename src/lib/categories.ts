// Controlled vocab for top-level categories. Slugs match `Category.slug` in
// the Prisma schema. The LLM enrichment pass is constrained to this set.

export const CATEGORIES = [
  { slug: "concert", label: "Concerts" },
  { slug: "sports", label: "Sports" },
  { slug: "museum", label: "Museums" },
  { slug: "theater", label: "Theater" },
  { slug: "comedy", label: "Comedy" },
  { slug: "festival", label: "Festivals" },
  { slug: "food", label: "Food & Drink" },
  { slug: "nightlife", label: "Nightlife" },
  { slug: "fundraiser", label: "Fundraisers" },
  { slug: "family", label: "Family" },
  { slug: "fitness", label: "Fitness & Wellness" },
  { slug: "talk", label: "Talks & Readings" },
  { slug: "class", label: "Classes & Workshops" },
] as const;

export type CategorySlug = (typeof CATEGORIES)[number]["slug"];

export const CATEGORY_SLUGS: CategorySlug[] = CATEGORIES.map((c) => c.slug);

// Vibe tags are LLM-generated but constrained to this set so the filter UI
// stays sensible.
export const VIBE_TAGS = [
  { slug: "date_night", label: "Date night" },
  { slug: "low_key", label: "Low-key" },
  { slug: "outdoor", label: "Outdoor" },
  { slug: "indoor", label: "Indoor" },
  { slug: "late_night", label: "Late night" },
  { slug: "free", label: "Free" },
  { slug: "brunch", label: "Brunch" },
  { slug: "family_friendly", label: "Family friendly" },
  { slug: "rowdy", label: "Rowdy" },
  { slug: "intimate", label: "Intimate" },
  { slug: "fancy", label: "Fancy" },
  { slug: "casual", label: "Casual" },
] as const;

export type VibeTagSlug = (typeof VIBE_TAGS)[number]["slug"];

export const VIBE_TAG_SLUGS: VibeTagSlug[] = VIBE_TAGS.map((t) => t.slug);
