// src/commands/Moderation/temp-role.js
import {
    SlashCommandBuilder,
    PermissionFlagsBits,
    MessageFlags,
    EmbedBuilder
} from 'discord.js';
import { logger } from '../../utils/logger.js';
import { ErrorTypes, RichieBotError, handleInteractionError } from '../../utils/errorHandler.js';
import { checkUserPermissions } from '../../utils/permissionGuard.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { createEmbed, successEmbed } from '../../utils/embeds.js';
import {
    giveTempRole,
    removeTempRole,
    getUserTempRoles
} from '../../services/tempRoleService.js';

export default {
    data: new SlashCommandBuilder()
        .setName('temp-role')
        .setDescription('Manage temporary roles for users')
        .setDMPermission(false)
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)

        // Give subcommand
        .addSubcommand(sub =>
            sub
                .setName('give')
                .setDescription('Give a temporary role to a user')
                .addUserOption(option =>
                    option.setName('user')
                        .setDescription('User to give the role to')
                        .setRequired(true))
                .addRoleOption(option =>
                    option.setName('role')
                        .setDescription('Role to give')
                        .setRequired(true))
                .addStringOption(option =>
                    option.setName('duration-type')
                        .setDescription('Type of duration')
                        .setRequired(true)
                        .addChoices(
                            { name: 'Minutes', value: 'minutes' },
                            { name: 'Days', value: 'days' },
                            { name: 'Months', value: 'months' }
                        ))
                .addIntegerOption(option =>
                    option.setName('duration-value')
                        .setDescription('Duration value')
                        .setMinValue(1)
                        .setRequired(true))
                .addStringOption(option =>
                    option.setName('reason')
                        .setDescription('Reason for giving the role')
                        .setMaxLength(256)))

        // Remove subcommand
        .addSubcommand(sub =>
            sub
                .setName('remove')
                .setDescription('Remove a temporary role from a user early')
                .addUserOption(option =>
                    option.setName('user')
                        .setDescription('User to remove the role from')
                        .setRequired(true))
                .addRoleOption(option =>
                    option.setName('role')
                        .setDescription('Role to remove')
                        .setRequired(true)))

        // Check subcommand
        .addSubcommand(sub =>
            sub
                .setName('check')
                .setDescription('Check what temporary roles a user has')
                .addUserOption(option =>
                    option.setName('user')
                        .setDescription('User to check')
                        .setRequired(true))),

    category: 'Moderation',

    async execute(interaction, guildConfig, client) {
        const subcommand = interaction.options.getSubcommand();

        try {
            switch (subcommand) {
                case 'give':
                    return await handleGive(interaction, client);
                case 'remove':
                    return await handleRemove(interaction, client);
                case 'check':
                    return await handleCheck(interaction, client);
                default:
                    throw new RichieBotError('Unknown subcommand', ErrorTypes.VALIDATION);
            }
        } catch (error) {
            logger.error(`[temp-role/${subcommand}]`, error);
            await handleInteractionError(interaction, error, {
                type: 'command',
                commandName: `temp-role ${subcommand}`
            });
        }
    }
};

async function handleGive(interaction, client) {
    await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral });

    const allowed = await checkUserPermissions(
        interaction,
        PermissionFlagsBits.ManageRoles,
        'You need "Manage Roles" permission to use this command.'
    );
    if (!allowed) return;

    const user = interaction.options.getUser('user');
    const role = interaction.options.getRole('role');
    const durationType = interaction.options.getString('duration-type');
    const durationValue = interaction.options.getInteger('duration-value');
    const reason = interaction.options.getString('reason');

    const { role: assignedRole, expiresAt } = await giveTempRole(
        client,
        interaction.guild,
        user.id,
        role.id,
        durationType,
        durationValue
    );

    const durationText = `for ${durationValue} ${durationType}`;

    const embed = successEmbed(
        'Temporary Role Assigned',
        `Gave <@&${assignedRole.id}> to <@${user.id}> ${durationText}${reason ? `\nReason: ${reason}` : ''}\nExpires: <t:${Math.floor(expiresAt / 1000)}:F>`
    );

    await InteractionHelper.safeEditReply(interaction, { embeds: [embed] });
}

async function handleRemove(interaction, client) {
    await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral });

    const allowed = await checkUserPermissions(
        interaction,
        PermissionFlagsBits.ManageRoles,
        'You need "Manage Roles" permission to use this command.'
    );
    if (!allowed) return;

    const user = interaction.options.getUser('user');
    const role = interaction.options.getRole('role');

    await removeTempRole(client, interaction.guild, user.id, role.id);

    await InteractionHelper.safeEditReply(interaction, {
        embeds: [
            successEmbed(
                'Temporary Role Removed',
                `Removed <@&${role.id}> from <@${user.id}>`
            )
        ]
    });
}

async function handleCheck(interaction, client) {
    await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral });

    const user = interaction.options.getUser('user');
    const tempRoles = await getUserTempRoles(client, interaction.guild.id, user.id);

    if (tempRoles.length === 0) {
        return await InteractionHelper.safeEditReply(interaction, {
            embeds: [
                createEmbed({
                    title: 'No Temporary Roles',
                    description: `<@${user.id}> has no active temporary roles.`,
                    color: 'info'
                })
            ]
        });
    }

    const embed = new EmbedBuilder()
        .setColor('#5865F2')
        .setTitle(`Temporary Roles for ${user.tag}`)
        .setThumbnail(user.displayAvatarURL({ dynamic: true }));

    for (const tempRole of tempRoles) {
        const role = interaction.guild.roles.cache.get(tempRole.roleId);
        const durationText = `${tempRole.durationValue} ${tempRole.durationType}`;
        const expireText = `Expires: <t:${Math.floor(tempRole.expiresAt / 1000)}:R>`;

        embed.addFields({
            name: role ? role.name : 'Unknown Role',
            value: `${durationText}\n${expireText}\nAssigned: <t:${Math.floor(tempRole.assignedAt / 1000)}:F>`,
            inline: false
        });
    }

    await InteractionHelper.safeEditReply(interaction, { embeds: [embed] });
}
