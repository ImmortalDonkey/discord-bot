// interactions/commands/roledeploy.cjs

const {
  SlashCommandBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  PermissionFlagsBits,
  ChannelType
} = require('discord.js');

const fs = require('fs');
const path = require('path');
const db = require('../../database.cjs');
const rolesConfig = require('../../utils/rolesConfig.cjs');

const SPRITES_DIR = path.join(__dirname, '..', '..', 'sprites');

const normalize = s =>
  String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

function getSpriteForLabel(label) {
  if (!label) return null;

  const exact = path.join(SPRITES_DIR, `${label}.png`);
  if (fs.existsSync(exact)) {
    return { attachment: exact, name: `${label}.png` };
  }

  const target = normalize(label);
  const files = fs.readdirSync(SPRITES_DIR);

  const found = files.find(f =>
    normalize(path.basename(f, path.extname(f))) === target
  );

  return found
    ? { attachment: path.join(SPRITES_DIR, found), name: found }
    : null;
}

// Map env → DB rarity_key
function rarityEnvToDbKey(env) {
  const e = String(env || '').toUpperCase();
  if (e === 'ROLE_EVENT') return 'event';
  if (e === 'ROLE_PARADOX') return 'paradox';
  if (e === 'ROLE_ROAMERMONTH') return 'roamer_month';
  if (e === 'ROLE_LEGENDARY') return 'legendary';
  if (e === 'ROLE_RARE') return 'rare';
  if (e === 'ROLE_COMMON') return 'common';
  return null;
}

// Label → DB pokemon_key
function labelToDbPokemonKey(label) {
  return String(label || '')
    .toLowerCase()
    .replace(/[()']/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
}

async function clearChannelMessages(channel) {
  const messages = [];
  let before;

  while (true) {
    const batch = await channel.messages.fetch({
      limit: 100,
      ...(before ? { before } : {})
    });
    if (!batch.size) break;
    messages.push(...batch.values());
    before = batch.last().id;
    if (batch.size < 100) break;
  }

  const cutoff = Date.now() - 14 * 24 * 60 * 60 * 1000;
  const recent = messages.filter(m => m.createdTimestamp > cutoff);
  const old = messages.filter(m => m.createdTimestamp <= cutoff);
  let deleted = 0;

  for (let i = 0; i < recent.length; i += 100) {
    const batch = recent.slice(i, i + 100);
    if (batch.length === 1) {
      await batch[0].delete();
      deleted += 1;
    } else if (batch.length > 1) {
      const result = await channel.bulkDelete(batch, true);
      deleted += result.size;
    }
  }

  for (const message of old) {
    await message.delete();
    deleted += 1;
  }

  return { found: messages.length, deleted };
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('roledeploy')
    .setDescription('Deploy the roamer notification role panel')
    .addChannelOption(opt =>
      opt
        .setName('channel')
        .setDescription('Channel to deploy the role panel into')
        .addChannelTypes(ChannelType.GuildText)
        .setRequired(true)
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  async execute(client, interaction) {
    const channel = interaction.options.getChannel('channel');
    const guild = interaction.guild;

    const confirmRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('roledeploy_confirm')
        .setLabel('Clear channel and deploy')
        .setStyle(ButtonStyle.Danger),
      new ButtonBuilder()
        .setCustomId('roledeploy_cancel')
        .setLabel('Cancel')
        .setStyle(ButtonStyle.Secondary)
    );

    await interaction.reply({
      content:
        `⚠️ **This will delete every message in <#${channel.id}>**, including messages older than 14 days, before deploying the role panel. Continue?`,
      components: [confirmRow],
      flags: 64
    });

    let confirmation;
    try {
      const prompt = await interaction.fetchReply();
      confirmation = await prompt.awaitMessageComponent({
        filter: i => i.user.id === interaction.user.id &&
          ['roledeploy_confirm', 'roledeploy_cancel'].includes(i.customId),
        time: 30_000
      });
    } catch {
      await interaction.editReply({
        content: '⌛ Role panel deployment cancelled (no confirmation received).',
        components: []
      });
      return;
    }

    if (confirmation.customId === 'roledeploy_cancel') {
      await confirmation.update({
        content: '❎ Role panel deployment cancelled. The channel was not changed.',
        components: []
      });
      return;
    }

    await confirmation.update({
      content: `🧹 Clearing <#${channel.id}> before deployment…`,
      components: []
    });

    let cleanup;
    try {
      cleanup = await clearChannelMessages(channel);
    } catch (err) {
      console.error('Role panel channel cleanup failed:', err);
      await interaction.editReply({
        content:
          '❌ Could not completely clear the channel, so deployment was stopped. Check the bot has View Channel, Read Message History, Manage Messages and Send Messages permissions. No role panel was deployed.',
        components: []
      });
      return;
    }

    await interaction.editReply(
      `✅ Cleared ${cleanup.deleted} of ${cleanup.found} messages in <#${channel.id}>. Deploying role panel…`
    );

    const isMain = guild.id === process.env.GUILD_ID;

    // ──────────────────────────────
    // INTRO
    // ──────────────────────────────
    await channel.send({
      embeds: [{
        title: '🔔 Roamer Notification Preferences',
        color: 0xf59e0b,
        description: [
          'Use this channel to choose which roaming Pokémon notifications you want to receive.',
          '',
          '• Select **rarity groups** to receive notifications for *all* Pokémon of that rarity',
          '• Select **individual Pokémon** to receive notifications for *specific roamers only*',
          '',
          '**Buttons explained:**',
          '• **ON / OFF** — turn notifications on or off for that rarity group or Pokémon',
          '• **View my notifications** — shows a private list of all your current selections',
          '  *(This appears as a private message at the bottom of the channel, visible only to you.)*',
          '• **Clear all** — removes **all** roaming notification roles (both rarity groups and individual Pokémon)',
          '',
          'You can change your preferences at any time, and your selections take effect immediately.'
        ].join('\n')
      }],
      components: [
        new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId('roles_view_status')
            .setLabel('View my notifications')
            .setStyle(ButtonStyle.Primary),
          new ButtonBuilder()
            .setCustomId('roles_clear_all')
            .setLabel('Clear all')
            .setStyle(ButtonStyle.Danger)
        )
      ]
    });

    // ──────────────────────────────
    // RARITY GROUPS (ORDER FIXED)
    // ──────────────────────────────

    const orderedRarityEnvs = [
      'ROLE_EVENT',
      'ROLE_PARADOX',
      'ROLE_ROAMERMONTH',
      'ROLE_LEGENDARY',
      'ROLE_RARE',
      'ROLE_COMMON'
    ];

    let rarityRoleIdByKey = new Map();

    if (!isMain) {
      const rows = await db.getGuildRarityRoles(guild.id);
      rarityRoleIdByKey = new Map(rows.map(r => [r.rarity_key, r.role_id]));
    }

    for (const envName of orderedRarityEnvs) {
      const r = rolesConfig.rarityRoles.find(x => x.env === envName);
      if (!r) continue;

      const roleId = isMain
        ? process.env[r.env]
        : rarityRoleIdByKey.get(rarityEnvToDbKey(r.env));

      if (!roleId) continue;

      await channel.send({
        embeds: [{
          title: r.label,
          color: 0x64748b
        }],
        components: [
          new ActionRowBuilder().addComponents(
            new ButtonBuilder()
              .setCustomId(`roles_manage_${roleId}:on`)
              .setLabel('ON')
              .setStyle(ButtonStyle.Success),
            new ButtonBuilder()
              .setCustomId(`roles_manage_${roleId}:off`)
              .setLabel('OFF')
              .setStyle(ButtonStyle.Danger)
          )
        ]
      });
    }

    // ──────────────────────────────
    // INDIVIDUAL POKÉMON (UNCHANGED ORDER)
    // ──────────────────────────────

    const orderedGroups = [
      'event',
      'paradox',
      'roamerMonth',
      'legendary',
      'rare',
      'common'
    ];

    let pokemonRoleIdByKey = new Map();

    if (!isMain) {
      const rows = await db.getGuildPokemonRoles(guild.id);
      pokemonRoleIdByKey = new Map(rows.map(r => [r.pokemon_key, r.role_id]));
    }

    for (const group of orderedGroups) {
      const pokemon = rolesConfig.pokemonRoles.filter(p => p.group === group);

      for (const p of pokemon) {
        const roleId = isMain
          ? process.env[p.env]
          : pokemonRoleIdByKey.get(labelToDbPokemonKey(p.label));

        if (!roleId) continue;

        const sprite = getSpriteForLabel(p.label);
        const files = [];
        const embed = {
          title: p.label,
          color: 0x1f2937
        };

        if (sprite) {
          embed.image = { url: `attachment://${sprite.name}` };
          files.push(sprite);
        }

        await channel.send({
          embeds: [embed],
          files,
          components: [
            new ActionRowBuilder().addComponents(
              new ButtonBuilder()
                .setCustomId(`roles_manage_${roleId}:on`)
                .setLabel('ON')
                .setStyle(ButtonStyle.Success),
              new ButtonBuilder()
                .setCustomId(`roles_manage_${roleId}:off`)
                .setLabel('OFF')
                .setStyle(ButtonStyle.Danger)
            )
          ]
        });
      }
    }

    await interaction.editReply('✅ Role panel deployed successfully.');
  }
};
