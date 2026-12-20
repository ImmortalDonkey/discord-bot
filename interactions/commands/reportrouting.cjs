'use strict';

const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType
} = require('discord.js');

const db = require('../../database.cjs');

const RARITIES = [
  { key: 'event', label: 'Event' },
  { key: 'paradox', label: 'Paradox' },
  { key: 'roamer_month', label: 'Roamer of the Month' },
  { key: 'legendary', label: 'Legendary' },
  { key: 'rare', label: 'Rare' },
  { key: 'common', label: 'Common' }
];

const RARITY_CHOICES = RARITIES.map(({ key, label }) => ({
  name: label,
  value: key
}));

// Optional hard owner override.
const BOT_OWNERS = new Set([
  'YOUR_DISCORD_ID_HERE'
]);

module.exports = {
  subscriberSafe: true,

  data: new SlashCommandBuilder()
    .setName('reportrouting')
    .setDescription('Configure report channels for each rarity group')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand(sub => sub
      .setName('set')
      .setDescription('Choose the channel for a rarity group')
      .addStringOption(option => option
        .setName('rarity')
        .setDescription('Rarity group to configure')
        .setRequired(true)
        .addChoices(...RARITY_CHOICES)
      )
      .addChannelOption(option => option
        .setName('channel')
        .setDescription('Channel that should receive these reports')
        .setRequired(true)
        .addChannelTypes(ChannelType.GuildText)
      )
    )
    .addSubcommand(sub => sub
      .setName('view')
      .setDescription('View the current report channel configuration')
    ),

  async execute(client, interaction) {
    const { guild, member, user } = interaction;

    if (!guild || !member) {
      return interaction.reply({
        content: '❌ This command must be used inside a server.',
        flags: 64
      });
    }

    const subscriber = await db.getSubscriberGuild(guild.id);
    if (!subscriber) {
      return interaction.reply({
        content: '❌ This server is not registered as a subscriber.',
        flags: 64
      });
    }

    const hasPermission =
      member.permissions.has(PermissionFlagsBits.Administrator) ||
      member.permissions.has(PermissionFlagsBits.ManageGuild) ||
      BOT_OWNERS.has(user.id);

    if (!hasPermission) {
      return interaction.reply({
        content: '⛔ You do not have permission to configure report routing.',
        flags: 64
      });
    }

    const subcommand = interaction.options.getSubcommand();

    if (subcommand === 'view') {
      const configured = await Promise.all(
        RARITIES.map(async rarity => ({
          ...rarity,
          row: await db.getGuildRarityChannel(guild.id, rarity.key)
        }))
      );

      const lines = configured.map(({ label, row }) =>
        `**${label}:** ${row?.channel_id ? `<#${row.channel_id}>` : 'Not configured'}`
      );

      return interaction.reply({
        content: `**Report routing configuration**\\n${lines.join('\\n')}`,
        flags: 64
      });
    }

    const rarityKey = interaction.options.getString('rarity', true);
    const channel = interaction.options.getChannel('channel', true);
    const rarity = RARITIES.find(item => item.key === rarityKey);

    if (!rarity) {
      return interaction.reply({
        content: '❌ That rarity group is not recognised.',
        flags: 64
      });
    }

    if (channel.guildId !== guild.id || channel.type !== ChannelType.GuildText) {
      return interaction.reply({
        content: '❌ Please select a text channel from this server.',
        flags: 64
      });
    }

    await db.upsertGuildRarityChannel({
      guildId: guild.id,
      rarityKey,
      channelId: channel.id
    });

    return interaction.reply({
      content: `✅ Report routing set: **${rarity.label}** → <#${channel.id}>`,
      flags: 64
    });
  }
};
