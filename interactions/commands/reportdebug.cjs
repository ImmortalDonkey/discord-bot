"use strict";

const { SlashCommandBuilder, AttachmentBuilder } = require("discord.js");
const path = require("path");

const db = require("../../database.cjs");
const { getRarity, getRarityDisplayLabel } = require("../../utils/rarity.cjs");
const { calculateAwardedPoints } = require("../../utils/scoring.cjs");
const { getRankName } = require("../../utils/rankSystem.cjs");
const { createReportCard } = require("../../renderers/reportCard.debug.cjs");

const MAIN_GUILD_ID = process.env.GUILD_ID;

function resolveDisplayName(member, user) {
  return (
    member?.displayName ||
    member?.nickname ||
    user?.globalName ||
    user?.username
  );
}

module.exports = {
  // Main-guild-only: deploy-commands.cjs keeps this command out of global commands.
  mainGuildOnly: true,

  data: new SlashCommandBuilder()
    .setName("reportdebug")
    .setDescription("Render a test report card (no points or database writes)")
    .addStringOption(o =>
      o.setName("pokemon")
        .setDescription("Pokémon name")
        .setRequired(true)
        .setAutocomplete(true)
    )
    .addStringOption(o =>
      o.setName("route")
        .setDescription("Route / Location")
        .setRequired(true)
        .setAutocomplete(true)
    ),

  async execute(client, interaction) {
    if (interaction.guildId !== MAIN_GUILD_ID) {
      return interaction.reply({
        content: "❌ This command can only be used in the main server.",
        ephemeral: true
      });
    }

    if (!interaction.channel || typeof interaction.channel.send !== "function") {
      return interaction.reply({
        content: "❌ I can't post a test card in this channel.",
        ephemeral: true
      });
    }

    await interaction.deferReply({ ephemeral: true });

    const pokemon = interaction.options.getString("pokemon");
    const route = interaction.options.getString("route");
    const rarityKey = getRarity(pokemon);
    const rarityLabel = getRarityDisplayLabel(rarityKey);

    // Read-only lookups are used only to make the preview representative.
    // This command deliberately performs no points, report, or other DB writes.
    const player = await db.getPlayerByDiscordId(interaction.user.id);
    const hasIgn = !!player?.ign;
    const displayName = hasIgn
      ? player.ign
      : resolveDisplayName(interaction.member, interaction.user);
    const reportCardPrefs = hasIgn
      ? await db.getReportCardPrefs(interaction.user.id)
      : null;

    const now = new Date();
    const previewPoints = calculateAwardedPoints(rarityKey, now);
    const trainerRank = getRankName(player?.lifetime_points || 0);

    const cardPath = await createReportCard({
      narrativeType: "manual",
      reporterName: displayName,
      reporterType: hasIgn ? "ign" : "discord",
      pokemonName: pokemon,
      location: route,
      rarityKey,
      rarityLabel,
      points: previewPoints,
      trainerRank,
      statusText: "Active",
      reportCardPrefs
    });

    // Direct channel send: no dispatcher, routing, fan-out, report record,
    // points award, or report controls.
    await interaction.channel.send({
      files: [
        new AttachmentBuilder(cardPath, {
          name: path.basename(cardPath)
        })
      ]
    });

    return interaction.editReply("✅ Test card posted in this channel. No points awarded and no database records created.");
  }
};
