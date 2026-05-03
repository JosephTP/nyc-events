// Seeds Postgres with a curated list of major NYC venues + the controlled
// vocabulary for categories and vibe tags. Idempotent — safe to re-run.

import "dotenv/config";
import prisma from "../src/lib/prisma";
import { resolveVenue } from "../src/lib/normalize/venue";
import { CATEGORIES, VIBE_TAGS } from "../src/lib/categories";

const SEED_VENUES = [
  // Music halls
  { name: "Madison Square Garden", lat: 40.7505, lng: -73.9934, neighborhood: "Midtown", website: "https://www.msg.com" },
  { name: "Barclays Center", lat: 40.6826, lng: -73.9754, neighborhood: "Prospect Heights", website: "https://www.barclayscenter.com" },
  { name: "Radio City Music Hall", lat: 40.7599, lng: -73.9799, neighborhood: "Midtown", website: "https://www.radiocity.com" },
  { name: "Beacon Theatre", lat: 40.7799, lng: -73.9817, neighborhood: "Upper West Side", website: "https://www.beacontheatre.com" },
  { name: "Webster Hall", lat: 40.7311, lng: -73.9889, neighborhood: "East Village", website: "https://www.websterhall.com" },
  { name: "Bowery Ballroom", lat: 40.7202, lng: -73.9932, neighborhood: "Lower East Side", website: "https://www.boweryballroom.com" },
  { name: "Brooklyn Steel", lat: 40.7158, lng: -73.9395, neighborhood: "East Williamsburg", website: "https://www.bowerypresents.com" },
  { name: "Music Hall of Williamsburg", lat: 40.7195, lng: -73.9577, neighborhood: "Williamsburg" },
  { name: "Mercury Lounge", lat: 40.7222, lng: -73.9876, neighborhood: "Lower East Side" },
  { name: "Terminal 5", lat: 40.7706, lng: -73.9943, neighborhood: "Hell's Kitchen" },
  { name: "Knockdown Center", lat: 40.7053, lng: -73.9032, neighborhood: "Maspeth" },
  { name: "Forest Hills Stadium", lat: 40.7192, lng: -73.8442, neighborhood: "Forest Hills" },
  { name: "Kings Theatre", lat: 40.6469, lng: -73.957, neighborhood: "Flatbush" },

  // Museums + cultural
  { name: "The Metropolitan Museum of Art", lat: 40.7794, lng: -73.9632, neighborhood: "Upper East Side", website: "https://www.metmuseum.org" },
  { name: "Museum of Modern Art", lat: 40.7614, lng: -73.9776, neighborhood: "Midtown", website: "https://www.moma.org" },
  { name: "Whitney Museum of American Art", lat: 40.7396, lng: -74.009, neighborhood: "Meatpacking District", website: "https://whitney.org" },
  { name: "Brooklyn Museum", lat: 40.6712, lng: -73.9636, neighborhood: "Prospect Heights", website: "https://www.brooklynmuseum.org" },
  { name: "Guggenheim Museum", lat: 40.7829, lng: -73.959, neighborhood: "Upper East Side", website: "https://www.guggenheim.org" },
  { name: "American Museum of Natural History", lat: 40.7813, lng: -73.974, neighborhood: "Upper West Side", website: "https://www.amnh.org" },
  { name: "Lincoln Center for the Performing Arts", lat: 40.7725, lng: -73.9835, neighborhood: "Upper West Side", website: "https://www.lincolncenter.org" },
  { name: "BAM (Brooklyn Academy of Music)", lat: 40.6863, lng: -73.9787, neighborhood: "Fort Greene", website: "https://www.bam.org" },
  { name: "Carnegie Hall", lat: 40.765, lng: -73.98, neighborhood: "Midtown", website: "https://www.carnegiehall.org" },
  { name: "Apollo Theater", lat: 40.81, lng: -73.95, neighborhood: "Harlem" },

  // Sports
  { name: "Yankee Stadium", lat: 40.8296, lng: -73.9262, borough: "bronx" as const },
  { name: "Citi Field", lat: 40.7571, lng: -73.8458, borough: "queens" as const },
  { name: "MetLife Stadium", lat: 40.8136, lng: -74.0744, neighborhood: "East Rutherford, NJ" },
  { name: "Arthur Ashe Stadium", lat: 40.7499, lng: -73.8454, borough: "queens" as const },
  { name: "UBS Arena", lat: 40.7565, lng: -73.8419, borough: "queens" as const },

  // Theater / comedy
  { name: "The Public Theater", lat: 40.7287, lng: -73.9912, neighborhood: "NoHo" },
  { name: "Comedy Cellar", lat: 40.7298, lng: -74.0008, neighborhood: "Greenwich Village" },
  { name: "The Bell House", lat: 40.6735, lng: -73.987, neighborhood: "Gowanus" },
  { name: "Union Hall", lat: 40.6786, lng: -73.9821, neighborhood: "Park Slope" },

  // Parks / outdoor
  { name: "Central Park SummerStage", lat: 40.7723, lng: -73.9697, neighborhood: "Central Park" },
  { name: "Prospect Park Bandshell", lat: 40.6663, lng: -73.972, neighborhood: "Prospect Park" },
  { name: "Brooklyn Bridge Park", lat: 40.7008, lng: -73.9968, neighborhood: "DUMBO" },
];

async function main() {
  console.log(`Seeding ${CATEGORIES.length} categories...`);
  for (const c of CATEGORIES) {
    await prisma.category.upsert({
      where: { slug: c.slug },
      create: { slug: c.slug, label: c.label },
      update: { label: c.label },
    });
  }

  console.log(`Seeding ${VIBE_TAGS.length} vibe tags...`);
  for (const t of VIBE_TAGS) {
    await prisma.tag.upsert({
      where: { slug: t.slug },
      create: { slug: t.slug, label: t.label },
      update: { label: t.label },
    });
  }

  console.log(`Seeding ${SEED_VENUES.length} venues...`);
  for (const v of SEED_VENUES) {
    const venue = await resolveVenue(v);
    console.log(`  ✓ ${venue.name} (${venue.borough})`);
  }
  console.log("Done.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
