// src/commands/Community/reputation.js

import {
  SlashCommandBuilder,
  PermissionFlagsBits,
  EmbedBuilder,
  MessageFlags,
} from 'discord.js';
import { logger } from '../../utils/logger.js';
import { ErrorTypes, RichieBotError, handleInteractionError } from '../../utils/errorHandler.js';
import { checkUserPermissions } from '../../utils/permissionGuard.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { createEmbed, successEmbed, infoEmbed, warningEmbed, formatProgressBar } from '../../utils/embeds.js';
import {
  getRepConfig,
  saveRepConfig,
  getUserRep,
  giveRep,
  removeRep,
  getRepLeaderboard,
  checkAndApplyRewards,
  addThreshold,
  removeThreshold,
} from '../../services/reputation.js';

// ─── Command definition ──────────────────────────────────────────────────────

export default {
  data: new SlashCommandBuilder()
    .setName('reputation')
    .setDescription('Reputation system — give, track, and reward member rep points')
    .setDMPermission(false)

    // ── give ─────────────────────────────────────────────────────────────────
    .addSubcommand((sub) =>
      sub
        .setName('give')
        .setDescription('Give reputation points to a member (admin only)')
        .addUserOption((o) =>
          o.setName('user').setDescription('Member to give rep to').setRequired(true)
        )
        .addIntegerOption((o) =>
          o
            .setName('amount')
            .setDescription('Points to give (default 1)')
            .setMinValue(1)
            .setMaxValue(1000)
            .setRequired(false)
        )
    )

    // ── remove ───────────────────────────────────────────────────────────────
    .addSubcommand((sub) =>
      sub
        .setName('remove')
        .setDescription('Remove reputation points from a member (admin only)')
        .addUserOption((o) =>
          o.setName('user').setDescription('Member to remove rep from').setRequired(true)
        )
        .addIntegerOption((o) =>
          o
            .setName('amount')
            .setDescription('Points to remove (default 1)')
            .setMinValue(1)
            .setMaxValue(1000)
            .setRequired(false)
        )
    )

    // ── check ────────────────────────────────────────────────────────────────
    .addSubcommand((sub) =>
      sub
        .setName('check')
        .setDescription("View your or another member's reputation card")
        .addUserOption((o) =>
          o.setName('user').setDescription('Member to check (defaults to yourself)').setRequired(false)
        )
    )

    // ── leaderboard ──────────────────────────────────────────────────────────
    .addSubcommand((sub) =>
      sub.setName('leaderboard').setDescription('Show the top-10 most reputable members')
    )

    // ── setup ────────────────────────────────────────────────────────────────
    .addSubcommand((sub) =>
      sub
        .setName('setup')
        .setDescription('Configure the reputation system (admin only)')
        .addStringOption((o) =>
          o
            .setName('action')
            .setDescription('What to configure')
            .setRequired(true)
            .addChoices(
              { name: 'View current settings', value: 'view' },
              { name: 'Enable reputation system', value: 'enable' },
              { name: 'Disable reputation system', value: 'disable' },
              { name: 'Add a rep threshold (requires points + role)', value: 'add-threshold' },
              { name: 'Remove a rep threshold (requires points)', value: 'remove-threshold' },
              { name: 'Set announcement channel', value: 'set-channel' },
              { name: 'Clear announcement channel', value: 'clear-channel' }
            )
        )
        .addIntegerOption((o) =>
          o
            .setName('points')
            .setDescription('Point threshold value (for add/remove-threshold)')
            .setMinValue(1)
            .setRequired(false)
        )
        .addRoleOption((o) =>
          o
            .setName('role')
            .setDescription('Role to award at this threshold (for add-threshold)')
            .setRequired(false)
        )
        .addStringOption((o) =>
          o
            .setName('duration-type')
            .setDescription('Duration type (for add-threshold) - leave empty for permanent')
            .addChoices(
              { name: 'Minutes', value: 'minutes' },
              { name: 'Days', value: 'days' },
              { name: 'Months', value: 'months' }
            )
            .setRequired(false)
        )
        .addIntegerOption((o) =>
          o
            .setName('duration-value')
            .setDescription('Duration value (for add-threshold, required if duration type is set)')
            .setMinValue(1)
            .setRequired(false)
        )
        .addChannelOption((o) =>
          o
            .setName('channel')
            .setDescription('Announcement channel (for set-channel)')
            .setRequired(false)
        )
    ),

  category: 'Community',

  // ─── Router ──────────────────────────────────────────────────────────────

  async execute(interaction, guildConfig, client) {
    const sub = interaction.options.getSubcommand();

    try {
      switch (sub) {
        case 'give':       return await handleGive(interaction, client);
        case 'remove':     return await handleRemove(interaction, client);
        case 'check':      return await handleCheck(interaction, client);
        case 'leaderboard':return await handleLeaderboard(interaction, client);
        case 'setup':      return await handleSetup(interaction, client);
        default:
          throw new RichieBotError('Unknown subcommand', ErrorTypes.VALIDATION, 'Unknown subcommand.');
      }
    } catch (error) {
      logger.error(`[reputation/${sub}] Unhandled error:`, error);
      await handleInteractionError(interaction, error, { type: 'command', commandName: `reputation ${sub}` });
    }
  },
};

// ─── Subcommand handlers ─────────────────────────────────────────────────────

async function handleGive(interaction, client) {
  await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral });

  const allowed = await checkUserPermissions(
    interaction,
    PermissionFlagsBits.ManageGuild,
    'Only administrators can give reputation points.'
  );
  if (!allowed) return;

  const config = await getRepConfig(client, interaction.guildId);
  if (!config.enabled) {
    return InteractionHelper.safeEditReply(interaction, {
      embeds: [warningEmbed('Reputation Disabled', 'The reputation system is not enabled on this server.')],
    });
  }

  const targetUser = interaction.options.getUser('user');
  const amount = interaction.options.getInteger('amount') ?? 1;

  // Verify member exists in guild
  const member = await interaction.guild.members.fetch(targetUser.id).catch(() => null);
  if (!member) {
    throw new RichieBotError('Member not found', ErrorTypes.USER_INPUT, 'That user is not in this server.');
  }

  const result = await giveRep(client, interaction.guildId, interaction.user.id, targetUser.id, amount);

  // Check and apply role rewards with temporary points
  const newRoles = await checkAndApplyRewards(client, interaction.guild, targetUser.id, result.temporaryPoints, config);

  const roleText = newRoles.length > 0
    ? `\n\n**New role${newRoles.length > 1 ? 's' : ''} earned:** ${newRoles.map(r => `<@&${r.id}>`).join(', ')}`
    : '';

  // Announce in channel if configured
  if (config.announceChannel) {
    const channel = interaction.guild.channels.cache.get(config.announceChannel);
    if (channel?.isTextBased()) {
      await channel.send({
        embeds: [buildRepGivenEmbed(interaction.user, member, result.temporaryPoints, amount, newRoles)],
      }).catch(() => {});
    }
  }

  await InteractionHelper.safeEditReply(interaction, {
    embeds: [
      createEmbed({
        title: 'Reputation Given',
        description:
          `Given **+${amount}** rep to ${targetUser}\n` +
          `Points have been reset to **0** after processing.\n` +
          `**${member.displayName}** earned **${result.temporaryPoints}** temporary point${result.temporaryPoints !== 1 ? 's' : ''}.` +
          roleText,
        color: 'success',
      }),
    ],
  });
}

async function handleRemove(interaction, client) {
  await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral });

  const allowed = await checkUserPermissions(
    interaction,
    PermissionFlagsBits.ManageGuild,
    'Only administrators can remove reputation points.'
  );
  if (!allowed) return;

  const config = await getRepConfig(client, interaction.guildId);
  if (!config.enabled) {
    return InteractionHelper.safeEditReply(interaction, {
      embeds: [warningEmbed('Reputation Disabled', 'The reputation system is not enabled on this server.')],
    });
  }

  const targetUser = interaction.options.getUser('user');
  const amount = interaction.options.getInteger('amount') ?? 1;

  const member = await interaction.guild.members.fetch(targetUser.id).catch(() => null);
  if (!member) {
    throw new RichieBotError('Member not found', ErrorTypes.USER_INPUT, 'That user is not in this server.');
  }

  const result = await removeRep(client, interaction.guildId, interaction.user.id, targetUser.id, amount);

  await InteractionHelper.safeEditReply(interaction, {
    embeds: [
      createEmbed({
        title: 'Reputation Removed',
        description:
          `Removed **${result.lost}** rep from ${targetUser}\n` +
          `**${member.displayName}** now has **${result.points}** reputation point${result.points !== 1 ? 's' : ''}.`,
        color: 'warning',
      }),
    ],
  });
}

async function handleCheck(interaction, client) {
  await InteractionHelper.safeDefer(interaction);

  const config = await getRepConfig(client, interaction.guildId);
  if (!config.enabled) {
    return InteractionHelper.safeEditReply(interaction, {
      embeds: [warningEmbed('Reputation Disabled', 'The reputation system is not enabled on this server.')],
    });
  }

  const targetUser = interaction.options.getUser('user') ?? interaction.user;
  const member = await interaction.guild.members.fetch(targetUser.id).catch(() => null);
  if (!member) {
    throw new RichieBotError('Member not found', ErrorTypes.USER_INPUT, 'Could not find that user in this server.');
  }

  const data = await getUserRep(client, interaction.guildId, targetUser.id);
  const { points, activeRoles } = data;

  const embed = new EmbedBuilder()
    .setColor('#f0c040')
    .setAuthor({
      name: `${member.displayName}'s Reputation`,
      iconURL: member.displayAvatarURL({ dynamic: true }),
    })
    .addFields({ name: 'Current Points', value: `⭐ **${points}**`, inline: true });

  if (activeRoles.length > 0) {
    const activeRolesText = activeRoles.map(ar => {
      const role = interaction.guild.roles.cache.get(ar.roleId);
      const durationText = ar.expiresAt 
        ? ` (expires <t:${Math.floor(ar.expiresAt / 1000)}:R>)`
        : ' (permanent)';
      return `${role ? `<@&${ar.roleId}>` : `~~${ar.roleId}~~`}${durationText}`;
    }).join('\n');
    embed.addFields({ name: 'Active Roles', value: activeRolesText });
  } else {
    embed.addFields({ name: 'Active Roles', value: 'None' });
  }

  await InteractionHelper.safeEditReply(interaction, { embeds: [embed] });
}

async function handleLeaderboard(interaction, client) {
  await InteractionHelper.safeDefer(interaction);

  const config = await getRepConfig(client, interaction.guildId);
  if (!config.enabled) {
    return InteractionHelper.safeEditReply(interaction, {
      embeds: [warningEmbed('Reputation Disabled', 'The reputation system is not enabled on this server.')],
    });
  }

  const board = await getRepLeaderboard(client, interaction.guild, 10);

  if (board.length === 0) {
    return InteractionHelper.safeEditReply(interaction, {
      embeds: [infoEmbed('Reputation Leaderboard', 'No members have earned reputation points yet.')],
    });
  }

  const medals = ['🥇', '🥈', '🥉'];
  const lines = board.map((entry, i) => {
    const prefix = medals[i] ?? `**#${entry.rank}**`;
    return `${prefix} <@${entry.userId}> — ⭐ **${entry.points}** pts`;
  });

  const embed = new EmbedBuilder()
    .setColor('#f0c040')
    .setTitle(`⭐ ${interaction.guild.name} — Reputation Leaderboard`)
    .setDescription(lines.join('\n'));

  await InteractionHelper.safeEditReply(interaction, { embeds: [embed] });
}

async function handleSetup(interaction, client) {
  await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral });

  const allowed = await checkUserPermissions(
    interaction,
    PermissionFlagsBits.ManageGuild,
    'Only administrators can configure the reputation system.'
  );
  if (!allowed) return;

  const action = interaction.options.getString('action');
  let config = await getRepConfig(client, interaction.guildId);

  switch (action) {
    case 'enable': {
      config.enabled = true;
      await saveRepConfig(client, interaction.guildId, config);
      return InteractionHelper.safeEditReply(interaction, {
        embeds: [successEmbed('Reputation Enabled', 'The reputation system is now **enabled**.')],
      });
    }

    case 'disable': {
      config.enabled = false;
      await saveRepConfig(client, interaction.guildId, config);
      return InteractionHelper.safeEditReply(interaction, {
        embeds: [warningEmbed('Reputation Disabled', 'The reputation system is now **disabled**.')],
      });
    }

    case 'add-threshold': {
      const points = interaction.options.getInteger('points');
      const role = interaction.options.getRole('role');
      const durationType = interaction.options.getString('duration-type');
      const durationValue = interaction.options.getInteger('duration-value');

      if (!points) {
        throw new RichieBotError('Points required', ErrorTypes.VALIDATION, 'Provide a `points` value for the threshold.');
      }
      if (!role) {
        throw new RichieBotError('Role required', ErrorTypes.VALIDATION, 'Provide a `role` to assign at this threshold.');
      }
      if (role.managed) {
        throw new RichieBotError('Managed role', ErrorTypes.VALIDATION, 'Bot-managed or integration roles cannot be used as reward roles.');
      }
      // If duration type is provided, require duration value
      if (durationType && !durationValue) {
        throw new RichieBotError('Duration value required', ErrorTypes.VALIDATION, 'Provide a `duration-value` when duration type is set.');
      }

      const botMember = interaction.guild.members.me;
      if (botMember.roles.highest.comparePositionTo(role) <= 0) {
        throw new RichieBotError(
          'Role hierarchy',
          ErrorTypes.PERMISSION,
          `I cannot assign **${role.name}** because it is above or equal to my highest role. Move my role above it first.`
        );
      }

      config = addThreshold(config, points, role.id, durationType, durationValue);
      await saveRepConfig(client, interaction.guildId, config);

      const threshold = config.thresholds.find(t => t.points === points);
      const durationText = threshold.durationType === 'permanent' 
        ? 'permanently' 
        : `for ${threshold.durationValue} ${threshold.durationType}`;

      return InteractionHelper.safeEditReply(interaction, {
        embeds: [
          successEmbed(
            'Threshold Added',
            `Members who reach **${points}** reputation points will now receive <@&${role.id}> ${durationText}.`
          ),
        ],
      });
    }

    case 'remove-threshold': {
      const points = interaction.options.getInteger('points');
      if (!points) {
        throw new RichieBotError('Points required', ErrorTypes.VALIDATION, 'Provide the `points` value of the threshold to remove.');
      }
      config = removeThreshold(config, points);
      await saveRepConfig(client, interaction.guildId, config);
      return InteractionHelper.safeEditReply(interaction, {
        embeds: [successEmbed('Threshold Removed', `Removed the threshold at **${points}** points.`)],
      });
    }

    case 'set-channel': {
      const channel = interaction.options.getChannel('channel');
      if (!channel?.isTextBased()) {
        throw new RichieBotError('Invalid channel', ErrorTypes.VALIDATION, 'Please select a text channel for announcements.');
      }
      config.announceChannel = channel.id;
      await saveRepConfig(client, interaction.guildId, config);
      return InteractionHelper.safeEditReply(interaction, {
        embeds: [successEmbed('Announcement Channel Set', `Rep-role announcements will be sent in <#${channel.id}>.`)],
      });
    }

    case 'clear-channel': {
      config.announceChannel = null;
      await saveRepConfig(client, interaction.guildId, config);
      return InteractionHelper.safeEditReply(interaction, {
        embeds: [successEmbed('Announcement Channel Cleared', 'Rep-role announcements are now silent.')],
      });
    }

    case 'view':
    default: {
      return InteractionHelper.safeEditReply(interaction, {
        embeds: [buildConfigEmbed(config, interaction.guild)],
      });
    }
  }
}

// ─── Embed builders ──────────────────────────────────────────────────────────

function buildConfigEmbed(config, guild) {
  const sorted = [...(config.thresholds ?? [])].sort((a, b) => a.points - b.points);
  const thresholdLines = sorted.length === 0
    ? '_None configured_'
    : sorted.map(t => {
        const role = guild.roles.cache.get(t.roleId);
        const durationText = t.durationType === 'permanent'
          ? ' (permanent)'
          : ` (${t.durationValue} ${t.durationType})`;
        return `**${t.points}** pts → ${role ? `<@&${t.roleId}>` : `~~${t.roleId}~~ *(role deleted)*`}${durationText}`;
      }).join('\n');

  const announceText = config.announceChannel
    ? `<#${config.announceChannel}>`
    : '_Not set (silent)_';

  return new EmbedBuilder()
    .setColor('#f0c040')
    .setTitle('⭐ Reputation System — Configuration')
    .addFields(
      { name: 'Status', value: config.enabled ? '✅ Enabled' : '❌ Disabled', inline: true },
      { name: 'Announcement Channel', value: announceText, inline: true },
      { name: `Thresholds (${sorted.length}/${20})`, value: thresholdLines }
    );
}

function buildRepGivenEmbed(giver, targetMember, newTotal, amount, newRoles) {
  const embed = new EmbedBuilder()
    .setColor('#f0c040')
    .setTitle('⭐ Reputation Given')
    .setDescription(
      `${giver} gave **+${amount}** rep to **${targetMember.displayName}**!\n` +
      `They earned **${newTotal}** temporary reputation point${newTotal !== 1 ? 's' : ''}.`
    )
    .setThumbnail(targetMember.displayAvatarURL({ dynamic: true }));

  if (newRoles.length > 0) {
    embed.addFields({
      name: `New Role${newRoles.length > 1 ? 's' : ''} Earned`,
      value: newRoles.map(r => `<@&${r.id}>`).join(', '),
    });
  }

  return embed;
}
