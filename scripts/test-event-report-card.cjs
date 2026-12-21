"use strict";

// Offline renderer smoke test only.
// This script does not connect to Discord, access SQLite, award points,
// create report rows, or modify the live bot process.

const path = require("path");
const { createReportCard: createProductionCard } = require("../renderers/reportCard.cjs");
const { createReportCard: createWatcherCard } = require("../renderers/reportCard.debug.cjs");

const sample = {
  reporterName: "Donkey.Beans",
  pokemonName: "Maushold (Christmas)",
  location: "Route 11",
  rarityKey: "event",
  rarityLabel: "Event",
  points: 20,
  trainerRank: "Gym Challenger",
  statusText: "Active",
  reportCardPrefs: null,
};

async function main() {
  const productionPath = await createProductionCard(sample);
  console.log("Manual /report renderer:", path.resolve(productionPath));

  const watcherPath = await createWatcherCard(sample);
  console.log("Vortex watcher / expiry renderer:", path.resolve(watcherPath));

  console.log("\nBoth cards rendered locally. Nothing was posted to Discord.");
}

main().catch(err => {
  console.error("Event card test failed:", err);
  process.exitCode = 1;
});
