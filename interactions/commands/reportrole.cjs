'use strict';

const {
  SlashCommandBuilder,
  PermissionFlagsBits
} = require('discord.js');

const db = require('../../database.cjs');
const rolesConfig = require('../../utils/rolesConfig.cjs');

const RARITIES = [
  { key: 'event', label: 'Event' },
  { key: 'paradox', label: 'Paradox' },
  { key: 'roamer_month', label: 'Roamer of the Month' },
  { key: 'legendary', label: 'Legendary' },
  { key: 'rare', label: 'Rare' },
  { key: 'common', label: 'Common' }
];

function normalizeDbKey(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/[()']/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
}

const rarityChoices = RARITIES.map(({ key, label }) => ({
  name: label,
  value: key
}));

module.exports = {
  subscriberSafe: true,

  data: new SlashCommandBuilder()
    .setName('reportrole')
    .setDescription('Map report rarity groups or Pokémon to notification roles')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
    .addSubcommand(sub => sub
      .setName('rarity')
      .setDescription('Set the role pinged for a rarity group')
      .addStringOption(option => option
        .setName('rarity')
        .setDescription('Rarity group')
        .setRequired(true)
        .addChoices(...rarityChoices)
      )
      .addRoleOption(option => option
        .setName('role')
        .setDescription('Role to ping')
        .setRequired(true)
      )
    )
    .addSubcommand(sub => sub
      .setName('pokemon')
      .setDescription('Set the role pinged for an individual Pokémon')
      .addStringOption(option => option
        .setName('pokemon')
        .setDescription('Search for a Pokémon')
        .setRequired(true)
        .setAutocomplete(true)
      )
      .addRoleOption(option => option
        .setName('role')
        .setDescription('Role to ping')
        .setRequired(true)
      )
    )
    .addSubcommand(sub => sub
      .setName('list')
      .setDescription('View configured rarity and Pokémon role mappings')
      .addStringOption(option => option
        .setName('type')
        .setDescription('Which mappings to display')
        .setRequired(true)
        .addChoices(
          { name: 'Rarity groups', value: 'rarity' },
          { name: 'Individual Pokémon', value: 'pokemon' }
        )
      )
    ),

  async execute(client, interaction) {
    const { guild, member } = interaction;

    if (!guild || !member) {
      return interaction.reply({
        content: '❌ This command must be used inside a server.',
        flags: 64
      });
    }

    const botMember = guild.members.me || await guild.members.fetchMe();

    if (!member.permissions.has(PermissionFlagsBits.ManageRoles) &&
        !member.permissions.has(PermissionFlagsBits.Administrator)) {
      return interaction.reply({
        content: '⛔ You need Manage Roles or Administrator permission to configure report roles.',
        flags: 64
      });
    }

    const subcommand = interaction.options.getSubcommand();

    if (subcommand === 'list') {
      await interaction.deferReply({ flags: 64 });

      const type = interaction.options.getString('type', true);

      if (type === 'rarity') {
        const mappings = await db.getGuildRarityRoles(guild.id);
        const byKey = new Map(mappings.map(row => [row.rarity_key, row.role_id]));
        const lines = RARITIES.map(({ key, label }) => {
          const roleId = byKey.get(key);
          return `**${label}:** ${roleId ? `<@&${roleId}>` : 'Not configured'}`;
        });

        return interaction.editReply({
          content: `**Rarity role mappings**\\n${lines.join('\\n')}`
        });
      }

      const mappings = await db.getGuildPokemonRoles(guild.id);
      const byKey = new Map(mappings.map(row => [row.pokemon_key, row.role_id]));
      const lines = rolesConfig.pokemonRoles.map(pokemon => {
        const roleId = byKey.get(normalizeDbKey(pokemon.label));
        return `**${pokemon.label}:** ${roleId ? `<@&${roleId}>` : 'Not configured'}`;
      });

      const chunks = [];
      for (let i = 0; i < lines.length; i += 35) {
        chunks.push(lines.slice(i, i + 35).join('\\n'));
      }

      await interaction.editReply({
        content: `**Individual Pokémon role mappings (1/${chunks.length || 1})**\\n${chunks[0] || 'No Pokémon are configured.'}`
      });

      for (let i = 1; i < chunks.length; i++) {
        await interaction.followUp({
          content: `**Individual Pokémon role mappings (${i + 1}/${chunks.length})**\\n${chunks[i]}`,
          flags: 64
        });
      }
      return;
    }

    const role = interaction.options.getRole('role', true);

    if (role.managed) {
      return interaction.reply({
        content: '❌ Managed roles cannot be used.',
        flags: 64
      });
    }

    if (role.position >= botMember.roles.highest.position) {
      return interaction.reply({
        content: '❌ That role is at or above the bot’s highest role. Move the bot role above it first.',
        flags: 64
      });
    }

    await interaction.deferReply({ flags: 64 });

    try {
      if (subcommand === 'rarity') {
        const rarityKey = interaction.options.getString('rarity', true);
        const rarity = RARITIES.find(item => item.key === rarityKey);

        if (!rarity) {
          return interaction.editReply({ content: '❌ Invalid rarity group.' });
        }

        await db.upsertGuildRarityRole({
          guildId: guild.id,
          rarityKey,
          roleId: role.id,
          enabled: 1
        });

        return interaction.editReply({
          content: `✅ Rarity role mapped\\n**Rarity:** ${rarity.label}\\n**Role:** <@&${role.id}>`
        });
      }

      if (subcommand === 'pokemon') {
        const pokemonKey = interaction.options.getString('pokemon', true);
        const pokemon = rolesConfig.pokemonRoles.find(
          item => normalizeDbKey(item.label) === pokemonKey
        );

        if (!pokemon) {
          return interaction.editReply({
            content: '❌ That Pokémon is not in the configured Pokémon list. Please select a Pokémon from the suggestions.'
          });
        }

        await db.upsertGuildPokemonRole({
          guildId: guild.id,
          pokemonKey,
          roleId: role.id,
          enabled: 1
        });

        return interaction.editReply({
          content: `✅ Pokémon role mapped\\n**Pokémon:** ${pokemon.label}\\n**Role:** <@&${role.id}>`
        });
      }
    } catch (err) {
      console.error('reportrole error:', err);
      return interaction.editReply({
        content: '❌ Failed to save role mapping.'
      });
    }
  }
};
